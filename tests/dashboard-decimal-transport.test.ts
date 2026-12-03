// @vitest-environment node
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { expect, it, vi } from "vitest";
import { loadDashboardData } from "@/lib/dashboard/loader";
import { buildDashboardValuation } from "@/lib/dashboard/current";
import { projectSummary } from "@/lib/calculations/current-valuation";
import { projectEvolution } from "@/lib/dashboard/history";

const clients = vi.hoisted(() => ({ service: undefined as SupabaseClient | undefined }));
vi.mock("@/lib/supabase/server", () => ({ createServiceSupabaseClient: () => clients.service }));
vi.mock("next/cache", () => ({ cacheTag: vi.fn(), cacheLife: vi.fn() }));

it("lectura_actual_preserva_lexema_decimal", async () => {
  const amount = "123456789012.12345678";
  const asset = "30000000-0000-4000-8000-000000000001";
  const portfolio = "20000000-0000-4000-8000-000000000001";
  const origin = "http://127.0.0.1:1";
  const seen: string[] = [];
  const client = (caller: string) => createClient(origin, `synthetic-${caller}`, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: async (input, init) => {
      const url = new URL(String(input));
      seen.push(`${caller}:${url.pathname}`);
      if (url.pathname === "/rest/v1/rpc/read_dashboard_trades") {
        expect(JSON.parse(String(init?.body))).toEqual({ p_portfolio_id: portfolio });
        return Response.json({ count: 1, rows: [{ ...trade, id: "50000000-0000-4000-8000-000000000001",
          quantity: amount, price_usd: amount, commission_usd: amount, assets: { ...trade.assets, ticker: "ALFA", exchange: "NYSE" } }] });
      }
      if (url.pathname === "/rest/v1/rpc/read_dashboard_latest_prices") {
        return Response.json({ count: 1, rows: [{ asset_id: asset, price_usd: amount, observed_at: "2026-11-19T15:00:00Z", delayed_until: null, source: "STOOQ" }] });
      }
      return Response.json({ count: 0, rows: [] });
    } },
  });
  clients.service = client("service");
  const result = await loadDashboardData(portfolio, client("user"));
  expect(seen).toEqual(["user:/rest/v1/rpc/read_dashboard_trades", "service:/rest/v1/rpc/read_dashboard_latest_prices", "service:/rest/v1/rpc/read_dashboard_price_history"]);
  expect(result.ledgerTrades).toMatchObject([{ id: "50000000-0000-4000-8000-000000000001", quantity: amount, price_usd: amount, commission_usd: amount }]);
  expect(result.ledgerPrices).toMatchObject([{ price_usd: amount, source: "STOOQ", observed_at: "2026-11-19T15:00:00Z" }]);
  expect(result.assets).toMatchObject([{ exchange: "NYSE" }]);
  expect(result.latestMarketPrices[0].price_usd).toBe(Number(amount));
  expect(result.trades[0].quantity).toBe(Number(amount));
});

const assetId = "30000000-0000-4000-8000-000000000001";
const portfolioId = "20000000-0000-4000-8000-000000000001";
const trade = {
  asset_id: assetId, broker_id: "40000000-0000-4000-8000-000000000001", trade_type: "BUY",
  trade_date: "2025-01-01", quantity: "1", price_usd: "100", commission_usd: "0",
  total_invested_usd: "100", deleted_at: null,
  assets: { ticker: "AAPL", name: "Apple", country: null, sector: null, exchange: "NASDAQ", currency: "USD", yahoo_symbol: "AAPL" },
  brokers: { code: "ETORO", name: "eToro" },
};

function cappedClient(rows: unknown[], count = rows.length) {
  const history = Array.from({ length: 1001 }, (_, index) => ({
    id: `60000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
    asset_id: assetId, price_usd: index === 1000 ? "125" : "100", observed_at: new Date(Date.UTC(2025, 0, 1, 4, index)).toISOString(),
  }));
  return createClient("http://127.0.0.1:1", "synthetic", {
    auth: { persistSession: false },
    global: { fetch: async (input) => {
      const path = new URL(String(input)).pathname;
      switch (path) {
        case "/rest/v1/trades": return Response.json(rows.slice(0, 1000));
        case "/rest/v1/market_prices": return Response.json(history.slice(0, 1000));
        case "/rest/v1/rpc/read_dashboard_trades": return Response.json({ count, rows });
        case "/rest/v1/rpc/read_dashboard_price_history": return Response.json({ count: history.length, rows: history });
        case "/rest/v1/rpc/read_dashboard_latest_prices": return Response.json({ count: 1, rows: [
          { asset_id: assetId, price_usd: "100", observed_at: new Date().toISOString(), delayed_until: null, source: "YAHOO" },
        ] });
        default: throw new Error(`Ruta de prueba inesperada: ${path}`);
      }
    } },
  });
}

it("valora 1.001 compras y usa el cierre posterior al límite de 1.000 de la API tabular", async () => {
  const rows = Array.from({ length: 1001 }, (_, index) => ({ ...trade, id: `50000000-0000-4000-8000-${String(index).padStart(12, "0")}` }));
  const client = cappedClient(rows);
  clients.service = client;
  const data = await loadDashboardData(portfolioId, client);
  expect(projectSummary(buildDashboardValuation(data)).equityUsd).toBe("100100");
  expect(data.historicalPrices).toHaveLength(1001);
  const series = projectEvolution(data, { from: "2025-01-01", to: "2025-01-01", granularity: "daily" });
  expect(series.points).toEqual([{ date: "2025-01-01", valueUsd: 125125 }]);
});

it("distingue un libro vacío de una lectura cuyo conteo no coincide", async () => {
  clients.service = undefined;
  await expect(loadDashboardData(portfolioId, cappedClient([], 1))).rejects.toThrow();
  const empty = await loadDashboardData(portfolioId, cappedClient([]));
  expect(empty.historicalPrices).toEqual([]);
  expect(empty.ledgerPrices).toEqual([]);
  expect(projectSummary(buildDashboardValuation(empty))).toMatchObject({ hasActiveTrades: false, ledgerStatus: "complete" });
});

it("propaga fallos de cotización sin tratarlos como ausencia de precios", async () => {
  const client = cappedClient([{ ...trade, id: "50000000-0000-4000-8000-000000000001" }]);
  clients.service = createClient("http://127.0.0.1:1", "synthetic", { global: {
    fetch: async () => Response.json({ message: "Error de lectura" }, { status: 500 }),
  } });
  await expect(loadDashboardData(portfolioId, client)).rejects.toThrow("Error de lectura");
});
