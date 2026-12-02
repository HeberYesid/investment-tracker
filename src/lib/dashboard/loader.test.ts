import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";

interface CallRecord {
  method: string;
  args: unknown[];
}

interface ChainSpy {
  calls: CallRecord[];
  result: Promise<unknown>;
}

function spyChain(): ChainSpy {
  return {
    calls: [],
    result: Promise.resolve({ data: [], error: null }),
  };
}

function respondWith<T>(spy: ChainSpy, value: T): ChainSpy {
  spy.result = Promise.resolve(value);
  return spy;
}

function buildChainable(spy: ChainSpy): Record<string, unknown> {
  const chain: Record<string, unknown> = {};
  const methods = ["select", "eq", "is", "in", "gte", "lte", "order", "limit", "or", "gt"];
  for (const m of methods) {
    chain[m] = vi.fn((...args: unknown[]) => {
      spy.calls.push({ method: m, args });
      return chain;
    });
  }
  Object.defineProperty(chain, "then", { value: (resolve: (value: unknown) => unknown) => spy.result.then(resolve) });
  return chain;
}

function findCall(spy: ChainSpy, method: string): CallRecord | undefined {
  return spy.calls.find((c) => c.method === method);
}

const rpcMock = vi.fn();
const fromMock = vi.fn();
const serviceSupabase = {
  rpc: (...args: unknown[]) => ({ select: () => rpcMock(...args) }),
  from: fromMock,
};

vi.mock("@/lib/supabase/server", () => ({
  createServiceSupabaseClient: () => serviceSupabase,
}));

vi.mock("next/cache", () => ({
  cacheTag: vi.fn(),
  cacheLife: vi.fn(),
}));

import { loadDashboardData } from "./loader";

const PORTFOLIO_ID = "p1";

describe("loadDashboardData - historical prices", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-06-15T12:00:00.000Z"));
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("pagina cotizaciones elegibles usando fecha e ID como cursor", async () => {
    const tradesSpy = respondWith(spyChain(), {
      data: [
        {
          asset_id: "a1",
          broker_id: "b1",
          trade_type: "BUY",
          trade_date: "2025-02-10",
          quantity: 10,
          price_usd: 100,
          commission_usd: 0,
          total_invested_usd: 1000,
          deleted_at: null,
          assets: { ticker: "AAPL", name: "Apple", sector: null, country: null, currency: "USD" },
          brokers: { code: "ETORO", name: "eToro" },
        },
      ],
      error: null,
      count: 1,
    });
    const tradesChain = buildChainable(tradesSpy);

    const historySpy = respondWith(spyChain(), {
      data: [
        { id: "ef000000-0000-4000-8000-000000000001", asset_id: "a1", price_usd: 110, observed_at: "2025-02-28T20:00:00.000Z" },
      ],
      error: null,
    });
    const secondPage = respondWith(spyChain(), { data: [
      { id: "ef000000-0000-4000-8000-000000000002", asset_id: "a1", price_usd: 115, observed_at: "2025-03-31T20:00:00.000Z" },
    ] });
    const pages = [historySpy, secondPage, spyChain()];

    fromMock.mockImplementation((table: string) => {
      if (table === "trades") return tradesChain;
      if (table === "eligible_market_prices") return buildChainable(pages.shift()!);
      throw new Error(`unexpected table: ${table}`);
    });

    rpcMock.mockImplementation(() =>
      Promise.resolve({ data: [], error: null }),
    );

    const userSupabase = { from: fromMock } as unknown as SupabaseClient;
    const data = await loadDashboardData(PORTFOLIO_ID, userSupabase);

    expect(findCall(tradesSpy, "select")?.args[0]).toContain("assets(ticker, name, sector, country, exchange, currency)");
    expect(data.assets).toMatchObject([{ id: "a1", currency: "USD" }]);
    expect(historySpy.calls.filter(({ method }) => method === "in")[1].args).toEqual(["source", ["PRICE_HISTORY_VERIFIED", "PRICE_HISTORY"]]);
    expect(findCall(historySpy, "in")?.args).toEqual(["asset_id", ["a1"]]);
    expect(findCall(historySpy, "gte")?.args).toEqual([
      "observed_at",
      "2025-02-03T00:00:00.000Z",
    ]);
    expect(findCall(historySpy, "lte")?.args).toEqual([
      "observed_at",
      "2026-06-15T23:59:59.999999Z",
    ]);
    expect(findCall(historySpy, "order")?.args).toEqual([
      "observed_at",
    ]);
    expect(findCall(secondPage, "or")?.args[0]).toContain("id.gt.ef000000-0000-4000-8000-000000000001");
    expect(data.historicalPrices).toEqual([
      { asset_id: "a1", price_usd: 110, observed_at: "2025-02-28T20:00:00.000Z" },
      { asset_id: "a1", price_usd: 115, observed_at: "2025-03-31T20:00:00.000Z" },
    ]);
  });

  it("skips the historical prices query when there are no trades", async () => {
    const tradesSpy = respondWith(spyChain(), { data: [], error: null, count: 0 });
    const tradesChain = buildChainable(tradesSpy);

    const historySpy = spyChain();
    const historyChain = buildChainable(historySpy);

    fromMock.mockImplementation((table: string) => {
      if (table === "trades") return tradesChain;
      if (table === "eligible_market_prices") return historyChain;
      throw new Error(`unexpected table: ${table}`);
    });

    rpcMock.mockImplementation(() =>
      Promise.resolve({ data: [], error: null }),
    );

    const userSupabase = { from: fromMock } as unknown as SupabaseClient;
    const data = await loadDashboardData(PORTFOLIO_ID, userSupabase);
    expect(historySpy.calls).toHaveLength(0);
    expect(data.historicalPrices).toEqual([]);
  });
});
