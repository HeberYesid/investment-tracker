import assert from "node:assert/strict";
import { test } from "node:test";
import { chromium } from "playwright";
import { createServer } from "node:http";
import { once } from "node:events";
import { access } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { fork } from "node:child_process";
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

const root = fileURLToPath(new URL("../../", import.meta.url));
const prod = process.env.PREVIEW_VERIFY_BUILD === "1";

async function runNormalNext(workspace, backend, mode) {
  const { allocatePreviewPort } = await import("../../scripts/dev-preview.mjs");
  const { createPreviewEnvironment } = await import("./local-dev-preview/workspace.mjs");
  const port = await allocatePreviewPort();
  const origin = `http://127.0.0.1:${port}`;
  const cliOptions = { hostname: "127.0.0.1", port, ...(mode === "dev" && { dev: true, webpack: true }) };
  const normal = fork(fileURLToPath(new URL("./local-dev-preview/normal-next.mjs", import.meta.url)), [JSON.stringify(cliOptions)], {
    cwd: workspace.directory, execArgv: [], stdio: ["ignore", "inherit", "inherit", "ipc"],
    env: { ...createPreviewEnvironment(workspace, { app: origin, backend: backend.origin, publicKey: "normal-fixture-public", serviceKey: "normal-fixture-demo" }),
      NODE_ENV: mode === "dev" ? "development" : "production" },
  });
  const exited = once(normal, "exit");
  const close = async () => {
    if (normal.connected) normal.disconnect();
    if (!await Promise.race([exited.then(() => true), delay(5000, false, { ref: false })])) {
      normal.kill();
      await exited;
    }
    await assertListenerClosed(origin);
  };
  process.stdout.write(`Next normal (${mode}) PID ${normal.pid}, puerto ${port}; Auth anónimo ${backend.origin}; ${new Date().toISOString()}\n`);
  try {
    const ready = await Promise.race([once(normal, "message").then(([msg]) => msg === "ready"), exited.then(() => false), delay(110_000, false, { ref: false })]);
    assert.ok(ready, "Next normal no quedó listo");
    return { origin, close };
  } catch (error) {
    await close();
    throw error;
  }
}

async function assertListenerClosed(origin) {
  await assert.rejects(fetch(`${origin}/`, { redirect: "manual", signal: AbortSignal.timeout(2000) }), (error) => error.cause?.code === "ECONNREFUSED");
}

async function assertNormalAccess(origin, cookie) {
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    const context = await browser.newContext({ serviceWorkers: "block" });
    await context.route("**/*", (route) => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
    await context.routeWebSocket(/.*/, (socket) => socket.close());
    const page = await context.newPage();
    if (!cookie) {
      await page.goto(origin);
      await page.getByTestId("demo-banner").waitFor();
      for (const path of ["/login", "/auth/error"]) {
        assert.equal((await page.goto(origin + path)).status(), 200);
        assert.equal(new URL(page.url()).pathname, path);
      }
    } else {
      await context.addCookies([{ name: "sb-127-auth-token", value: cookie, url: origin }]);
    }
    for (const path of ["/trades", "/trades/new", "/trades/50000000-0000-4000-8000-000000000001/edit", "/import", "/avanzado", "/settings/members"]) {
      await page.goto(origin + path);
      assert.equal(new URL(page.url()).pathname, "/login");
    }
    for (const path of ["/api/v1/trades", "/api/v1/portfolio/members"]) {
      const response = await fetch(origin + path, { redirect: "manual", headers: cookie ? { cookie: `sb-127-auth-token=${cookie}` } : {} });
      assert.equal(response.status, 401);
    }
    const normalProbe = await fetch(`${origin}/__preview_ready`, { redirect: "manual" });
    assert.ok([307, 404].includes(normalProbe.status));
    assert.equal(normalProbe.headers.get("x-local-preview-instance"), null);
  } finally {
    await browser.close();
  }
}

