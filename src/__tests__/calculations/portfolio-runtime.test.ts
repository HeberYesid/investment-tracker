import { describe, expect, it } from "vitest";
import { buildPortfolioValueSeries, UTC_DAY_MS } from "@/lib/calculations/evolution";
import { buildPositionLedger, createPositionLedgerCursor, type LedgerTrade } from "@/lib/calculations/position-ledger";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const date = (day: number) => new Date(Date.UTC(2024, 0, day)).toISOString().slice(0, 10);

function buy(day: number, overrides: Partial<LedgerTrade> = {}): LedgerTrade {
  return {
    id: id(day), asset_id: id(100), broker_id: id(101), trade_date: date(day), trade_type: "BUY",
    quantity: "1", price_usd: "10", commission_usd: "0", deleted_at: null, ...overrides,
  };
}

if (process.env.PORTFOLIO_RUNTIME_BENCH === "1") {
  it("mide series sintéticas sin umbrales de tiempo", () => {
    const measurements = [];
    for (const count of [90, 180, 360]) {
      const rows = Array.from({ length: count }, (_, i) => buy(i + 1));
      for (const granularity of ["monthly", "daily"] as const) {
        const options = { granularity, today: new Date(`${date(count)}T20:00:00Z`) };
        const reference = buildPortfolioValueSeries(rows, options);
        expect(reference.points.at(-1)?.valueUsd).toBe(10 * count);
        const times = Array.from({ length: 20 }, () => {
          const start = performance.now();
          const result = buildPortfolioValueSeries(rows, options);
          const elapsed = performance.now() - start;
          expect(result).toEqual(reference);
          return elapsed;
        }).sort((a, b) => a - b);
        measurements.push({ count, granularity, medianMs: (times[9] + times[10]) / 2, p95Ms: times[18] });
      }
    }
    console.table(measurements);
  }, 300_000);
}

describe("trabajo por serie (R5)", () => {
  for (const granularity of ["daily", "monthly"] as const) {
    it.each([90, 180, 360])(`${granularity} aplica cada una de %i compras una sola vez`, (count) => {
      let applied = 0;
      const rows = Array.from({ length: count }, (_, i) => ({
        ...buy(i + 1),
        get quantity() {
          applied++;
          return "1";
        },
      }));
      const result = buildPortfolioValueSeries(rows, { granularity, today: new Date(`${date(count)}T20:00:00Z`) });
      expect(result.cuts).toHaveLength(granularity === "daily" ? count : count / 30);
      expect(result.points).toEqual(result.cuts.map(({ date: cutoff }) => ({
        date: cutoff, valueUsd: 10 * (1 + (Date.parse(cutoff) - Date.parse(date(1))) / UTC_DAY_MS),
      })));
      expect(applied).toBe(count);
    });
  }
});

describe("equivalencia financiera (R6)", () => {
  const rows = [
    buy(1, { quantity: "3", commission_usd: "0.25" }),
    buy(2, { trade_type: "TRANSFER_IN", quantity: "2", price_usd: "14" }),
    buy(3, { trade_type: "DIVIDEND", price_usd: "0.43" }),
    buy(4, { trade_type: "FEE", quantity: "0", commission_usd: "0.2" }),
    buy(5, { trade_type: "SELL", quantity: "0.75", price_usd: "16", commission_usd: "0.1" }),
    buy(6, { trade_date: date(5), trade_type: "TRANSFER_OUT", quantity: "1.25" }),
    buy(7, { broker_id: id(102), quantity: "0.5", price_usd: "20" }),
    buy(8, { id: id(1), asset_id: id(103) }),
    buy(9, { deleted_at: date(9) }),
  ].reverse();

  it("conserva todos los cortes anteriores al duplicado entre posiciones", () => {
    const result = buildPortfolioValueSeries(rows, {
      granularity: "daily", from: date(3), today: new Date("2024-01-09T20:00:00Z"),
      historicalPricesByAsset: new Map([[id(100), [{ observedAt: "2024-01-06T18:00:00Z", priceUsd: 18 }]]]),
    });
    expect(result).toEqual({
      granularity: "daily", from: date(3), to: date(9), isEstimated: true,
      points: [50, 50, 48, 54, 63].map((valueUsd, i) => ({ date: date(i + 3), valueUsd })),
      cuts: ["estimated", "estimated", "estimated", "market", "market", "unavailable", "unavailable"]
        .map((quality, i) => ({ date: date(i + 3), quality, partial: false })),
    });
  });

  it("conserva costes, dividendos y resultado de venta parcial y transferencia simultáneas", () => {
    const ledger = buildPositionLedger(rows.filter((row) => row.trade_date <= date(7)), [], []);
    expect(ledger.positions.map((position) => position.balance)).toEqual([
      { quantity: 300000000n, cost: 35070000000000000000000000n, realized: 3562500000000000000000000n },
      { quantity: 50000000n, cost: 10000000000000000000000000n, realized: 0n },
    ]);
    expect(buildPositionLedger(rows, [], []).positions.map((position) => position.issue)).toEqual([
      { code: "INVALID_TRADE", tradeDate: date(1) }, undefined, { code: "INVALID_TRADE", tradeDate: date(8) },
    ]);
  });

  it("rechaza un corte anterior para no devolver datos futuros", () => {
    const cursor = createPositionLedgerCursor(rows);
    cursor.advanceThrough(date(7));
    expect(() => cursor.advanceThrough(date(3))).toThrow(RangeError);
  });

  it("conserva cada libro ya emitido aunque cambie la incidencia de una posición", () => {
    const cursor = createPositionLedgerCursor(rows);
    const cuts = Array.from({ length: 9 }, (_, i) => cursor.advanceThrough(date(i + 1)));
    cuts.forEach((cut, i) => {
      const prefix = rows.filter((row) => row.trade_date <= date(i + 1));
      expect(cut).toEqual(buildPositionLedger(prefix, [], []));
    });
    expect(cuts[6].positions[0].balance?.quantity).toBe(300000000n);
    expect(cuts[7].positions[0].issue).toEqual({ code: "INVALID_TRADE", tradeDate: date(1) });
  });

  it.each([
    [buy(2, { trade_type: "SELL", quantity: "2" }), "INSUFFICIENT_QUANTITY"],
    [buy(2, { trade_type: "SELL", trade_date: date(1) }), "AMBIGUOUS_DAY_ORDER"],
    [buy(2, { quantity: "0.000000001" }), "INVALID_TRADE"],
    [buy(2, { trade_date: "2024-02-31" }), "INVALID_TRADE"],
  ] as const)("mantiene la incidencia %o y no valora cortes afectados", (row, code) => {
    const trades = [row, buy(1)];
    const tradeDate = row.trade_date === "2024-02-31" ? null : row.trade_date;
    expect(buildPositionLedger(trades, [], []).positions[0].issue).toEqual({ code, tradeDate });
    const result = buildPortfolioValueSeries(trades, { granularity: "daily", today: new Date(date(3)) });
    expect(result.cuts.map(({ quality }) => quality)).toEqual([
      tradeDate === date(2) ? "estimated" : "unavailable", "unavailable", "unavailable",
    ]);
  });
});
