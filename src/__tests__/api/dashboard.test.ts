import { describe, it, expect, vi, beforeEach, type Mock } from "vitest";
import { NextRequest } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { loadDashboardPage } from "@/lib/dashboard/aggregate";

type MockBuilder = Record<string, Mock>;

const queuedResults: Record<string, unknown>[] = [];
const builders: MockBuilder[] = [];

function createBuilder(): MockBuilder {
  const builder: MockBuilder = {};
  const chainMethods = [
    "select", "insert", "update", "eq", "is",
    "order", "range", "single", "maybeSingle", "limit", "gt", "gte", "lt", "lte", "in", "or", "not",
  ];
  for (const method of chainMethods) {
    builder[method] = vi.fn().mockReturnValue(builder);
  }
  builder.then = vi.fn((resolve: (v: unknown) => void) => {
    const result = queuedResults.shift();
    resolve(result ?? { data: [], error: null });
  });
  builders.push(builder);
  return builder;
}

const mockSupabase = {
  from: vi.fn().mockImplementation(() => createBuilder()),
  rpc: vi.fn().mockImplementation(() => {
    const result = queuedResults.shift();
    return Promise.resolve(result ?? { data: null, error: null });
  }),
  auth: {
    getUser: vi.fn().mockResolvedValue({
      data: { user: { id: "user-id-1" } },
      error: null,
    }),
  },
};

vi.mock("@/lib/supabase/server", () => ({
  createUserSupabaseClient: () => Promise.resolve(mockSupabase),
  createServiceSupabaseClient: () => mockSupabase,
}));

vi.mock("next/cache", () => ({
  cacheTag: vi.fn(),
  cacheLife: vi.fn(),
}));

vi.mock("@/lib/supabase/auth", () => ({
  resolvePortfolioContext: async () => ({ kind: "active", portfolio: {
      portfolioId: "p1",
      role: "OWNER",
      portfolio: {
        id: "p1",
        name: "Mi portafolio",
        base_currency: "USD",
      },
    } }),
}));

import { GET as summaryGET } from "@/app/api/v1/dashboard/summary/route";
import { GET as aggregateGET } from "@/app/api/v1/dashboard/aggregate/route";
import { GET as snapshotGET } from "@/app/api/v1/dashboard/snapshot/route";
import { GET as distributionGET } from "@/app/api/v1/dashboard/distribution/route";
import { GET as evolutionGET } from "@/app/api/v1/dashboard/evolution/route";
import { GET as returnsGET } from "@/app/api/v1/dashboard/returns/route";
import { DistributionResponse, ReturnsResponse, SummaryResponse } from "@/lib/validations/dashboard";

beforeEach(() => {
  vi.clearAllMocks();
  queuedResults.length = 0;
  builders.length = 0;
});

const assetId = "30000000-0000-4000-8000-000000000001";
const brokerId = "40000000-0000-4000-8000-000000000001";

function pushTrades(rows: { [key: string]: unknown; quantity: number; price_usd: number; commission_usd: number; trade_date?: string }[] = []) {
  queuedResults.push({ data: { count: rows.length, rows: rows.map((row, index) => ({
    ...row, id: `50000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`,
    trade_date: row.trade_date ?? "2025-01-10", quantity: String(row.quantity),
    price_usd: String(row.price_usd), commission_usd: String(row.commission_usd),
    total_invested_usd: String(row.total_invested_usd),
    assets: row.assets ? { name: null, sector: null, country: null, exchange: null, currency: null, yahoo_symbol: null, ...row.assets } : null,
    brokers: row.brokers ?? null,
  })) }, error: null });
}

function pushPrices(rows: Record<string, unknown>[] = []) {
  queuedResults.push({ data: { count: rows.length, rows: rows.map((row) => ({ source: "YAHOO", ...row })) }, error: null });
}