test("preview_arranque_explicito_loopback y preview_perfil_owner_dedicado", { timeout: 150_000 }, async () => {
  const { startPreview } = await import("../../scripts/dev-preview.mjs");
  const preview = await startPreview({ headless: false });
  try {
    assert.match(preview.origin, /^http:\/\/127\.0\.0\.1:\d+$/);
    assert.match(preview.backend.origin, /^http:\/\/127\.0\.0\.1:\d+$/);
    assert.notEqual(preview.origin, preview.backend.origin);
    await preview.page.getByRole("button", { name: "Salir" }).waitFor();
    await preview.page.getByText(/Cartera sintética · Propietario/i).waitFor({ timeout: 5000 }).catch((error) => {
      throw new Error(`No se renderizó la cartera. Lecturas recibidas: ${[...preview.backend.requests].join(", ")}`, { cause: error });
    });
    const style = await preview.page.locator("head link[rel=stylesheet]").evaluateAll((links) => links.map((link) => link.href));
    assert.ok(style.every((url) => new URL(url).origin === preview.origin));
    const css = await Promise.all(style.map((url) => fetch(url, { redirect: "error" }).then((response) => response.text())));
    assert.ok(css.some((text) => /src: ?local\(/.test(text)), "fuentes resueltas por respuestas locales");
    const independent = await chromium.launch({ channel: "chrome" });
    try {
      const clean = await independent.newPage({ serviceWorkers: "block" });
      await clean.context().route("**/*", (route) => new URL(route.request().url()).origin === preview.origin ? route.continue() : route.abort());
      await clean.goto(`${preview.origin}/trades`);
      assert.equal(new URL(clean.url()).pathname, "/login");
    } finally {
      await independent.close();
    }
  } finally {
    await preview.close();
  }
  await assert.rejects(access(preview.workspace.temporary), { code: "ENOENT" });
});

test("preview_rechaza_acciones_fuera_de_alcance en HTTP y WebSocket del navegador", { timeout: 145_000 }, async () => {
  const { startPreview } = await import("../../scripts/dev-preview.mjs");
  let hits = 0;
  const decoy = createServer((_, res) => { hits++; res.end("señuelo"); });
  decoy.on("upgrade", (_, socket) => { hits++; socket.destroy(); });
  decoy.listen(0, "127.0.0.1");
  await once(decoy, "listening");
  const other = `http://127.0.0.1:${decoy.address().port}`;
  let preview;
  try {
    preview = await startPreview({ headless: true });
    const tab = await preview.context.newPage();
    await assert.rejects(tab.goto(other, { timeout: 10_000 }), /ERR_BLOCKED_BY_CLIENT|ERR_FAILED/);
    await tab.close();
    const wsTab = await preview.context.newPage();
    await wsTab.evaluate((target) => new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("No se cerró el WebSocket señuelo")), 5000);
      const socket = new WebSocket(target);
      socket.onclose = () => { clearTimeout(timer); resolve(); };
    }), other.replace(/^http/, "ws"));
    assert.equal(hits, 0);
    const { origin, backend } = preview;
    for (const [method, path] of [["POST", "/api/v1/admin/sync/run"], ["POST", "/api/v1/admin/sync/benchmark-backfill"],
      ["GET", "/auth/callback"], ["POST", "/api/v1/trades"]]) {
      assert.equal((await fetch(origin + path, { method, headers: { cookie: `sb-127-auth-token=${backend.cookie}` } })).status, 403);
    }
    assert.ok(!backend.requests.has("POST /auth/v1/otp"));
    for (const path of ["/auth/v1/otp", "/auth/v1/token", "/functions/v1/sync-prices", "/rest/v1/rpc/enqueue_market_sync"]) {
      assert.equal((await fetch(backend.origin + path, { method: "POST" })).status, 403);
    }
    for (const path of ["/v8/finance/chart/SINT", "/v6/latest/USD"]) {
      assert.equal((await fetch(backend.origin + path)).status, 403);
    }
  } finally {
    await preview?.close();
    await new Promise((resolve) => { decoy.close(resolve); decoy.closeAllConnections(); });
  }
});

