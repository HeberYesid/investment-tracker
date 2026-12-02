import { describe, expect, it } from "vitest";
import { calculatePeriodReturn, projectHistoricalPerformance } from "@/lib/calculations/historical-performance";
import type { LedgerTrade } from "@/lib/calculations/position-ledger";

function flow(trade_type: string, price_usd: string, commission_usd = "0", broker_id = "A"): LedgerTrade {
  return { id: trade_type, asset_id: "asset", broker_id, trade_date: "2025-01-16", trade_type,
    quantity: trade_type === "FEE" ? "0" : "1", price_usd, commission_usd, deleted_at: null };
}
const start = { date: "2025-01-01", valueUsd: 100 };
const end = { date: "2025-01-31", valueUsd: 200 };

describe("rentabilidad histórica", () => {
  it("descuenta compras, ventas y traspasos e incluye dividendos y comisiones", () => {
    expect(calculatePeriodReturn(start, end, [flow("BUY", "100")])).toBe(0);
    expect(calculatePeriodReturn(start, { ...end, valueUsd: 50 }, [
      flow("SELL", "50"), flow("DIVIDEND", "5"), flow("FEE", "0", "2"),
    ])).toBeCloseTo(3 / 75);
    expect(calculatePeriodReturn(start, startAtEnd(), [flow("TRANSFER_OUT", "50"), flow("TRANSFER_IN", "70", "0", "B")])).toBe(0);
    expect(calculatePeriodReturn(start, end, [flow("BUY", "100", "3")])).toBeCloseTo(-3 / 150);
    expect(calculatePeriodReturn(start, end, [flow("SELL", "300")])).toBeNull();
    expect(calculatePeriodReturn(start, end, [flow("TRANSFER_IN", "0")])).toBeNull();
  });

  it("rebasa en fechas comunes, admite un cierre festivo y no atraviesa un hueco", () => {
    const dates = ["2024-12-31", "2025-01-31", "2025-02-28", "2025-03-31", "2025-04-30"];
    const cuts = dates.map((date, index) => ({ date, quality: index === 3 ? "unavailable" as const : "market" as const, partial: false }));
    const series = { granularity: "monthly" as const, from: dates[0], to: dates[4], isEstimated: false, cuts,
      points: [{ date: dates[0], valueUsd: 100 }, { date: dates[1], valueUsd: 200 }, { date: dates[2], valueUsd: 200 }, { date: dates[4], valueUsd: 210 }] };
    const projection = projectHistoricalPerformance(series, [flow("BUY", "100")], [
      { date: "2025-01-31T20:00:00Z", value: 100 }, { date: "2025-02-28T20:00:00Z", value: 110 },
      { date: "2025-04-30T20:00:00Z", value: 120 },
    ], new Date("2025-05-01"));
    expect(projection.comparison.summary).toMatchObject({ from: dates[1], to: dates[2], portfolio: 0, benchmark: 10 });
    expect(projection.comparison.years[0]).toMatchObject({ year: 2025, portfolio: null, benchmark: null });
  });

  it("no compara una sola observación y exige los dos cierres de los años terminados", () => {
    const dates = ["2024-12-31", "2025-01-31", "2025-11-30", "2025-12-31", "2026-01-31", "2026-02-28"];
    const series = { granularity: "monthly" as const, from: dates[0], to: dates[5], isEstimated: false,
      cuts: dates.map((date) => ({ date, quality: "market" as const, partial: false })),
      points: dates.map((date) => ({ date, valueUsd: 100 })) };
    const now = new Date("2026-03-10");
    const complete = dates.map((date, index) => ({ date, value: 100 + index * 10 }));
    expect(projectHistoricalPerformance(series, [], [complete[0]], now).comparison.summary).toBeNull();
    expect(projectHistoricalPerformance(series, [], [complete[4]], now).comparison.points).toEqual([]);
    const full = projectHistoricalPerformance(series, [], complete, now);
    expect(full.comparison.summary).toMatchObject({ from: dates[0], to: dates[5], portfolio: 0, benchmark: 50 });
    expect(full.comparison.years[1]).toMatchObject({ year: 2025, from: dates[0], to: dates[3], portfolio: 0, benchmark: 30 });
    const short = projectHistoricalPerformance(series, [], complete.slice(0, 3), now);
    expect(short.comparison.summary?.to).toBe(dates[2]);
    expect(short.comparison.years[1]).toMatchObject({ year: 2025, to: null, portfolio: null, benchmark: null });
  });

  it("solo extiende el último cierre si el mercado no abrió antes del corte", () => {
    const dates = ["2025-12-31", "2026-01-31", "2026-02-28", "2026-03-31", "2026-07-03"];
    const series = { granularity: "monthly" as const, from: dates[0], to: dates[4], isEstimated: false,
      cuts: dates.map((date) => ({ date, quality: "market" as const, partial: false })),
      points: dates.map((date) => ({ date, valueUsd: 100 })) };
    const points = [{ date: dates[0], value: 100 }, { date: "2026-01-30", value: 110 }, { date: "2026-02-26", value: 120 }];
    expect(projectHistoricalPerformance(series, [], points, new Date("2026-03-01")).comparison.summary?.to).toBe("2026-01-31");
    const complete = [...points, { date: "2026-02-27", value: 121 }, { date: dates[3], value: 130 }, { date: "2026-07-02", value: 135 }];
    const projection = projectHistoricalPerformance(series, [], complete, new Date("2026-07-03T22:00:00Z"));
    expect(projection.comparison.summary?.to).toBe("2026-07-03");
    expect(projection.annualRows.find(({ key }) => key === "2025")?.adjustedReturnPct).toBeNull();
    const firstYearDates = ["2025-01-31", "2025-02-28", "2025-12-31"];
    const firstYear = { ...series, from: firstYearDates[0], to: firstYearDates[2],
      points: firstYearDates.map((date) => ({ date, valueUsd: 100 })),
      cuts: firstYearDates.map((date) => ({ date, quality: "market" as const, partial: false })) };
    expect(projectHistoricalPerformance(firstYear, [], [], new Date("2026-07-03")).annualRows[0].adjustedReturnPct).toBeNull();
  });
});

function startAtEnd() { return { ...start, date: end.date }; }