function pushHistoricalPrices(rows: Record<string, unknown>[] = []) {
  queuedResults.push({ data: { count: rows.length, rows: rows.map((row, index) => ({
    id: `60000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`, ...row, price_usd: String(row.price_usd),
  })) }, error: null });
}

function pushNoBenchmarkAsset() {
  queuedResults.push({ data: null, error: null });
}

describe("lecturas de las rutas del panel", () => {
  it("carga el panel y los cierres con una lectura de operaciones y sin benchmark", async ({ onTestFinished }) => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2025-02-28T20:00:00Z"));
    onTestFinished(() => { vi.useRealTimers(); });
    const supabase = mockSupabase as unknown as SupabaseClient;
    pushTrades([{ asset_id: assetId, broker_id: brokerId, trade_type: "BUY", quantity: 1, price_usd: 10,
      commission_usd: 0, total_invested_usd: 10, deleted_at: null, assets: { ticker: "AAPL", currency: "USD" },
      brokers: { code: "ETORO", name: "eToro" } }]);
    pushPrices();
    pushHistoricalPrices([{ asset_id: assetId, price_usd: "12", observed_at: "2025-01-31T20:00:00Z" }]);
    const page = await loadDashboardPage("p1", supabase, {
      evolutionFrom: "2025-01-01", evolutionTo: "2025-01-31", includeMonthlySummary: true,
    });
    expect(page.monthlySummary.kind).toBe("summary");
    expect(page.summary).toMatchObject({ equityUsd: "10", isEstimated: true, shouldShowStaleBanner: true });
    expect(page.evolution.points).toEqual([{ date: "2025-01-31", valueUsd: 12 }]);
    expect(mockSupabase.rpc.mock.calls.map(([name]) => name)).toEqual([
      "read_dashboard_trades", "read_dashboard_latest_prices", "read_dashboard_price_history",
    ]);
    expect(mockSupabase.rpc).toHaveBeenCalledWith("read_dashboard_trades", { p_portfolio_id: "p1" });
    expect(mockSupabase.from).not.toHaveBeenCalledWith("assets");
  });

  it("interrumpe la carga del panel si se deniega la lectura de operaciones", async () => {
    mockSupabase.rpc.mockResolvedValueOnce({ data: null, error: { message: "denegado" } });
    await expect(loadDashboardPage("p1", mockSupabase as unknown as SupabaseClient)).rejects.toThrow("denegado");
    expect(mockSupabase.rpc).toHaveBeenCalledTimes(1);
    expect(mockSupabase.from).not.toHaveBeenCalled();
  });

  const routes = [
    { path: "summary", get: summaryGET },
    { path: "distribution?dim=broker", get: distributionGET },
    { path: "snapshot", get: snapshotGET, benchmark: true },
    { path: "aggregate?scope=advanced", get: aggregateGET, benchmark: true },
    { path: "returns?groupBy=stock", get: returnsGET },
    { path: "returns?groupBy=broker", get: returnsGET },
    { path: "returns?groupBy=year", get: returnsGET, history: true },
    { path: "evolution", get: evolutionGET, history: true },
  ];

  it.each(routes)("conserva $path y solo pide los precios necesarios", async ({ path, get, benchmark, history }) => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2025-02-28T20:00:00Z"));
    try {
      pushTrades([{ asset_id: assetId, broker_id: brokerId, trade_type: "BUY", quantity: 1, price_usd: 10,
        commission_usd: 0, total_invested_usd: 10, deleted_at: null,
        assets: { ticker: "AAPL", currency: "USD" }, brokers: { code: "ETORO", name: "eToro" } }]);
      pushPrices([{ asset_id: assetId, price_usd: "15", observed_at: "2025-02-28T19:00:00Z", delayed_until: null }]);
      if (history) pushHistoricalPrices([{ asset_id: assetId, price_usd: "12", observed_at: "2025-01-31T20:00:00Z" }]);
      if (benchmark) pushNoBenchmarkAsset();
      const response = await get(new NextRequest(`http://localhost/api/v1/dashboard/${path}`));
      expect(response.status).toBe(200);
      expect(await response.json()).toMatchSnapshot();
      if (path === "summary") {
        expect(response.headers.get("Deprecation")).toBe("true");
        expect(response.headers.get("Link")).toBe('</api/v1/dashboard/aggregate>; rel="alternate"');
      }
      if (path.startsWith("aggregate")) expect(response.headers.get("Cache-Control")).toBe("private, no-store");
      expect(mockSupabase.rpc.mock.calls.map(([name]) => name)).toEqual([
        "read_dashboard_trades", "read_dashboard_latest_prices", ...(history ? ["read_dashboard_price_history"] : []),
      ]);
      expect(mockSupabase.from.mock.calls.some(([table]) => table === "assets")).toBe(!!benchmark);
    } finally {
      vi.useRealTimers();
    }
  });

  it.each(routes)("rechaza $path sin sesión antes de consultar datos", async ({ path, get }) => {
    mockSupabase.auth.getUser.mockResolvedValueOnce({ data: { user: null }, error: null });
    const response = await get(new NextRequest(`http://localhost/api/v1/dashboard/${path}`));
    expect(response.status).toBe(401);
    expect(mockSupabase.rpc).not.toHaveBeenCalled();
    expect(mockSupabase.from).not.toHaveBeenCalled();
  });
});

