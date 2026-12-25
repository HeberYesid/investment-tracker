// @vitest-environment node
import { beforeAll, beforeEach, afterAll, describe, expect, it, vi } from "vitest";

const clients = vi.hoisted(() => ({ getServiceClient: vi.fn() }));
vi.mock("../supabase/functions/_shared/supabase", () => clients);

const serve = vi.fn<(handler: (request: Request) => Promise<Response>) => void>();
const env = vi.fn<(name: string) => string | undefined>();

const runId = "aaaaaaaa-1111-4111-8111-aaaaaaaaaaaa";
const signal = { event: "history-ready" };

const workers = ["PRICES", "PRICES_HISTORY"] as const;
const fetchMock = vi.fn<typeof fetch>();
type Handler = (request: Request) => Promise<Response>;
let handlers: Handler[];

beforeAll(async () => {
  vi.stubGlobal("Deno", { env: { get: env }, serve });
  vi.stubGlobal("fetch", fetchMock);
  await vi.importActual("../supabase/functions/sync-prices/index");
  await vi.importActual("../supabase/functions/sync-asset-prices-history/index");
  handlers = serve.mock.calls.map(([handler]) => handler);
});

beforeEach(() => {
  env.mockReset();
  clients.getServiceClient.mockReset();
  fetchMock.mockReset().mockRejectedValue(new Error("Red no prevista por la fixture"));
});

afterAll(() => vi.unstubAllGlobals());

type FixtureResult = { data?: unknown; count?: number; error: { message: string } | null };

function workerFixture(kind: typeof workers[number], failWork = false, tradeAssets?: unknown[], cachedPrices: Array<Record<string, unknown>> = []) {
  const runs: Array<Record<string, unknown>> = [
    { id: runId, kind, status: "PENDING", started_at: new Date().toISOString() },
  ];
  const inserts: Array<{ table: string; values: unknown }> = [];
  const activeAsset = { asset_id: "asset-a", assets: { yahoo_symbol: "SYNTH", ticker: "SYNTH" } };
  const benchmark = { id: "benchmark", ticker: "^GSPC", yahoo_symbol: "^GSPC" };

  const rpc = vi.fn(async (_name: string, args: { p_asset_id: string; p_points: unknown[] }) => {
    if (_name === "claim_price_history_run") {
      const pending = runs.find((row) => row.kind === "PRICES_HISTORY" && row.status === "PENDING");
      if (pending) pending.status = "RUNNING";
      return { data: pending?.id ?? null, error: null };
    }
    inserts.push({ table: "market_prices", values: { asset_id: args.p_asset_id } });
    return { data: { inserted: args.p_points.length, rejected: 0, skipped: 0 }, error: null };
  });
  const client = { rpc, from: (table: string) => {
    let values: Record<string, unknown> = {};
    let inserting = false;
    let head = false;
    const filters: Record<string, unknown> = {};
    let startedAfter: string | undefined;
    const execute = (): FixtureResult => {
      switch (table) {
        case "market_sync_runs": {
          const row = runs.find((r) => Object.entries(filters).every(([key, value]) => r[key] === value)
            && (!startedAfter || String(r.started_at) > startedAfter));
          if (row) Object.assign(row, values);
          return { data: row ? { id: row.id } : null, error: null };
        }
        case "trades": return failWork
          ? { error: { message: "detalle privado de la cartera" } }
          : { data: (tradeAssets ?? [activeAsset]).filter((row) => !filters["assets.currency"] ||
            (row as { assets?: { currency?: string } }).assets?.currency === filters["assets.currency"]), error: null };
        case "assets": return { data: benchmark, error: null };
        case "market_prices":
          if (head) return { count: 0, error: null };
          if (!inserting) {
            if (Object.keys(values).length > 0) throw new Error("La fixture solo admite inserciones de cotizaciones");
            return { data: cachedPrices.filter((row) => Object.entries(filters).every(([key, value]) => row[key] === value)), error: null };
          }
          cachedPrices.push(...(Array.isArray(values) ? values : [values]));
          break;
        case "fx_rates":
          if (!inserting) return { data: { rate: 0.00025 }, error: null };
          break;
        default: throw new Error(`Tabla no prevista por la fixture: ${table}`);
      }
      inserts.push({ table, values });
      return { error: null };
    };
    const chain = {
      update: (data: typeof values) => { values = data; return chain; },
      insert: (data: typeof values) => { values = data; inserting = true; return chain; },
      eq: (key: string, value: unknown) => { filters[key] = value; return chain; },
      gt: (_key: string, value: string) => { startedAfter = value; return chain; },
      select: (_fields: string, options?: { head?: boolean }) => { head = Boolean(options?.head); return chain; },
      is: () => chain, in: () => chain, gte: () => chain, lt: () => chain, lte: () => chain, not: () => chain,
      order: () => chain, limit: () => chain, or: () => chain,
      range: async (from: number) => from === 0 ? execute() : { data: [], error: null },
      maybeSingle: async () => execute(),
      then: (resolve: (result: FixtureResult) => void) => resolve(execute()),
    };
    return chain;
  } };
  clients.getServiceClient.mockReturnValue(client);
  return { runs, inserts, cachedPrices, rpc };
}