test("preview_cierra_ventana_o_interrupcion y preview_limpia_arranque_incompleto", { timeout: 150_000 }, async () => {
  const unrelated = createServer((_, res) => res.end("otra instancia"));
  unrelated.listen(0, "127.0.0.1");
  await once(unrelated, "listening");
  const other = `http://127.0.0.1:${unrelated.address().port}`;
  try {
    const fixture = fileURLToPath(new URL("./local-dev-preview/lifecycle-probe.mjs", import.meta.url));
    // En Windows, la regresión de interrupción ejecuta el CLI real en ctrl-c-win32.ps1.
    const actions = process.platform === "win32" ? ["failure", "window"] : ["failure", "window", "interrupt"];
    for (const action of actions) {
      const child = fork(fixture, [action], { stdio: ["ignore", "pipe", "inherit", "ipc"], execArgv: [] });
      let logs = "";
      child.stdout.on("data", (chunk) => { logs += chunk; process.stdout.write(chunk); });
      const exited = once(child, "exit");
      if (action === "failure") {
        assert.deepEqual(await exited, [1, null]);
        assert.match(logs, /Doble sintético/);
        assert.match(logs, /puertos liberados y temporal eliminado/);
        continue;
      }
      const [{ temporary }] = await Promise.race([once(child, "message"), exited.then(([code]) => { throw new Error(`Launcher salió antes de Chrome: ${code}`); })]);
      if (action === "interrupt") child.send("interrumpir");
      assert.deepEqual(await exited, [0, null]);
      await assert.rejects(access(temporary), { code: "ENOENT" });
    }
    assert.equal(await (await fetch(other)).text(), "otra instancia");
  } finally {
    await new Promise((resolve) => { unrelated.close(resolve); unrelated.closeAllConnections(); });
  }
});

test("preview_muestra_las_siete_pantallas y preview_recorrido_solo_local", { timeout: 240_000 }, async () => {
  const { startPreview } = await import("../../scripts/dev-preview.mjs");
  const preview = await startPreview({ headless: true });
  const { page, origin, backend, browserOrigins } = preview;
  const observed = new Set();
  const failures = new Set();
  page.on("pageerror", (error) => failures.add(error.message.slice(0, 180)));
  page.on("console", (message) => {
    if (message.type() === "error") failures.add(message.text().slice(0, 180));
  });
  page.on("requestfailed", (request) => failures.add(`${new URL(request.url()).pathname}: ${request.failure()?.errorText}`));
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.pathname.endsWith("/edit")) failures.add(`Navegación a ${url.pathname}`);
  });
  page.on("response", (response) => {
    const url = new URL(response.url());
    observed.add(url.origin);
    if (response.status() >= 400) failures.add(`${url.pathname}: HTTP ${response.status()}`);
  });
  try {
    const visit = async (path) => {
      assert.equal((await page.goto(origin + path, { waitUntil: "load", timeout: 60_000 })).status(), 200);
      assert.equal(new URL(page.url()).pathname, path);
    };
    await page.getByText(/264,00/).first().waitFor();
    await visit("/avanzado");
    const table = page.getByRole("table", { name: "Rendimiento anual en USD" });
    await table.getByTestId("annual-return-portfolio").filter({ hasText: /^0\s*%$/ }).first().waitFor();
    assert.deepEqual(await table.getByRole("columnheader").allTextContents(), ["Año", "Mi portafolio", "S&P 500", "Nasdaq-100"]);
    assert.ok(backend.requests.has("GET /fixtures/annual-history"));
    await visit("/trades");
    await page.getByText("SINT", { exact: true }).first().waitFor();
    const edit = page.getByRole("button", { name: "Editar", exact: true });
    await edit.waitFor();
    await visit("/trades/new");
    await page.getByRole("heading", { name: "Nueva Operación", exact: true }).waitFor();
    await page.locator('input[name="quantity"]').waitFor();
    await page.getByLabel("Comisión (USD)", { exact: true }).waitFor();
    await page.getByLabel("Moneda", { exact: true }).selectOption("COP");
    await page.getByLabel("Comisión (COP)", { exact: true }).waitFor();
    await page.getByLabel("Precio unitario (COP)", { exact: true }).waitFor();
    await page.goBack({ waitUntil: "load", timeout: 60_000 });
    await page.waitForURL(`${origin}/trades`, { timeout: 60_000, waitUntil: "commit" });
    await Promise.all([
      page.waitForURL(`${origin}/trades/50000000-0000-4000-8000-000000000001/edit`, { timeout: 60_000, waitUntil: "commit" }),
      edit.click(),
    ]);
    await page.getByRole("heading", { name: "Editar Operación", exact: true }).waitFor();
    assert.equal(await page.locator('input[name="quantity"]').inputValue(), "2");
    assert.equal(await page.locator('input[name="ticker"]').inputValue(), "SINT");
    const historyUrl = `${origin}/api/v1/imports/history`;
    const { promise: historyRelease, resolve: releaseHistory } = Promise.withResolvers();
    const holdHistory = async (route) => {
      await historyRelease;
      await route.continue().catch(() => {});
    };
    await page.route(historyUrl, holdHistory);
    try {
      await visit("/import");
      await page.getByRole("heading", { name: "Importar operaciones", exact: true }).waitFor();
      await page.getByRole("button", { name: /Trii/ }).click();
      await page.locator('input[type="file"]').waitFor({ state: "attached" });
      await page.getByRole("heading", { name: /Cargar archivo.*Trii/ }).waitFor();
      await page.getByRole("heading", { name: "Historial de importaciones" }).waitFor();
      await page.getByRole("status").filter({ hasText: "Cargando historial de importaciones" }).waitFor();
    } finally {
      releaseHistory();
      await page.unroute(historyUrl, holdHistory);
    }
    await page.getByText("No hay importaciones realizadas", { exact: true }).waitFor();
    await visit("/settings/members");
    await page.getByText("owner@example.test", { exact: true }).waitFor();
    await page.locator('form input[type="email"]').waitFor();
    assert.deepEqual([...observed], [origin]);
    assert.ok([...browserOrigins].every((dest) => dest === origin || dest === origin.replace(/^http/, "ws")));
    assert.ok(browserOrigins.has(origin.replace(/^http/, "ws")), "HMR y canal de datos de Next usan exclusivamente su WebSocket local");
    for (const call of ["GET /auth/v1/user", "POST /rest/v1/rpc/read_dashboard_latest_prices", "GET /rest/v1/market_prices", "POST /rest/v1/rpc/list_portfolio_members"]) {
      assert.ok(backend.requests.has(call), call);
    }
  } catch (error) {
    const text = await page.locator("body").innerText({ timeout: 2000 }).catch(() => "sin DOM");
    throw new Error(`Pantalla ${new URL(page.url()).pathname}: ${text.slice(0, 1500)}. Backend: ${[...backend.requests].join(", ")}. Navegador: ${[...failures].join(", ")}`, { cause: error });
  } finally {
    await preview.close();
  }
});

