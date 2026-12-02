import { describe, expect, it, vi } from "vitest";
import { backfillAssetHistory, listActiveAssetSymbols } from "../../../supabase/functions/_shared/asset-prices-history";

describe("sincronización de histórico", () => {
  it("consulta solo vínculos vigentes y deduplica activos entre páginas", async () => {
    const range = vi.fn().mockResolvedValueOnce({ data: [
      { asset_id: "a1", assets: { yahoo_symbol: "AAPL" } },
      { asset_id: "a2", assets: { yahoo_symbol: null } },
    ] }).mockResolvedValueOnce({ data: [
      { asset_id: "a1", assets: { yahoo_symbol: "AAPL" } },
      { asset_id: "a3", assets: { yahoo_symbol: "^GSPC" } },
      { asset_id: "a4", assets: { yahoo_symbol: "NVDA" } },
    ] }).mockResolvedValueOnce({ data: [] });
    const chain = { range, select: vi.fn().mockReturnThis(), is: vi.fn().mockReturnThis(),
      in: vi.fn().mockReturnThis(), order: vi.fn().mockReturnThis() };
    const client = { from: () => chain } as unknown as Parameters<typeof listActiveAssetSymbols>[0];
    await expect(listActiveAssetSymbols(client)).resolves.toEqual([
      { asset_id: "a1", symbol: "AAPL" }, { asset_id: "a4", symbol: "NVDA" },
    ]);
  });

  it("conserva el resultado de inserción aunque algunos cierres no tengan conversión", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: { inserted: 1, rejected: 1 }, error: null });
    const client = { rpc } as unknown as Parameters<typeof backfillAssetHistory>[0];
    const points = [
      { observedAt: "2025-01-31T15:00:00Z", price: 40_000, currency: "COP" as const },
      { observedAt: "2025-02-01T15:00:00Z", price: 40_000, currency: "COP" as const },
    ];
    await expect(backfillAssetHistory(client, { asset_id: "a1", symbol: "TEST.CL" }, {
      fetchYahooHistory: async () => ({ ok: true, value: points }),
    })).resolves.toMatchObject({ inserted: 1, skipped: 1, message: expect.stringContaining("1 cierre") });
    expect(rpc).toHaveBeenCalledWith("insert_verified_price_history", {
      p_asset_id: "a1", p_symbol: "TEST.CL", p_points: points,
    });
  });

  it("aísla un fallo de red al consultar un símbolo", async () => {
    const rpc = vi.fn();
    const client = { rpc } as unknown as Parameters<typeof backfillAssetHistory>[0];
    await expect(backfillAssetHistory(client, { asset_id: "a1", symbol: "FAIL" }, {
      fetchYahooHistory: async () => { throw new Error("network"); },
    })).resolves.toMatchObject({ inserted: 0, message: expect.stringContaining("FAIL") });
    expect(rpc).not.toHaveBeenCalled();
  });
});
