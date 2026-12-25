import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { setTimeout as wait } from "node:timers/promises";

const url = "http://127.0.0.1:3000";

function openApp() {
  console.log(`Investment Tracker en ${url}`);
  if (!process.argv.includes("--sin-navegador")) {
    spawn("cmd.exe", ["/d", "/c", "start", "", url], { stdio: "ignore" });
  }
}

async function isRunning() {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(60000), redirect: "manual" });
    return response.ok && (await response.text()).includes("<title>Investment Tracker</title>");
  } catch {
    return false;
  }
}

if (await isRunning()) {
  openApp();
} else {
  console.log("Deja esta ventana abierta. Para detener el servidor pulsa Ctrl+C.");
  const next = fileURLToPath(import.meta.resolve("next/dist/bin/next"));
  const server = spawn(process.execPath, [next, "dev", "--hostname", "127.0.0.1", "--port", "3000"], {
    stdio: "inherit",
  });
  server.once("exit", (code) => {
    process.exitCode = code ?? 1;
  });
  for (let attempt = 0; attempt < 90 && server.exitCode === null && !server.signalCode; attempt++) {
    await wait(1000);
    if (await isRunning()) {
      openApp();
      break;
    }
  }
}
