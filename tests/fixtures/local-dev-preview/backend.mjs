import { randomUUID, randomBytes } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";
import { syntheticAnnualHistory } from "../annual-history.mjs";

const uuid = (group) => `${group}0000000-0000-4000-8000-000000000001`;
const encode = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
const opaque = () => randomBytes(24).toString("base64url");
const demoId = "20000000-0000-0000-0000-000000000001";
const portfolio = { portfolio_id: uuid(2), name: "Cartera sintética", role: "OWNER", base_currency: "USD" };
const asset = { id: uuid(3), ticker: "SINT", yahoo_symbol: "SINT", name: "Activo sintético", sector: "Technology", country: "US", exchange: "NYSE", currency: "USD", asset_type: "STOCK" };
const benchmark = { id: "30000000-0000-4000-8000-000000000002", ticker: "^GSPC", yahoo_symbol: "^GSPC" };
const broker = { id: uuid(4), code: "TRII", name: "Trii" };

export async function startPreviewBackend({ charts = false } = {}) {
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
  const first = new Date(day(45));
  while ([0, 6].includes(first.getUTCDay())) first.setUTCDate(first.getUTCDate() - 1);
  const trade = { id: uuid(5), portfolio_id: portfolio.portfolio_id, broker_id: broker.id, asset_id: asset.id,
    trade_type: "BUY", trade_date: first.toISOString().slice(0, 10), quantity: 2, price_original: "100", commission_original: "0",
    currency_original: "USD", fx_rate_to_usd: "1", price_usd: "100", commission_usd: "0", total_invested_usd: "200",
    source: "MANUAL", source_file_id: null, notes: "Operación semilla", created_at: day(45), updated_at: day(45), deleted_at: null,
    assets: asset, asset, brokers: broker, broker };
  const monthClose = (monthsAgo) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1 - monthsAgo, 0));
  const tradeDate = (monthsAgo) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - monthsAgo, 10)).toISOString().slice(0, 10);
  const chartAsset = { ...asset, id: uuid(6), ticker: "ALIAS", country: "United States", sector: "Information Technology" };
  const market = (asset_id, price_usd, date = observed_at) => ({ id: randomUUID(), asset_id, price_usd, observed_at: date, delayed_until: null });
  const chartTrades = [
    { ...trade, trade_date: tradeDate(3), quantity: 15000, total_invested_usd: "1500000" },
    { ...trade, id: uuid(7), trade_date: tradeDate(2), asset_id: chartAsset.id, assets: chartAsset, asset: chartAsset, quantity: 5000, total_invested_usd: "500000" },
  ];
  const chartHistory = [3, 2, 1].flatMap((ago) => {
    const date = monthClose(ago).toISOString();
    return [market(asset.id, ago === 1 ? "110" : "100", date), market(chartAsset.id, ago === 1 ? "110" : "100", date)];
  });
  const normalHistory = [market(asset.id, "100", day(45)), market(asset.id, "120", day(15)), market(asset.id, "132")];
  const benchmarkHistory = charts ? [3, 2, 1].map((ago) => market(benchmark.id, String(1300 - ago * 100), monthClose(ago).toISOString()))
    : [market(benchmark.id, "1100", day(1)), market(benchmark.id, "1000", day(45))];
  const requests = new Set();
  let nextTradeReadFailure = false;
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
      if (method === "GET" && pathname === "/fixtures/annual-history") {
        if (req.headers.authorization || req.headers.apikey || req.headers.cookie || [...params.keys()].some((key) => !["from", "to", "asset"].includes(key))) return deny();
        requests.add("GET /fixtures/annual-history");
        return send(syntheticAnnualHistory(params, new Map([["SINT:NYSE:USD", "100"]])));
      }
      if (method === "GET" && pathname === "/auth/v1/user") return owner ? send(user) : deny(401);
      if (method === "POST") {
        const rpc = pathname.replace(/^\/rest\/v1\/rpc\//, "");
        const marketRead = rpc === "read_dashboard_latest_prices" || rpc === "read_dashboard_price_history";
        if (!["list_my_portfolio_memberships", "list_portfolio_members", "get_market_data_freshness", "read_dashboard_trades"].includes(rpc) && !marketRead) return deny();
        if (marketRead ? !service : !owner && !(service && rpc === "read_dashboard_trades")) {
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
        if (rpc === "read_dashboard_trades") {
          if (!(owner && body.p_portfolio_id === portfolio.portfolio_id) && !(service && body.p_portfolio_id === demoId)) return deny();
          const rows = (charts ? chartTrades : [trade]).map((item) => ({ ...item, quantity: String(item.quantity) }));
          return send({ count: rows.length, rows });
        }
        const prices = rpc === "read_dashboard_price_history" ? (charts ? chartHistory : normalHistory)
          .filter(({ observed_at }) => Date.parse(observed_at) >= Date.parse(body.p_from) && Date.parse(observed_at) < Date.parse(body.p_to))
          : (charts ? [market(asset.id, "110"), market(chartAsset.id, "110")] : [market(asset.id, "132")]);
        const rows = prices.filter(({ asset_id }) => body.p_asset_ids?.includes(asset_id)).map((item) => ({ ...item, source: "YAHOO",
          ...(rpc === "read_dashboard_latest_prices" ? { price: item.price_usd, currency: "USD", previous_close: "120" } : {}) }));
        return send({ count: rows.length, rows });
      }
      if (method !== "GET") return deny();
      if (pathname === "/rest/v1/market_sync_runs" && service && eq("kind") === "PRICES" &&
          params.get("limit") === "1" && (!params.has("status") || eq("status") === "SUCCESS")) {
        return send([]);
      }
      if (pathname === "/rest/v1/trades") {
        const portfolioId = eq("portfolio_id");
        const demoRead = service && portfolioId === demoId;
        const ownRead = owner && portfolioId === portfolio.portfolio_id;
        const dateRead = service && portfolioId === portfolio.portfolio_id && params.get("select") === "created_at";
        if (!demoRead && !ownRead && !dateRead) return deny();
        if (ownRead && nextTradeReadFailure && params.get("select")?.includes("assets(yahoo_symbol")) {
          nextTradeReadFailure = false;
          return send({ message: "Fallo sintético de lectura" }, 400);
        }
        const rows = (charts ? chartTrades : [trade]).filter((item) => !params.has("id") || eq("id") === item.id)
          .map((item) => dateRead ? { created_at: item.created_at } : { ...item, portfolio_id: portfolioId,
            quantity: params.get("select")?.includes("quantity::text") ? String(item.quantity) : item.quantity });
        return send(only ? rows[0] ?? null : rows, 200, { "content-range": rows.length ? `0-${rows.length - 1}/${rows.length}` : "*/0" });
      }
      if (pathname === "/rest/v1/brokers" && owner) return send(only ? broker : [broker]);
      if (pathname === "/rest/v1/assets" && service && params.get("or") === "(ticker.eq.^GSPC,yahoo_symbol.eq.^GSPC)") {
        return send(only ? benchmark : [benchmark]);
      }
      if (pathname === "/rest/v1/market_prices" && service) {
        const source = eq("source");
        if (["PRICE_HISTORY", "BENCHMARK_HISTORY", "BENCHMARK"].includes(source)) requests.add(`mercado ${source}`);
        if (eq("asset_id") === benchmark.id && eq("source") === "BENCHMARK_HISTORY") {
          return send(benchmarkHistory);
        }
        if (eq("asset_id") === benchmark.id && eq("source") === "BENCHMARK") return send([market(benchmark.id, "1120")]);
      }
      if (pathname === "/rest/v1/eligible_market_prices" && (service || owner)) {
        const matchingAssets = params.get("asset_id")?.match(/^in\.\((.*)\)$/)?.[1].split(",") ?? [];
        if (!matchingAssets.length || params.get("source") !== "in.(PRICE_HISTORY_VERIFIED,PRICE_HISTORY)") return deny();
        const lower = params.getAll("observed_at").find((filter) => filter.startsWith("gte."))?.slice(4);
        const upper = params.getAll("observed_at").find((filter) => filter.startsWith("lte.") || filter.startsWith("lt."));
        const rows = (charts ? chartHistory : normalHistory).filter((row) => matchingAssets.includes(row.asset_id)
          && (!lower || Date.parse(row.observed_at) >= Date.parse(lower))
          && (!upper || Date.parse(row.observed_at) < Date.parse(upper.split(".").slice(1).join(".")) + Number(upper.startsWith("lte."))));
        if (params.has("or")) return send([]);
        return send(params.get("order")?.includes("observed_at.desc") ? [...rows].reverse() : rows);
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
  return { origin, close, session, cookie, publicKey, serviceKey, requests, failNextTradeRead: () => { nextTradeReadFailure = true; } };
}
