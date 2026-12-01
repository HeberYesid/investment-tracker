import { runPreview } from "../../../scripts/dev-preview.mjs";

const action = process.argv[2];
if (action === "interrupt") {
  process.once("message", (message) => {
    if (message !== "interrumpir") return;
    process.kill(process.pid, "SIGINT");
  });
}

try {
  await runPreview({ headless: true, onReady: async (preview) => {
    process.send({ temporary: preview.workspace.temporary });
    if (action === "window") await preview.page.close();
  }, log: (line) => {
    process.stdout.write(`${line}\n`);
    if (action === "failure" && line.startsWith("Next dev ")) throw new Error("Fallo inducido tras arrancar el proceso Next");
  } });
} finally {
  if (process.connected) process.disconnect();
}
