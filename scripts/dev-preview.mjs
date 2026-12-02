import { execFile, fork } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { constants } from "node:fs";
import { access, lstat } from "node:fs/promises";
import { createRequire } from "node:module";
import { createServer } from "node:net";
import { request } from "node:http";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import { promisify } from "node:util";
import { chromium } from "playwright";
import { startPreviewBackend } from "../tests/fixtures/local-dev-preview/backend.mjs";
import { appMayRead, appMayUpgrade } from "../tests/fixtures/local-dev-preview/network.cjs";
import { createPreviewEnvironment, createPreviewWorkspace, createProcessEnvironment } from "../tests/fixtures/local-dev-preview/workspace.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const guard = fileURLToPath(new URL("../tests/fixtures/local-dev-preview/server-guard.cjs", import.meta.url));
const logLine = (line) => process.stdout.write(`${line}\n`);
class PreviewError extends Error {}

function requireInstalledDependencies(projectRoot) {
  try {
    const resolveProject = createRequire(join(projectRoot, "package.json"));
    for (const name of ["next/package.json", "typescript/lib/typescript.js", "@types/react/package.json", "@types/node/package.json"]) {
      resolveProject.resolve(name);
    }
    const resolveNext = createRequire(resolveProject.resolve("next/package.json"));
    const architectures = { win32: { x64: "win32-x64-msvc", arm64: "win32-arm64-msvc" },
      darwin: { x64: "darwin-x64", arm64: "darwin-arm64" },
      linux: { x64: "linux-x64", arm64: "linux-arm64" } };
    const target = architectures[process.platform]?.[process.arch];
    const abi = process.platform === "linux"
      ? `${target}-${process.report.getReport().header.glibcVersionRuntime ? "gnu" : "musl"}` : target;
    if (!target) throw new Error("Plataforma no admitida");
    resolveNext.resolve(`@next/swc-${abi}`);
  } catch {
    throw new PreviewError("Faltan dependencias locales de Next o del compilador para esta plataforma; el comando no descarga paquetes");
  }
}

const nextGuardFlag = ["--require", guard.replaceAll("\\", "/")];

async function bind(port = 0) {
  const server = createServer();
  server.listen(port, "127.0.0.1");
  await once(server, "listening");
  return server;
}

const stopListener = (server) => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
export async function allocatePreviewPort() {
  const reservation = await bind();
  const { port } = reservation.address();
  await stopListener(reservation);
  return port;
}

const exec = promisify(execFile);
async function terminateOwned(pid, marker, env, group = false) {
  if (!processExists(pid)) return;
  const windows = process.platform === "win32";
  const system = Object.entries(env).find(([key]) => key.toLowerCase() === "systemroot")?.[1];
  const command = windows ? join(system, "System32", "WindowsPowerShell", "v1.0", "powershell.exe") : (process.platform === "darwin" ? "/bin/ps" : "/usr/bin/ps");
  const args = windows
    ? ["-NoProfile", "-NonInteractive", "-Command", `(Get-CimInstance Win32_Process -Filter 'ProcessId = ${pid}').CommandLine`]
    : ["-p", String(pid), "-o", "args="];
  let identity;
  try {
    const inspectionEnv = { ...env };
    // CIM necesita resolver su perfil del sistema. No se pasan proxies ni secretos.
    if (windows) for (const key of ["HOME", "USERPROFILE", "APPDATA", "LOCALAPPDATA"]) delete inspectionEnv[key];
    identity = (await exec(command, args, { env: inspectionEnv, windowsHide: true, timeout: 5000 })).stdout;
  } catch (error) {
    if (!processExists(pid) || (!windows && error.code === 1)) return;
    throw new PreviewError(`No se pudo consultar el PID ${pid}`);
  }
  if (!identity.trim()) return;
  const normalized = (value) => windows ? value.replaceAll("\\", "/").toLowerCase() : value;
  if (!normalized(identity).includes(normalized(marker))) throw new PreviewError(`No se confirmó la identidad del PID ${pid}`);
  if (windows) {
    await exec(join(system, "System32", "taskkill.exe"), ["/PID", String(pid), "/T", "/F"], { env, windowsHide: true, timeout: 2500 });
  } else {
    process.kill(group ? -pid : pid, "SIGKILL");
  }
}

