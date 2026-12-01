import { randomUUID, randomBytes } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";

const uuid = (group) => `${group}0000000-0000-4000-8000-000000000001`;
const encode = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
const opaque = () => randomBytes(24).toString("base64url");
const demoId = "20000000-0000-0000-0000-000000000001";
const portfolio = { portfolio_id: uuid(2), name: "Cartera sintética", role: "OWNER", base_currency: "USD" };
const asset = { id: uuid(3), ticker: "SINT", name: "Activo sintético", sector: "Technology", country: "US", exchange: "NYSE", currency: "USD", asset_type: "STOCK" };
const benchmark = { id: "30000000-0000-4000-8000-000000000002", ticker: "^GSPC", yahoo_symbol: "^GSPC" };
const broker = { id: uuid(4), code: "TRII", name: "Trii" };

export async function startPreviewBackend() {
  const now = new Date();
  const observed_at = now.toISOString();
  const day = (days) => new Date(+now - days * 86_400_000).toISOString();
  const user = { id: randomUUID(), email: "owner@example.test", aud: "authenticated", role: "authenticated",
    app_metadata: {}, user_metadata: {}, created_at: observed_at };
  const expires_at = Math.floor(+now / 1000) + 86_400;
  const session = { access_token: `${encode({ alg: "HS256", typ: "JWT" })}.${encode({ sub: user.id, exp: expires_at })}.${opaque()}`,
    refresh_token: opaque(), token_type: "bearer", expires_in: 86_400, expires_at, user };
  const publicKey = `preview-public-${opaque()}`;
  const serviceKey = `preview-demo-${opaque()}`;
  const cookie = `base64-${encode(session)}`;
  const trade = { id: uuid(5), portfolio_id: portfolio.portfolio_id, broker_id: broker.id, asset_id: asset.id,
    trade_type: "BUY", trade_date: day(45).slice(0, 10), quantity: 2, price_original: "100", commission_original: "0",
    currency_original: "USD", fx_rate_to_usd: "1", price_usd: "100", commission_usd: "0", total_invested_usd: "200",
    source: "MANUAL", source_file_id: null, notes: "Operación semilla", created_at: day(45), updated_at: day(45), deleted_at: null,
    assets: asset, asset, brokers: broker, broker };
  const market = (asset_id, price_usd, date = observed_at) => ({ asset_id, price_usd, observed_at: date, delayed_until: null });
  const requests = new Set();
  let origin;
  const server = createServer(async (req, res) => {
    const send = (data, status = 200, headers = {}) => {
      res.writeHead(status, { "content-type": "application/json", ...headers });
      res.end(JSON.stringify(data));
    };
    const deny = (status = 403) => send({ message: "Operación no disponible en la vista previa" }, status);
    try {
      // El doble también sirve de proxy de rechazo. Nunca interpretar un destino absoluto como ruta local.
      if (req.headers.host !== new URL(origin).host || !req.url.startsWith("/")) return deny();
      const url = new URL(req.url, origin);
      if (url.origin !== origin) return deny();
      const { pathname, searchParams: params } = url;
      const { method } = req;
      const owner = req.headers.authorization === `Bearer ${session.access_token}`;
      const service = req.headers.authorization === `Bearer ${serviceKey}`;
      const eq = (key) => params.get(key)?.match(/^eq\.(.*)$/)?.[1];
      const only = req.headers.accept?.includes("vnd.pgrst.object");
      // Los diagnósticos no retienen URLs completas, cabeceras, cuerpos ni credenciales.
      if (/^\/(?:ready$|auth\/v1\/[a-z_-]+$|rest\/v1\/(?:rpc\/)?[a-z_]+$)/.test(pathname) && requests.size < 100) {
        requests.add(`${method} ${pathname}`);
      }
      if (method === "GET" && pathname === "/ready") return send({ ready: true });
      if (method === "GET" && pathname === "/auth/v1/user") return owner ? send(user) : deny(401);
      if (method === "POST") {
        const rpc = pathname.replace(/^\/rest\/v1\/rpc\//, "");
        if (!["list_my_portfolio_memberships", "list_portfolio_members", "get_market_data_freshness", "get_latest_market_prices"].includes(rpc)) return deny();
        if (!(rpc === "get_latest_market_prices" ? service : owner)) {
          requests.add(`denegado ${rpc}`);
          return deny();
        }
        let raw = "";
        for await (const chunk of req) {
          raw += chunk;
          if (raw.length > 4096) return deny(413);
        }
        const body = raw.trim() ? JSON.parse(raw) : {};
        if (rpc === "list_my_portfolio_memberships") return send([portfolio]);
        if (rpc === "list_portfolio_members") return body.p_portfolio_id === portfolio.portfolio_id
          ? send([{ user_id: user.id, email: user.email, role: "OWNER", created_at: user.created_at }]) : deny();
        if (rpc === "get_market_data_freshness") return send([]);
        return Array.isArray(body.p_asset_ids) && body.p_asset_ids.includes(asset.id) ? send([market(asset.id, "132")]) : send([]);
      }
      if (method !== "GET") return deny();
      if (pathname === "/rest/v1/trades") {
        const portfolioId = eq("portfolio_id");
        const demoRead = service && portfolioId === demoId;
        const ownRead = owner && portfolioId === portfolio.portfolio_id;
        const dateRead = service && portfolioId === portfolio.portfolio_id && params.get("select") === "created_at";
        if (!demoRead && !ownRead && !dateRead) return deny();
        const quantity = params.get("select")?.includes("quantity::text") ? String(trade.quantity) : trade.quantity;
        const rows = params.has("id") && eq("id") !== trade.id ? []
          : [dateRead ? { created_at: trade.created_at } : { ...trade, portfolio_id: portfolioId, quantity }];
        return send(only ? rows[0] ?? null : rows, 200, { "content-range": rows.length ? "0-0/1" : "*/0" });
      }
      if (pathname === "/rest/v1/brokers" && owner) return send(only ? broker : [broker]);
      if (pathname === "/rest/v1/assets" && service && params.get("or") === "(ticker.eq.^GSPC,yahoo_symbol.eq.^GSPC)") {
        return send(only ? benchmark : [benchmark]);
      }
      if (pathname === "/rest/v1/market_prices" && service) {
        const source = eq("source");
        if (["PRICE_HISTORY", "BENCHMARK_HISTORY", "BENCHMARK"].includes(source)) requests.add(`mercado ${source}`);
        if (eq("asset_id") === benchmark.id && eq("source") === "BENCHMARK_HISTORY") {
          return send([market(benchmark.id, "1100", day(1)), market(benchmark.id, "1000", day(45))]);
        }
        if (eq("asset_id") === benchmark.id && eq("source") === "BENCHMARK") return send([market(benchmark.id, "1120")]);
        if (params.get("asset_id") === `in.(${asset.id})` && eq("source") === "PRICE_HISTORY") {
          return send([market(asset.id, "100", day(45)), market(asset.id, "120", day(15)), market(asset.id, "132")]);
        }
      }
      if (pathname === "/rest/v1/csv_imports" && owner && eq("portfolio_id") === portfolio.portfolio_id) {
        return send([], 200, { "content-range": "*/0" });
      }
      return deny();
    } catch {
      requests.add("petición inválida");
      return deny(400);
    }
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  origin = `http://127.0.0.1:${server.address().port}`;
  let closing;
  const close = () => closing ??= new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
    server.closeAllConnections();
  });
  return { origin, close, session, cookie, publicKey, serviceKey, requests };
}