describe("símbolos del catálogo en los workers de precios", () => {
  it.each(["PRICES", "PRICES_HISTORY"] as const)("%s no consulta ni persiste precios de altas sin símbolo verificado", async (kind) => {
    const legacy = { asset_id: "referencia-previa", assets: { ticker: "ALFA", yahoo_symbol: null, requires_verified_quote_symbol: false } };
    const pending = { asset_id: "alta-pendiente", assets: { ...legacy.assets, requires_verified_quote_symbol: true } };
    const linked = { asset_id: "alta-verificada", assets: { ...pending.assets, yahoo_symbol: "ALFA.CO" } };
    const { runs, inserts } = workerFixture(kind, false, [legacy, pending, linked]);
    fetchMock.mockImplementation(async (url) => {
      const symbol = decodeURIComponent(new URL(String(url)).pathname.split("/").at(-1) ?? "");
      return Response.json({ chart: { result: [{ meta: { regularMarketPrice: 200, currency: "USD", symbol },
        timestamp: [1736942400], indicators: { quote: [{ close: [80] }] } }] } });
    });

    const response = await handlers[workers.indexOf(kind)](new Request("http://localhost/fixture", {
      method: "POST", body: JSON.stringify(kind === "PRICES_HISTORY" ? signal : { runId }),
    }));
    expect(response.status).toBe(kind === "PRICES_HISTORY" ? 204 : 200);
    const symbols = fetchMock.mock.calls.map(([url]) => decodeURIComponent(new URL(String(url)).pathname.split("/").at(-1) ?? ""));
    expect(symbols).toEqual(kind === "PRICES" ? ["ALFA", "ALFA.CO", "^GSPC", "^GSPC"] : ["ALFA.CO"]);
    const assetIds = inserts.flatMap(({ values }) => Array.isArray(values) ? values : [values]).map((value) => value.asset_id);
    expect(assetIds).toEqual(kind === "PRICES" ? [legacy.asset_id, linked.asset_id, "benchmark", "benchmark"] : [linked.asset_id]);
    expect(runs[0].status).toBe("SUCCESS");
  });

  it("informa si el proveedor devuelve otro símbolo y no acredita ese cierre para el activo", async () => {
    const { runs, rpc } = workerFixture("PRICES_HISTORY");
    fetchMock.mockResolvedValueOnce(Response.json({ chart: { result: [{
      meta: { currency: "USD", symbol: "OTHER" }, timestamp: [1736942400], indicators: { quote: [{ close: [80] }] },
    }] } }));
    const response = await handlers[1](new Request("http://localhost/fixture", {
      method: "POST", body: JSON.stringify(signal),
    }));
    expect(response.status).toBe(204);
    expect(await response.text()).toBe("");
    expect(runs[0].assets_processed).toBe(0);
    expect(JSON.parse(String(runs[0].error))).toMatchObject([
      { assetId: "asset-a", symbol: "SYNTH", message: expect.stringContaining("no confirmó el símbolo") },
    ]);
    expect(rpc).toHaveBeenCalledExactlyOnceWith("claim_price_history_run");
  });

  it("rechaza la selección externa del trabajo y procesa una sola vez dos avisos simultáneos", async () => {
    const { runs } = workerFixture("PRICES_HISTORY");
    const post = (body: object) => handlers[1](new Request("http://localhost/fixture", {
      method: "POST", body: JSON.stringify(body),
    }));
    expect((await post({ ...signal, runId })).status).toBe(401);
    expect(clients.getServiceClient).not.toHaveBeenCalled();
    fetchMock.mockResolvedValue(Response.json({}, { status: 404 }));
    const responses = await Promise.all([post(signal), post(signal)]);
    expect(responses.map((result) => result.status)).toEqual([204, 204]);
    expect(runs[0].status).toBe("SUCCESS");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect((await post(signal)).status).toBe(204);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe("sincronización de cotizaciones solo con Yahoo", () => {
  const holdings = [
    { asset_id: "apple", assets: { ticker: "AAPL", yahoo_symbol: "AAPL", currency: "USD", asset_type: "STOCK", exchange: "NASDAQ" } },
    { asset_id: "microsoft", assets: { ticker: "MSFT", yahoo_symbol: "MSFT", currency: "USD", asset_type: "STOCK", exchange: "NASDAQ" } },
  ];
  const yahooQuote = (symbol = "^GSPC") => Response.json({ chart: { result: [{
    meta: { regularMarketPrice: 200, currency: "USD", symbol }, timestamp: [1736942400],
    indicators: { quote: [{ close: [80] }] },
  }] } });

  it.each(["USD", "COP", "EUR", undefined])("persiste en el fallback del benchmark solo histórico en USD explícito (%s)", async (currency) => {
    const { rpc } = workerFixture("PRICES", false, []);
    fetchMock.mockImplementation(async (input) => new URL(String(input)).searchParams.get("range") === "2y"
      ? Response.json({ chart: { result: [{ meta: { symbol: "^GSPC", currency }, timestamp: [1736942400],
        indicators: { quote: [{ close: [80] }] } }] } })
      : yahooQuote());

    const response = await handlers[0](new Request("http://localhost/fixture", { method: "POST", body: JSON.stringify({ runId }) }));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ benchmarkBackfill: { inserted: currency === "USD" ? 1 : 0 } });
    if (currency === "USD") {
      expect(rpc).toHaveBeenCalledExactlyOnceWith("save_verified_price_history", expect.objectContaining({
        p_asset_id: "benchmark", p_source: "BENCHMARK_HISTORY", p_currency: "USD", p_symbol: "^GSPC",
      }));
    } else {
      expect(rpc).not.toHaveBeenCalled();
    }
  });

  it.each([
    { failure: "HTTP 429", code: "RATE_LIMITED", message: "Yahoo: 429 for AAPL" },
    { failure: "error de red", code: "TRANSIENT", message: "Yahoo: request failed for AAPL" },
  ])("conserva la cotización anterior sin otro proveedor si Yahoo falla ($failure)", async ({ failure, code, message }) => {
    const previous = { asset_id: "apple", price_usd: 191, source: "YAHOO", observed_at: "2026-06-16T20:00:00Z" };
    const { cachedPrices, runs } = workerFixture("PRICES", false, holdings, [{ ...previous }]);
    fetchMock.mockImplementation(async (input) => {
      const url = new URL(String(input));
      if (url.pathname.endsWith("/AAPL")) {
        if (failure === "error de red") throw new Error("Fallo simulado de red");
        return new Response(null, { status: 429 });
      }
      return yahooQuote(decodeURIComponent(url.pathname.split("/").at(-1) ?? ""));
    });

    const response = await handlers[0](new Request("http://localhost/fixture", { method: "POST", body: JSON.stringify({ runId }) }));

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ errors: [{ symbol: "AAPL", message }] });
    expect(new Set(fetchMock.mock.calls.map(([url]) => new URL(String(url)).hostname))).toEqual(new Set(["query1.finance.yahoo.com"]));
    expect(cachedPrices.filter((row) => row.asset_id === "apple")).toEqual([previous]);
    expect(runs[0]).toMatchObject({ status: "SUCCESS", failed_assets: { apple: code } });
    expect(cachedPrices).toContainEqual(expect.objectContaining({ asset_id: "microsoft", source: "YAHOO" }));
  });
});