test("ui_polish_mantiene_pantallas_controles_y_foco_a_320px", { timeout: 240_000 }, async () => {
  const { startPreview } = await import("../../scripts/dev-preview.mjs");
  const preview = await startPreview({ headless: true, charts: true });
  const { page, origin } = preview;
  const tradeQueries = [];
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.pathname === "/api/v1/trades" && request.method() === "GET") tradeQueries.push(url.searchParams);
  });
  const assertFits = async () => {
    const heading = page.getByRole("heading", { level: 1 });
    await heading.waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), new URL(page.url()).pathname);
  };
  try {
    await page.setViewportSize({ width: 320, height: 850 });
    await page.goto(`${origin}/trades`);
    await page.getByText("SINT", { exact: true }).waitFor();
    await page.getByText("15.000", { exact: true }).waitFor();
    const includeSmallTrades = page.getByRole("checkbox", { name: "Incluir operaciones de menos de 1 USD" });
    assert.ok(await includeSmallTrades.isVisible(), "el filtro de importe se puede usar sin abrir Filtros");
    assert.equal(await includeSmallTrades.isChecked(), false);
    const total = page.getByText("Total (USD)", { exact: true }).first().locator("+ dd");
    assert.ok(await total.evaluate((element) => {
      const range = document.createRange();
      range.selectNodeContents(element);
      return range.getClientRects().length === 1;
    }), "el importe completo de la operación cabe en una línea a 320 px");
    await page.goto(origin);
    const chart = page.getByTestId("evolution-chart");
    const range = chart.getByRole("group", { name: "Rango del gráfico" });
    await range.getByText("Las fechas solo cambian el gráfico.", { exact: true }).waitFor();
    assert.ok(await page.getByTestId("summary-cards").evaluate((element) =>
      Boolean(element.compareDocumentPosition(document.querySelector('[data-testid="evolution-chart"]')) & Node.DOCUMENT_POSITION_FOLLOWING)));
    await assertFits();
    const nav = page.getByRole("navigation", { name: "Navegación principal" });
    assert.equal(await nav.getByRole("link", { name: "Resumen" }).getAttribute("aria-current"), "page");
    const theme = page.getByTestId("theme-toggle-fab");
    assert.equal(await theme.innerText(), "Tema");
    assert.match(await theme.getAttribute("aria-label"), /Tema del sistema activo/);
    await theme.focus();
    await page.keyboard.press("Enter");
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => document.documentElement.dataset.theme === "dark");
    assert.match(await theme.getAttribute("aria-label"), /Tema oscuro activo/);
    for (const name of ["Salir", "Resumen", "Avanzado", "Operaciones"]) {
      await page.keyboard.press("Tab");
      const control = name === "Salir" ? page.getByRole("button", { name }) : nav.getByRole("link", { name });
      assert.ok(await control.evaluate((element) => element.matches(":focus-visible") && getComputedStyle(element).outlineStyle !== "none"), name);
    }
    await page.keyboard.press("Enter");
    await page.waitForURL(`${origin}/trades`, { waitUntil: "commit" });
    await page.getByText("SINT", { exact: true }).waitFor();
    await page.getByRole("button", { name: "Filtros" }).click();
    assert.equal(tradeQueries.length, 0, "el listado inicial ya llega desde el servidor");
    const filtered = page.waitForResponse((response) => {
      const url = new URL(response.url());
      return url.pathname === "/api/v1/trades" && url.searchParams.get("trade_type") === "BUY";
    });
    await page.getByLabel("Tipo de operación").selectOption("BUY");
    assert.equal((await filtered).status(), 200);
    await page.getByText("SINT", { exact: true }).waitFor();
    assert.equal(tradeQueries.at(-1).get("min_total_usd"), "1");
    const withoutMinimum = page.waitForResponse((response) => {
      const url = new URL(response.url());
      return url.pathname === "/api/v1/trades" && !url.searchParams.has("min_total_usd");
    });
    await includeSmallTrades.focus();
    await page.keyboard.press("Space");
    assert.equal((await withoutMinimum).status(), 200);
    assert.equal(tradeQueries.at(-1).get("trade_type"), "BUY");
    assert.equal(await includeSmallTrades.isChecked(), true);
    assert.ok(await includeSmallTrades.evaluate((element) => document.activeElement === element));
    const withMinimum = page.waitForResponse((response) => {
      const url = new URL(response.url());
      return url.pathname === "/api/v1/trades" && url.searchParams.get("min_total_usd") === "1";
    });
    await page.keyboard.press("Space");
    assert.equal((await withMinimum).status(), 200);
    assert.equal(await includeSmallTrades.isChecked(), false);
    await page.getByText("SINT", { exact: true }).waitFor();
    await assertFits();

    for (const path of ["/avanzado", "/trades/new", "/trades/50000000-0000-4000-8000-000000000001/edit", "/import", "/settings/members"]) {
      await page.goto(origin + path);
      assert.equal(new URL(page.url()).pathname, path);
      await assertFits();
    }
    await page.goto(`${origin}/import`);
    await page.getByRole("button", { name: /Trii/ }).focus();
    await page.keyboard.press("Enter");
    const uploadHeading = page.getByRole("heading", { name: /Cargar archivo.*Trii/ });
    await page.waitForFunction(() => document.activeElement?.matches("h2[tabindex='-1']"));
    assert.ok(await uploadHeading.evaluate((element) => document.activeElement === element));
    const file = page.getByLabel("Seleccionar archivo");
    await page.keyboard.press("Tab");
    await page.keyboard.press("Tab");
    assert.ok(await file.evaluate((element) => element.matches(":focus-visible") && getComputedStyle(element.closest("label")).outlineStyle !== "none"));
    const fxRate = page.getByRole("textbox", { name: "TRM (1 USD a COP)" });
    assert.equal(await fxRate.getAttribute("inputmode"), "decimal");
    const fxHelp = await fxRate.getAttribute("aria-describedby");
    assert.ok(fxHelp);
    assert.match(await page.locator(`#${fxHelp}`).innerText(), /una sola tasa por archivo/i);
    await assertFits();
    await page.context().clearCookies();
    await page.goto(`${origin}/trades`);
    await page.waitForURL((url) => url.pathname === "/login" && url.searchParams.get("next") === "/trades");
    await page.getByLabel("Correo electrónico").waitFor();
    await assertFits();
  } finally {
    await preview.close();
  }
});