it("conserva las claves del agregado público y no activa el resumen por URL", async () => {
  pushTrades([{
    asset_id: assetId, broker_id: brokerId, trade_type: "BUY", quantity: 1, price_usd: 10, commission_usd: 0,
    total_invested_usd: 10, deleted_at: null, assets: { ticker: "AAPL", name: "Apple", currency: "USD" },
  }]);
  pushPrices();
  pushHistoricalPrices();
  pushNoBenchmarkAsset();
  const response = await aggregateGET(new NextRequest("http://localhost/api/v1/dashboard/aggregate?includeMonthlySummary=true&monthlySummary=true"));
  expect(response.status).toBe(200);
  expect(Object.keys(await response.json()).sort()).toEqual(["comparison", "distribution", "evolution", "returns", "snapshot", "summary"]);
  expect(mockSupabase.rpc.mock.calls.map(([name]) => name)).toEqual([
    "read_dashboard_trades", "read_dashboard_latest_prices", "read_dashboard_price_history",
  ]);
  expect(mockSupabase.from.mock.calls.map(([table]) => table)).not.toContain("trades");
});

describe("GET /api/v1/dashboard/summary", () => {
  it("returns 422 on invalid query params", async () => {
    const request = new NextRequest("http://localhost/api/v1/dashboard/summary?portfolio_id=not-a-uuid");
    const response = await summaryGET(request);
    expect(response.status).toBe(422);
  });

  it("returns 200 with summary shape for a portfolio with one BUY", async () => {
    pushTrades([
      {
        asset_id: assetId,
        broker_id: brokerId,
        trade_type: "BUY",
        quantity: 10,
        price_usd: 100,
        commission_usd: 0,
        total_invested_usd: 1000,
        deleted_at: null,
        assets: { ticker: "AAPL", name: "Apple", sector: null, country: null },
        brokers: { code: "ETORO", name: "eToro" },
      },
    ]);
    pushPrices([]);
    const request = new NextRequest("http://localhost/api/v1/dashboard/summary");
    const response = await summaryGET(request);
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body).toMatchObject({
      equityUsd: "1000",
      investedUsd: "1000",
      realizedPnlUsd: "0",
      unrealizedPnlUsd: "0",
      totalPnlUsd: "0",
      returnPct: 0,
      holdingsCount: 1,
      isEstimated: true,
      isAnyStale: false,
      staleTickers: [],
      shouldShowStaleBanner: true,
      sync: { lastAttemptAt: null, lastFailureReason: "NONE", failedAssetCount: 0 },
    });
  });

  it("returns isAnyStale true when a quote is older than 2h", async () => {
    const network = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("La lectura no debe consultar proveedores"));
    const now = Date.now();
    const oldDate = new Date(now - 5 * 60 * 60 * 1000).toISOString();
    pushTrades([
      {
        asset_id: assetId,
        broker_id: brokerId,
        trade_type: "BUY",
        quantity: 10,
        price_usd: 100,
        commission_usd: 0,
        total_invested_usd: 1000,
        deleted_at: null,
        assets: { ticker: "AAPL", name: "Apple", sector: null, country: null },
        brokers: { code: "ETORO", name: "eToro" },
      },
    ]);
    pushPrices([
      {
        asset_id: assetId,
        price_usd: "150",
        observed_at: oldDate,
        delayed_until: null,
      },
    ]);
    const request = new NextRequest("http://localhost/api/v1/dashboard/summary");
    const response = await summaryGET(request).finally(() => {
      const externalCalls = network.mock.calls.length;
      network.mockRestore();
      expect(externalCalls).toBe(0);
    });
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.isAnyStale).toBe(true);
    expect(body.staleTickers).toEqual(["AAPL"]);
    expect(body.isEstimated).toBe(false);
  });
});

