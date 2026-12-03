import { createServer } from "node:http";
import { once } from "node:events";

// Independiente del doble OWNER: este servidor nunca autentica una sesión.
export async function startAnonymousBackend() {
  let userRequests = 0;
  const server = createServer((req, res) => {
    const path = URL.parse(req.url, "http://127.0.0.1")?.pathname;
    let status = 403;
    let data = { message: "No disponible en la fixture anónima" };
    if (req.method === "GET" && path === "/auth/v1/user") {
      userRequests++;
      status = 401;
      data = { code: "bad_jwt", message: "Identidad no reconocida" };
    }
    if ((req.method === "GET" && ["/rest/v1/trades", "/rest/v1/assets", "/rest/v1/market_prices", "/rest/v1/eligible_market_prices"].includes(path)) ||
        (req.method === "POST" && ["read_dashboard_trades", "read_dashboard_latest_prices", "read_dashboard_price_history"]
          .some((rpc) => path === `/rest/v1/rpc/${rpc}`))) {
      status = 200;
      data = req.method === "POST" ? { count: 0, rows: [] } : [];
    }
    res.writeHead(status, { "content-type": "application/json" });
    res.end(JSON.stringify(data));
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return {
    origin: `http://127.0.0.1:${server.address().port}`,
    userRequests: () => userRequests,
    close: () => new Promise((resolve) => { server.close(resolve); server.closeAllConnections(); }),
  };
}
