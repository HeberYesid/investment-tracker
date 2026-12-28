import { expect, it } from "vitest";
import { aggregateHoldings, type DashboardTrade } from "@/lib/calculations/holdings";
import { aggregateReturns, computeAnnualReturnsFromSeries } from "@/lib/calculations/returns-aggregation";
import { computeTWR, computeTWRFromTrades } from "@/lib/calculations/twr";

it("returns no result for missing or fully withdrawn capital", () => {
  expect(computeTWR([], 0, 0)).toBeNull();
  expect(computeTWR([{ date: "2025-01-01", amount: -100 }], 100, 0)).toBeNull();
  expect(computeTWR([{ date: "2025-01-01", amount: -110 }], 100, 0)).toBeNull();
  expect(computeTWR([], 300, 301)).toBe(0.33);
});

it("sorts flows without mutating input and handles equal opposite flows", () => {
  const flows = [{ date: "2025-01-02", amount: -150 }, { date: "2025-01-01", amount: 150 }];
  expect(computeTWR(flows, 100, 125)).toBe(25);
  expect(flows[0].amount).toBe(-150);
});

it.each([["SELL", "BUY"], ["DIVIDEND", "FEE"], ["TRANSFER_OUT", "TRANSFER_IN"]])(
  "balances %s and %s regardless of source signs", (credit, debit) => {
    const trades = [credit, debit].map((trade_type, i) => ({
      trade_type, trade_date: "2025-01-0" + (i + 1), total_invested_usd: i ? 110 : -110,
    }));
    expect(computeTWRFromTrades(trades, 100, 90)).toBe(-10);
  },
);

function trade(trade_type: DashboardTrade["trade_type"], quantity: number, price_usd: number, commission_usd = 0): DashboardTrade {
  return { trade_type, quantity, price_usd, commission_usd, total_invested_usd: quantity * price_usd,
    trade_date: "2025-02-03", broker_id: "b", asset_id: "a", deleted_at: null };
}

const asset = { id: "a", ticker: "AAA", name: null, country: null, sector: null };
const broker = { id: "b", code: "BR", name: "Broker" };

it("uses the average cost for outgoing transfers and realizes only the sale and dividend", () => {
  const trades = [trade("BUY", 2, 10, 1), trade("FEE", 0, 0, 1), trade("TRANSFER_IN", 2, 11),
    trade("TRANSFER_OUT", 1, 11), trade("SELL", 1, 15, 1), trade("DIVIDEND", 2, 2),
    { ...trade("BUY", 200, 20), deleted_at: "2025-02-04" }];
  const holdings = aggregateHoldings(trades, [asset], [broker]);
  expect(holdings).toMatchObject([{ quantity: 2, averageCost: 11, totalInvested: 22, realizedPnl: 7 }]);
  const result = aggregateReturns({ groupBy: "broker", trades, holdings, equityByHolding: new Map([["a::b", 30]]) });
  expect(result).toMatchObject([{ label: "Broker", investedUsd: 18, unrealizedPnlUsd: 8 }]);
});

it("excludes closed positions from stock returns and omits missing metadata", () => {
  const trades = [trade("BUY", 1, 10), trade("TRANSFER_OUT", 1, 10)];
  const holdings = aggregateHoldings(trades, [asset], [broker]);
  expect(holdings[0]).toMatchObject({ quantity: 0, averageCost: 0, totalInvested: 0 });
  expect(aggregateReturns({ groupBy: "stock", trades, holdings, equityByHolding: new Map() })).toEqual([]);
  expect(aggregateHoldings(trades, [], [broker])).toEqual([]);
});

it("uses the previous year close even when the first point of the next year differs", () => {
  expect(computeAnnualReturnsFromSeries([])).toEqual([]);
  const points = [{ date: "2025-01-02", valueUsd: 60 }, { date: "2024-12-31", valueUsd: 50 },
    { date: "2024-01-01", valueUsd: 0 }, { date: "2025-12-31", valueUsd: 40 }];
  expect(computeAnnualReturnsFromSeries(points)).toMatchObject([
    { label: "2025", investedUsd: 50, actualUsd: 40, returnPct: -20 },
    { label: "2024", investedUsd: 0, totalPnlUsd: 50, returnPct: 0 },
  ]);
});
