import { createServer } from "node:http";
import { once } from "node:events";
import next from "next";

const { dev = false, ...options } = JSON.parse(process.argv[2]);
const app = next({ ...options, dir: process.cwd(), dev });
const server = createServer(app.getRequestHandler());
process.on("disconnect", async () => {
  server.close();
  server.closeAllConnections();
  try { await app.close(); } finally { process.exit(); }
});
await app.prepare();
server.listen(options.port, options.hostname);
await once(server, "listening");
process.send("ready");
