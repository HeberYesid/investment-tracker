import { describe, expect, it } from "vitest";
import { buildPortfolioValueSeries } from "@/lib/calculations/evolution";
import type { LedgerTrade } from "@/lib/calculations/position-ledger";

const asset = "00000000-0000-4000-8000-000000000001";
const broker = "00000000-0000-4000-8000-000000000002";
function trade(date: string, override: Partial<LedgerTrade> = {}): LedgerTrade {
  return { id: `00000000-0000-4000-8000-${date.replaceAll("-", "").padStart(12, "0")}`,
    asset_id: asset, broker_id: broker, trade_date: date, trade_type: "BUY", quantity: "10",
    price_usd: "100", commission_usd: "0", deleted_at: null, ...override };
}

describe("valoración por corte", () => {
  it("revalora meses sin operaciones y añade el corte parcial", () => {
    const result = buildPortfolioValueSeries([trade("2025-01-05")], {
      today: new Date("2025-03-15"), historicalPricesByAsset: new Map([[asset, [
        { observedAt: "2025-01-31T15:00:00Z", priceUsd: 100 },
        { observedAt: "2025-02-28T15:00:00Z", priceUsd: 150 },
      ]]]),
    });
    expect(result.points).toEqual([{ date: "2025-01-31", valueUsd: 1000 },
      { date: "2025-02-28", valueUsd: 1500 }, { date: "2025-03-15", valueUsd: 1000 }]);
    expect(result.cuts.at(-1)).toEqual({ date: "2025-03-15", quality: "estimated", partial: true });
  });

  it("conserva el saldo anterior a from y respeta el corte histórico estricto", () => {
    const result = buildPortfolioValueSeries([trade("2025-01-05"), trade("2025-02-15"), trade("2025-03-08")],
      { from: "2025-02-01", to: "2025-03-10", today: new Date("2025-05-15") });
    expect(result.points).toEqual([{ date: "2025-02-28", valueUsd: 2000 }]);
    expect(buildPortfolioValueSeries([trade("2025-01-05")], {
      granularity: "daily", today: new Date("2025-01-07"), to: "2025-01-10",
    }).points.map(({ date }) => date)).toEqual(["2025-01-05", "2025-01-06", "2025-01-07"]);
  });

  it("ignora operaciones eliminadas, dividendos y precios futuros; distingue la liquidación del hueco", () => {
    const today = new Date("2025-03-15T12:00:00Z");
    const trades = [trade("2025-01-05"), trade("2025-02-01", { deleted_at: "2025-02-02" }),
      trade("2025-02-02", { trade_type: "DIVIDEND", price_usd: "3" }),
      trade("2025-03-03", { trade_type: "SELL" })];
    expect(buildPortfolioValueSeries(trades, { today }).points.map((point) => point.valueUsd)).toEqual([1000, 1000, 0]);
    expect(buildPortfolioValueSeries(trades.slice(0, 1), { today,
      latestPricesByAsset: new Map([[asset, { observedAt: "2025-03-15T13:00:00Z", priceUsd: 999 }]]),
    }).points.at(-1)?.valueUsd).toBe(1000);
    expect(buildPortfolioValueSeries([trade("2025-01-05", { deleted_at: "2025-01-06" })], { today }).points).toEqual([]);
  });

  it("no netea salidas entre brókeres y no convierte una referencia ausente en cero", () => {
    const today = new Date("2025-02-12");
    for (const trades of [[trade("2025-01-05"), trade("2025-01-06", {
      trade_type: "SELL", broker_id: "00000000-0000-4000-8000-000000000004",
    })], [trade("2025-01-05", { price_usd: "0" })]]) {
      const result = buildPortfolioValueSeries(trades, { today });
      expect(result.points).toEqual([]);
      expect(result.cuts.map(({ quality }) => quality)).toEqual(["unavailable", "unavailable"]);
    }
  });

  it("usa como máximo siete días civiles de histórico y no reemplaza el precio con una salida de títulos", () => {
    const today = new Date("2025-03-01");
    const trades = [trade("2025-01-05", { trade_type: "TRANSFER_IN", price_usd: "10" }),
      trade("2025-02-10", { trade_type: "TRANSFER_OUT", price_usd: "900", quantity: "1" })];
    const result = buildPortfolioValueSeries(trades, { today, to: "2025-02-28", historicalPricesByAsset: new Map([[asset, [
      { observedAt: "2025-01-24T00:00:00Z", priceUsd: 20 },
      { observedAt: "2025-02-20T23:59:59Z", priceUsd: 30 },
    ]]]) });
    expect(result.points.map(({ valueUsd }) => valueUsd)).toEqual([200, 90]);
    expect(result.cuts.map(({ quality }) => quality)).toEqual(["market", "estimated"]);
  });
});
