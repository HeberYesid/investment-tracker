import { buildPortfolioValueSeries, type BuildEvolutionOptions } from "@/lib/calculations/evolution";
import { groupHistoricalPricesByAsset, type DashboardDataWithLedger } from "@/lib/dashboard/loader";

export function projectEvolution(data: DashboardDataWithLedger, options?: Pick<BuildEvolutionOptions, "from" | "to" | "granularity" | "today">) {
  return buildPortfolioValueSeries(data.ledgerTrades, {
    ...options,
    tradesComplete: data.ledgerTradesComplete,
    historicalPricesByAsset: groupHistoricalPricesByAsset(data.historicalPrices),
    latestPricesByAsset: new Map(data.latestMarketPrices.map((row) => [row.asset_id, {
      observedAt: row.observed_at, priceUsd: row.price_usd,
    }])),
  });
}