it("el snapshot devuelve el diagnóstico agregado sin incorporar errores crudos", async () => {
  pushTrades();
  pushNoBenchmarkAsset();
  const response = await snapshotGET(new NextRequest("http://localhost/api/v1/dashboard/snapshot"));
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({
    shouldShowStaleBanner: false,
    sync: { lastAttemptAt: null, lastFailureReason: "NONE", failedAssetCount: 0 },
  });
});

describe("GET /api/v1/dashboard/distribution", () => {
  it("combina alias de país y sector, mantiene faltantes separados y toma la peor frescura", async () => {
    const ids = [assetId, "30000000-0000-4000-8000-000000000002", "30000000-0000-4000-8000-000000000003", "30000000-0000-4000-8000-000000000004"];
    const queue = (missing = false) => {
      pushTrades(ids.slice(0, missing ? 4 : 2).map((asset_id, i) => ({ asset_id, broker_id: brokerId,
        trade_type: "BUY", quantity: 1, price_usd: i === 1 ? 25 : 5, total_invested_usd: i === 1 ? 25 : 5, commission_usd: 0, deleted_at: null,
        assets: { ticker: `A${i}`, country: ["US", "United States", "Bermuda", null][i],
          sector: ["Technology", "Information Technology", "Aeroespacial", null][i] },
      })));
      pushPrices([{ asset_id: assetId, price_usd: "75", observed_at: "2025-01-16T18:00:00Z", source: "YAHOO", delayed_until: null }]);
    };
    const endpoint = "http://localhost/api/v1/dashboard/distribution?dim=";
    queue();
    const country = await distributionGET(new NextRequest(endpoint + "country"));
    expect(await country.json()).toMatchObject({ totalUsd: "100", slices: [{ label: "Estados Unidos", valueUsd: "100", holdingsCount: 2, percent: 100, staleness: "estimated" }] });
    queue(true);
    const sector = await distributionGET(new NextRequest(endpoint + "sector"));
    expect(await sector.json()).toMatchObject({ totalUsd: "110", unclassified: true, slices: [
      { label: "Tecnología", valueUsd: "100", holdingsCount: 2, staleness: "estimated" },
      { label: "Sin clasificar", valueUsd: "5" }, { label: "Aeroespacial", valueUsd: "5" },
    ] });
  });
  it("returns 422 when dim is invalid", async () => {
    const request = new NextRequest("http://localhost/api/v1/dashboard/distribution?dim=currency");
    const response = await distributionGET(request);
    expect(response.status).toBe(422);
  });

  it("returns broker slices with percentages summing to 100", async () => {
    pushTrades([
      {
        asset_id: assetId,
        broker_id: brokerId,
        trade_type: "BUY",
        quantity: 10,
        price_usd: 100,
        commission_usd: 0,
        total_invested_usd: 1000,
        deleted_at: null,
        assets: { ticker: "AAPL", name: "Apple", sector: null, country: null },
        brokers: { code: "ETORO", name: "eToro" },
      },
    ]);
    pushPrices([]);
    const request = new NextRequest("http://localhost/api/v1/dashboard/distribution?dim=broker");
    const response = await distributionGET(request);
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.dim).toBe("broker");
    expect(body.slices.length).toBeGreaterThan(0);
    const totalPct = body.slices.reduce((acc: number, s: { percent: number }) => acc + s.percent, 0);
    expect(Math.abs(totalPct - 100)).toBeLessThanOrEqual(0.01);
  });

  it("conserva la fuente y fecha de la cotización desactualizada más antigua del corte", async () => {
    const other = "30000000-0000-4000-8000-000000000002";
    const buy = { broker_id: brokerId, trade_type: "BUY", quantity: 1, price_usd: 10, commission_usd: 0,
      total_invested_usd: 10, deleted_at: null, brokers: { name: "XTB", code: "XTB" } };
    pushTrades([{ ...buy, asset_id: assetId }, { ...buy, asset_id: other }]);
    pushPrices([
      { asset_id: assetId, price_usd: "19.25", observed_at: "2025-01-16T18:00:00Z", source: "YAHOO", delayed_until: null },
      { asset_id: other, price_usd: "17.5", observed_at: "2025-01-15T18:00:00Z", source: "STOOQ", delayed_until: null },
    ]);
    const response = await distributionGET(new NextRequest("http://localhost/api/v1/dashboard/distribution?dim=broker"));
    expect(response.status).toBe(200);
    expect(DistributionResponse.parse(await response.json())).toMatchObject({ totalUsd: "36.75", ledgerStatus: "complete",
      slices: [{ valueUsd: "36.75", staleness: "stale", source: "STOOQ", observedAt: "2025-01-15T18:00:00Z", percent: 100 }] });
  });
});

