import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { setTimeout as wait } from "node:timers/promises";
import { once } from "node:events";
import { ensureLocalBuild } from "./local-build.mjs";

const url = "http://127.0.0.1:3000";

function openApp() {
  console.log(`Investment Tracker en ${url}`);
  if (!process.argv.includes("--sin-navegador")) {
    spawn("cmd.exe", ["/d", "/c", "start", "", url], { stdio: "ignore" });
  }
}

async function isRunning() {
  try {
    const response = await fetch(url + "/login", { signal: AbortSignal.timeout(10000), redirect: "manual" });
    return response.ok && (await response.text()).includes("Investment Tracker</title>");
  } catch {
    return false;
  }
}

if (await isRunning()) {
  openApp();
} else {
  console.log("Deja esta ventana abierta. Para detener el servidor pulsa Ctrl+C.");
  const next = fileURLToPath(import.meta.resolve("next/dist/bin/next"));
  await ensureLocalBuild(process.cwd(), async () => {
    console.log("Preparando la versión optimizada. Este paso puede tardar la primera vez.");
    const child = spawn(process.execPath, [next, "build"], { stdio: "inherit" });
    const [code] = await once(child, "exit");
    if (code !== 0) throw new Error("No se pudo compilar Investment Tracker.");
  });
  const server = spawn(process.execPath, [next, "start", "--hostname", "127.0.0.1", "--port", "3000"], {
    stdio: "inherit",
  });
  server.once("exit", (code) => {
    process.exitCode = code ?? 1;
  });
  for (let attempt = 0; attempt < 360 && server.exitCode === null && !server.signalCode; attempt++) {
    await wait(250);
    if (await isRunning()) {
      openApp();
      break;
    }
  }
}