const finished = (child) => child.exitCode !== null || child.signalCode !== null;
function probe(origin, path, signal) {
  // No usar el dispatcher global del padre: podría tener un proxy configurado.
  return new Promise((resolve, reject) => {
    const req = request(origin + path, { agent: false, signal }, (res) => {
      res.on("error", reject);
      res.on("end", () => resolve({ status: res.statusCode, headers: res.headers }));
      res.resume();
    });
    req.on("error", reject);
    req.end();
  });
}

async function waitForNext(child, origin, instance, deadline, signal, onOwnedListener) {
  while (Date.now() < deadline) {
    signal?.throwIfAborted();
    if (finished(child) || !child.pid) throw new PreviewError(`Next salió antes de estar listo (código ${child.exitCode ?? child.signalCode ?? "desconocido"})`);
    const response = await probe(origin, "/__preview_ready", AbortSignal.any([
      AbortSignal.timeout(1000), ...(signal ? [signal] : []),
    ])).catch(() => null);
    if (response) {
      if (response.headers["x-local-preview-instance"] !== instance) throw new PreviewError("El puerto de Next respondió sin la marca de esta instancia");
      if (response.status === 204) {
        onOwnedListener();
        const login = await probe(origin, "/login", AbortSignal.any([
          AbortSignal.timeout(Math.max(1, deadline - Date.now())), ...(signal ? [signal] : []),
        ]));
        if (login.status === 200 && login.headers["x-local-preview-instance"] === instance) return;
        throw new PreviewError("Next respondió, pero no compiló la página de acceso");
      }
    }
    await delay(120, undefined, { signal });
  }
  throw new PreviewError("Next no quedó listo dentro del plazo");
}

async function openChrome(workspace, origin, backend, { headless, timeout, bundledChromium }) {
  const env = createProcessEnvironment(workspace);
  if (process.platform === "win32") {
    // Chrome resuelve por sí mismo las carpetas de Windows. Redefinirlas activa
    // su rechazo de depuración incluso con --user-data-dir temporal explícito.
    for (const name of ["HOME", "USERPROFILE", "APPDATA", "LOCALAPPDATA"]) delete env[name];
  }
  const bypass = `<-loopback>,${new URL(origin).host}`;
  // Si una redirección HTTP no vuelve a pasar por route(), el proxy sin passthrough aún la bloquea.
  const options = {
    env, headless, timeout, serviceWorkers: "block", acceptDownloads: false,
    handleSIGINT: false, handleSIGTERM: false, handleSIGHUP: false,
    proxy: { server: backend.origin, bypass },
    args: ["--disable-quic", "--disable-background-networking",
      "--force-webrtc-ip-handling-policy=disable_non_proxied_udp"],
  };
  if (bundledChromium) return chromium.launchPersistentContext(workspace.profile, options);
  try {
    return await chromium.launchPersistentContext(workspace.profile, { ...options, channel: "chrome" });
  } catch (error) {
    if (!/distribution .* is not found/.test(String(error))) throw error;
    await access(chromium.executablePath(), constants.F_OK);
    return chromium.launchPersistentContext(workspace.profile, options);
  }
}

async function confirmProcessGone(pid) {
  if (!pid) return;
  const deadline = Date.now() + 1500;
  while (processExists(pid)) {
    if (Date.now() >= deadline) throw new Error(`El PID ${pid} no terminó`);
    await delay(50);
  }
}

function processExists(pid) {
  try { process.kill(pid, 0); return true; } catch (error) {
    if (error.code === "ESRCH") return false;
    throw error;
  }
}