test("preview_no_altera_acceso_normal y preview_entorno_y_caches_aislados con dos Next", { timeout: 300_000, skip: prod }, async () => {
  const { startPreview } = await import("../../scripts/dev-preview.mjs");
  const { createPreviewWorkspace } = await import("./local-dev-preview/workspace.mjs");
  const { startAnonymousBackend } = await import("./local-dev-preview/normal.mjs");
  const source = await createPreviewWorkspace(root);
  const backend = await startAnonymousBackend();
  let normal, preview;
  try {
    await writeFile(join(source.directory, ".env.local"), `NEXT_PUBLIC_PREVIEW_DECOY=http://127.0.0.1:9\n`);
    normal = await runNormalNext(source, backend, "dev");
    await assertNormalAccess(normal.origin);
    const cache = join(source.directory, ".next", "dev", "preview-sentinel.txt");
    await writeFile(cache, "solo Next normal");
    preview = await startPreview({ projectRoot: source.directory, headless: true });
    assert.notEqual(preview.origin, normal.origin);
    await access(join(preview.workspace.directory, ".next", "dev"));
    for (const path of [".env.local", ".next/dev/preview-sentinel.txt"]) {
      await assert.rejects(access(join(preview.workspace.directory, path)), { code: "ENOENT" });
    }
    assert.equal(await readFile(cache, "utf8"), "solo Next normal");
    await preview.close();
    assert.equal((await fetch(`${normal.origin}/login`, { redirect: "manual" })).status, 200);
  } finally {
    try { await preview?.close(); } finally {
      try { await normal?.close(); } finally { await backend.close(); await source.dispose(); }
    }
  }
});

