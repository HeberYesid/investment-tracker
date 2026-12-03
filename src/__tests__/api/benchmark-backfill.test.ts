import { NextRequest } from "next/server";
import { beforeEach, expect, it, vi } from "vitest";

import { POST } from "@/app/api/v1/admin/sync/benchmark-backfill/route";

const { fetchHistory, rpc } = vi.hoisted(() => ({ fetchHistory: vi.fn(), rpc: vi.fn() }));
vi.mock("@/lib/api/auth", () => ({ requireApiUser: async () => ({ response: null }) }));
vi.mock("@/lib/supabase/auth", () => ({ getCurrentPortfolio: async () => ({ role: "OWNER" }) }));
vi.mock("@/lib/market-data/registry", () => ({ getPriceProvider: () => ({ fetchHistory }) }));
vi.mock("next/cache", () => ({ revalidateTag: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({
  createServiceSupabaseClient: () => {
    const assets = {
      select: () => assets, or: () => assets, limit: () => assets,
      maybeSingle: async () => ({ data: { id: "benchmark", yahoo_symbol: "^GSPC" }, error: null }),
    };
    return { from: () => assets, rpc };
  },
}));

beforeEach(() => vi.resetAllMocks());

it.each(["COP", "EUR", null])("rechaza el histórico administrativo con moneda %s sin escribir precios", async (currency) => {
  fetchHistory.mockResolvedValue({ symbol: "^GSPC", currency, points: [{ date: "2025-01-02T21:00:00Z", value: 5_868 }] });
  const response = await POST(new NextRequest("http://localhost/api/v1/admin/sync/benchmark-backfill", { method: "POST" }));
  expect(response.status).toBe(500);
  expect(rpc).not.toHaveBeenCalled();
});

it.each([undefined, "SPY"])("rechaza un histórico administrativo USD si el símbolo no se confirma (%s)", async (symbol) => {
  fetchHistory.mockResolvedValue({ symbol, currency: "USD", points: [{ date: "2025-01-02T21:00:00Z", value: 5_868 }] });
  rpc.mockResolvedValue({ data: { inserted: 1, skipped: 0 }, error: null });
  const response = await POST(new NextRequest("http://localhost/api/v1/admin/sync/benchmark-backfill", { method: "POST" }));
  expect(response.status).toBe(500);
  expect(rpc).not.toHaveBeenCalled();
});

it("guarda una cotización del benchmark con USD explícito", async () => {
  fetchHistory.mockResolvedValue({ symbol: "^GSPC", currency: "USD", points: [{ date: "2025-01-02T21:00:00Z", value: 5_868 }] });
  rpc.mockResolvedValue({ data: { inserted: 1, skipped: 0 }, error: null });
  const response = await POST(new NextRequest("http://localhost/api/v1/admin/sync/benchmark-backfill", { method: "POST" }));
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ inserted: 1, skipped: 0 });
  expect(rpc).toHaveBeenCalledExactlyOnceWith("save_verified_price_history", {
    p_asset_id: "benchmark", p_source: "BENCHMARK_HISTORY", p_currency: "USD", p_symbol: "^GSPC",
    p_points: [{ observedAt: "2025-01-02T21:00:00Z", price: 5_868 }],
  });
});