export async function startPreview({ projectRoot = root, startupTimeoutMs = 120_000, headless = false, signal, log = logLine, charts = false } = {}) {
  let workspace, backend, next, nextClosed, context, chromePid, origin, ownedApp = false, closing;
  let stage = "Preparar copia aislada";
  const browserOrigins = new Set();
  const deadline = Date.now() + startupTimeoutMs;
  const remaining = () => {
    signal?.throwIfAborted();
    const ms = deadline - Date.now();
    if (ms <= 0) throw new PreviewError("Se agotó el plazo");
    return ms;
  };
  const close = () => closing ??= (async () => {
    const errors = [];
    const clean = async (label, fn) => {
      try { await fn(); } catch (error) {
        const detail = error instanceof PreviewError ? error.message : typeof error?.code === "string" ? error.code : "";
        errors.push(`${label}${detail ? ` (${detail})` : ""}`);
      }
    };
    await clean(`Chrome PID ${chromePid ?? "no identificado"}`, async () => {
      if (!context) return;
      const closed = (context.isClosed() ? context.browser().close() : context.close()).then(() => true, () => false);
      if (!await Promise.race([closed, delay(5000, false, { ref: false })])) {
        if (!chromePid) throw new PreviewError("Chrome sin PID verificable");
        await terminateOwned(chromePid, workspace.profile, createProcessEnvironment(workspace), true);
      }
      await confirmProcessGone(chromePid);
    });
    await clean(`Next PID ${next?.pid ?? "no iniciado"}`, async () => {
      if (!next?.pid) return;
      if (next.connected && !finished(next)) next.send("cerrar-vista-previa", () => {});
      if (!await Promise.race([nextClosed, delay(5000, false, { ref: false })])) {
        await terminateOwned(next.pid, guard.replaceAll("\\", "/"), createProcessEnvironment(workspace), true);
        if (!await Promise.race([nextClosed, delay(2500, false, { ref: false })])) throw new PreviewError("Next no se cerró");
      }
      await confirmProcessGone(next.pid);
    });
    if (backend) await clean(`doble ${backend.origin}`, backend.close);
    for (const address of [ownedApp && origin, backend?.origin].filter(Boolean)) {
      await clean(`listener ${address}`, async () => {
        const port = Number(new URL(address).port);
        const deadline = Date.now() + 2000;
        for (;;) {
          try { await stopListener(await bind(port)); return; } catch (error) {
            if (error.code !== "EADDRINUSE" || Date.now() >= deadline) throw error;
            await delay(100);
          }
        }
      });
    }
    if (!errors.length && workspace) await clean(`árbol ${workspace.temporary}`, async () => {
      await workspace.dispose();
      const retained = await lstat(workspace.temporary).then(() => true, (error) => {
        if (error.code === "ENOENT") return false;
        throw error;
      });
      if (retained) throw new Error("Temporal no eliminado");
    });
    if (errors.length) throw new Error(`Limpieza incompleta: ${errors.join(", ")}. Temporal: ${workspace?.temporary ?? "ninguno"}`);
    log(`Vista previa cerrada; puertos liberados y temporal eliminado (${origin ?? "sin Next"}, ${backend?.origin ?? "sin doble"}).`);
  })();
  try {
    requireInstalledDependencies(projectRoot);
    workspace = await createPreviewWorkspace(projectRoot);
    remaining();
    stage = "Arrancar doble HTTP";
    backend = await startPreviewBackend({ charts });
    log(`Doble sintético ${backend.origin}; PID ${process.pid}; ${new Date().toISOString()}`);
    const health = await probe(backend.origin, "/ready", AbortSignal.timeout(Math.min(remaining(), 2000)));
    if (health.status !== 200) throw new PreviewError("Doble HTTP no disponible");
    stage = "Arrancar Next dev y comprobar sus fuentes y listener";
    const port = await allocatePreviewPort();
    origin = `http://127.0.0.1:${port}`;
    const instance = randomUUID();
    const env = createPreviewEnvironment(workspace, { app: origin, backend: backend.origin, publicKey: backend.publicKey, serviceKey: backend.serviceKey });
    const nodeOptions = `--require "${nextGuardFlag[1]}"`;
    next = fork(join(projectRoot, "node_modules", "next", "dist", "bin", "next"), [
      "dev", "--webpack", "--hostname", "127.0.0.1", "--port", String(port),
    ], {
      cwd: workspace.directory, stdio: ["ignore", "pipe", "pipe", "ipc"], detached: process.platform !== "win32", windowsHide: true,
      execArgv: nextGuardFlag, env: { ...env, NODE_OPTIONS: nodeOptions, PREVIEW_APP_ORIGIN: origin, PREVIEW_BACKEND_ORIGIN: backend.origin,
        PREVIEW_INSTANCE: instance, NEXT_EXIT_TIMEOUT_MS: "4000" },
    });
    // Los logs no se reenvían: una excepción de alguna dependencia podría imprimir cabeceras.
    next.stdout.resume();
    next.stderr.resume();
    next.on("error", () => {});
    nextClosed = new Promise((resolve) => next.once("close", () => resolve(true)));
    log(`Next dev ${origin}; PID ${next.pid}; next dev --webpack --hostname 127.0.0.1 --port ${port}; ${new Date().toISOString()}`);
    await waitForNext(next, origin, instance, deadline, signal, () => { ownedApp = true; });
    stage = "Abrir Chrome local (o Chromium de Playwright ya instalado)";
    context = await openChrome(workspace, origin, backend, { headless, timeout: Math.min(25_000, remaining()), bundledChromium: charts });
    const page = context.pages()[0] ?? await context.newPage();
    const cdp = await context.browser().newBrowserCDPSession();
    const { processInfo } = await cdp.send("SystemInfo.getProcessInfo");
    chromePid = processInfo.find(({ type }) => type === "browser")?.id;
    await cdp.detach();
    log(`Chrome dedicado PID ${chromePid ?? "no identificado"}; ${new Date().toISOString()}`);
    stage = "Precargar sesión y abrir la portada";
    await context.route("**/*", (route) => {
      const { origin: dest, pathname } = new URL(route.request().url());
      if (dest !== origin || !appMayRead(route.request().method(), pathname)) return route.abort("blockedbyclient");
      browserOrigins.add(dest);
      return route.continue();
    });
    const ws = new URL(origin);
    ws.protocol = "ws:";
    await context.routeWebSocket(/.*/, (socket) => {
      const target = new URL(socket.url());
      if (target.origin !== ws.origin || !appMayUpgrade(target.pathname)) return socket.close();
      browserOrigins.add(target.origin);
      socket.connectToServer();
    });
    await context.addCookies([{ name: "sb-127-auth-token", value: backend.cookie, url: origin, sameSite: "Strict" }]);
    const home = await page.goto(origin, { waitUntil: "load", timeout: remaining() });
    if (!home?.ok() || page.url() !== `${origin}/`) throw new Error("No se pudo mostrar la portada");
    await page.getByText(/Portafolio activo: Cartera sintética · Propietario/i).waitFor({ timeout: remaining() });
    log("Vista previa sintética y de solo lectura. Cierra la ventana dedicada para salir.");
    return { close, context, page, origin, backend, workspace, nextPid: next.pid, chromePid, browserOrigins, nextClosed };
  } catch (error) {
    await close();
    throw new Error(`${stage}: ${error instanceof PreviewError ? error.message : "no se pudo iniciar la vista previa"}. Comprueba las dependencias instaladas y vuelve a ejecutar pnpm dev:preview.`);
  }
}

export async function runPreview({ onReady, ...options } = {}) {
  const controller = new AbortController();
  const interrupt = () => controller.abort();
  for (const event of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(event, interrupt);
  let preview;
  try {
    preview = await startPreview({ ...options, signal: controller.signal });
    await onReady?.(preview);
    if (controller.signal.aborted || preview.page.isClosed() || preview.context.isClosed()) return;
    await Promise.race([
      once(preview.page, "close"), once(preview.context, "close"),
      once(controller.signal, "abort"),
      preview.nextClosed.then(() => { throw new Error("Next salió mientras la vista previa estaba abierta"); }),
    ]);
  } finally {
    try {
      await preview?.close();
    } finally {
      for (const event of ["SIGINT", "SIGTERM", "SIGHUP"]) process.off(event, interrupt);
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runPreview().catch((error) => { process.stderr.write(`${error.message}\n`); process.exitCode = 1; });
}