test("preview_build_no_acepta_sesion_sintetica", { timeout: 300_000, skip: !prod }, async () => {
  const { createPreviewWorkspace, createPreviewEnvironment } = await import("./local-dev-preview/workspace.mjs");
  const { startAnonymousBackend } = await import("./local-dev-preview/normal.mjs");
  const { startPreviewBackend } = await import("./local-dev-preview/backend.mjs");
  const workspace = await createPreviewWorkspace(root);
  const backend = await startAnonymousBackend();
  const previewBackend = await startPreviewBackend();
  let normal;
  try {
    // El build tipa los tests de src que importan esta fixture de XTB.
    const fixtureDir = join("tests", "fixtures", "files");
    const xtbFixture = join(fixtureDir, "xtb-cash-operations.ts");
    await mkdir(join(workspace.directory, fixtureDir), { recursive: true });
    await copyFile(join(root, xtbFixture), join(workspace.directory, xtbFixture));
    const env = createPreviewEnvironment(workspace, { app: "http://127.0.0.1:49997", backend: backend.origin,
      publicKey: "normal-fixture-public", serviceKey: "normal-fixture-demo" });
    const build = fork(join(root, "node_modules", "next", "dist", "bin", "next"), ["build", "--webpack"], {
      cwd: workspace.directory, env, execArgv: [], stdio: ["ignore", "inherit", "inherit", "ipc"],
    });
    process.stdout.write(`Build Next PID ${build.pid}; ${new Date().toISOString()}\n`);
    assert.deepEqual(await once(build, "exit"), [0, null]);
    normal = await runNormalNext(workspace, backend, "start");
    await assertNormalAccess(normal.origin, previewBackend.cookie);
    assert.ok(backend.userRequests() >= 2);
  } finally {
    try { await normal?.close(); } finally {
      await Promise.all([backend.close(), previewBackend.close()]);
      await workspace.dispose();
    }
  }
});