it("las rutas actuales declaran indisponible el legado y las históricas conservan la respuesta numérica", async () => {
  const common = { asset_id: assetId, broker_id: brokerId, deleted_at: null, commission_usd: 0,
    assets: { ticker: "AAPL", name: "Apple" }, brokers: { code: "ETORO", name: "eToro" } };
  const buy = { ...common, trade_type: "BUY", quantity: 1, price_usd: 100, total_invested_usd: 100, trade_date: "2025-01-10" };
  const legacy = { ...common, trade_type: "FEE", quantity: 1, price_usd: 0, commission_usd: 2, total_invested_usd: 2, trade_date: "2025-01-11" };
  const queue = () => { pushTrades([buy, legacy]); pushPrices(); };
  const fields = { ledgerStatus: "unavailable", ledgerIssues: [{ code: "INVALID_TRADE", tradeDate: "2025-01-11" }] };
  const request = (path: string) => new NextRequest(`http://localhost/api/v1/dashboard/${path}`);
  queue();
  const summary = await summaryGET(request("summary"));
  expect(summary.status).toBe(200);
  expect(SummaryResponse.parse(await summary.json())).toMatchObject({ ...fields, equityUsd: null, twr: null });
  queue();
  const distribution = await distributionGET(request("distribution"));
  expect(distribution.status).toBe(200);
  expect(DistributionResponse.parse(await distribution.json())).toMatchObject({ ...fields, totalUsd: null, slices: [] });
  queue();
  const current = await returnsGET(request("returns?groupBy=stock"));
  expect(current.status).toBe(200);
  expect(ReturnsResponse.parse(await current.json())).toMatchObject({ ...fields, rows: [{ key: assetId, actualUsd: null }] });
  queue();
  pushHistoricalPrices();
  const annual = await returnsGET(request("returns?groupBy=year"));
  expect(annual.status).toBe(200);
  const annualBody = await annual.json();
  expect(ReturnsResponse.parse(annualBody)).toEqual(annualBody);
  expect(annualBody).toMatchObject({ groupBy: "year", rows: [] });
});

describe("GET /api/v1/dashboard/evolution", () => {
  it("devuelve los mismos cortes que el agregado y conserva la moneda numérica", async () => {
    const queue = () => {
      pushTrades([{ asset_id: assetId, broker_id: brokerId, trade_type: "BUY", quantity: 10, price_usd: 100,
        commission_usd: 0, total_invested_usd: 1000, deleted_at: null }]);
      pushPrices();
      pushHistoricalPrices([{ id: "a1000000-0000-4000-8000-000000000001", asset_id: assetId,
        observed_at: "2025-02-28T15:00:00Z", price_usd: "150" }]);
    };
    const range = "?from=2025-01-15&to=2025-02-28";
    queue();
    const legacy = await evolutionGET(new NextRequest(`http://localhost/api/v1/dashboard/evolution${range}`));
    expect(legacy.status).toBe(200);
    const value = await legacy.json();
    expect(value.points).toEqual([{ date: "2025-01-31", valueUsd: 1000 }, { date: "2025-02-28", valueUsd: 1500 }]);
    queue(); pushNoBenchmarkAsset();
    const aggregate = await aggregateGET(new NextRequest(`http://localhost/api/v1/dashboard/aggregate${range}`));
    expect(aggregate.status).toBe(200);
    expect((await aggregate.json()).evolution).toEqual(value);
  });
  it("returns 422 when granularity is invalid", async () => {
    const request = new NextRequest("http://localhost/api/v1/dashboard/evolution?granularity=hourly");
    const response = await evolutionGET(request);
    expect(response.status).toBe(422);
  });

  it("returns empty points when there are no trades", async () => {
    pushTrades([]);
    pushPrices([]);

    const request = new NextRequest("http://localhost/api/v1/dashboard/evolution");
    const response = await evolutionGET(request);
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.points).toEqual([]);
    expect(body.granularity).toBe("monthly");
  });
});

describe("GET /api/v1/dashboard/returns", () => {
  it("returns 422 when groupBy is invalid", async () => {
    const request = new NextRequest("http://localhost/api/v1/dashboard/returns?groupBy=quarter");
    const response = await returnsGET(request);
    expect(response.status).toBe(422);
  });

  it("returns rows sorted by totalPnlUsd descending", async () => {
    pushTrades([
      {
        asset_id: assetId,
        broker_id: brokerId,
        trade_type: "BUY",
        quantity: 10,
        price_usd: 100,
        commission_usd: 0,
        total_invested_usd: 1000,
        deleted_at: null,
        assets: { ticker: "AAPL", name: "Apple", sector: null, country: null },
        brokers: { code: "ETORO", name: "eToro" },
      },
    ]);
    pushPrices([]);
    const request = new NextRequest("http://localhost/api/v1/dashboard/returns?groupBy=stock");
    const response = await returnsGET(request);
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.groupBy).toBe("stock");
    for (let i = 1; i < body.rows.length; i += 1) {
      expect(body.rows[i - 1].totalPnlUsd).toBeGreaterThanOrEqual(body.rows[i].totalPnlUsd);
    }
  });
});

it.each([
  ["evolution", evolutionGET],
  ["aggregate", aggregateGET],
] as const)("rechaza %s si otra pestaña cambió el portafolio antes de la lectura", async (path, get) => {
  const request = new NextRequest("http://localhost/api/v1/dashboard/" + path + "?portfolio_id=20000000-0000-4000-8000-000000000002");
  expect((await get(request)).status).toBe(400);
  expect(mockSupabase.rpc).not.toHaveBeenCalled();
});
