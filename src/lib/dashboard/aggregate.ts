import type { SupabaseClient } from "@supabase/supabase-js";

import { aggregateCurrentReturns, projectDistribution, projectSummary } from "@/lib/calculations/current-valuation";
import { dailyPriceMoves } from "@/lib/dashboard/daily-price-moves";
import { projectEvolution } from "@/lib/dashboard/history";
import { projectHistoricalPerformance } from "@/lib/calculations/historical-performance";
import { buildDashboardValuation } from "@/lib/dashboard/current";
import { loadCurrentDashboardData, loadDashboardData, type CurrentDashboardData, type DashboardDataWithLedger } from "@/lib/dashboard/loader";
import { loadMonthlyPortfolioSummary } from "@/lib/dashboard/monthly-summary";
import type { MonthlySummaryResult } from "@/lib/dashboard/monthly-summary-types";
import { loadDashboardFreshness, loadSnapshot } from "@/lib/dashboard/snapshot";
import { computeTWRFromTrades } from "@/lib/calculations/twr";
import type {
  DistributionDimension,
  BenchmarkComparison,
  DistributionResponse,
  EvolutionGranularity,
  EvolutionResponse,
  ReturnsGroupBy,
  ReturnsResponse,
  SnapshotResponse,
  SummaryResponse,
} from "@/lib/validations/dashboard";

export type DashboardAggregateScope = "full" | "advanced";

export type DashboardAggregate = {
  summary?: SummaryResponse;
  evolution?: EvolutionResponse;
  returns?: ReturnsResponse;
  distribution?: DistributionResponse;
  comparison?: BenchmarkComparison;
  snapshot: SnapshotResponse;
};

type DashboardAggregateOptions = {
  evolutionGranularity?: EvolutionGranularity;
  evolutionFrom?: string;
  evolutionTo?: string;
  returnsGroupBy?: ReturnsGroupBy;
  distributionDimension?: DistributionDimension;
};

type MonthlyDashboardAggregate = DashboardAggregate & { monthlySummary: MonthlySummaryResult };

const DEFAULT_GRANULARITY: EvolutionGranularity = "monthly";
const DEFAULT_GROUP_BY: ReturnsGroupBy = "stock";
const DEFAULT_DIMENSION: DistributionDimension = "broker";

export interface DashboardPagePayload {
  summary: SummaryResponse;
  evolution: EvolutionResponse;
}

type PageOptions = Pick<DashboardAggregateOptions, "evolutionGranularity" | "evolutionFrom" | "evolutionTo">;
type MonthlyPage = DashboardPagePayload & { monthlySummary: MonthlySummaryResult };

function projectDashboardSummary(
  data: CurrentDashboardData,
  now: Date,
  freshness: Pick<SnapshotResponse, "sync" | "shouldShowStaleBanner">,
  valued = buildDashboardValuation(data, now),
): SummaryResponse {
  const current = projectSummary(valued);
  const twr = current.equityUsd === null ? null : computeTWRFromTrades(data.trades, 0, Number(current.equityUsd));
  return {
    ...current,
    ...(!valued.unknownPosition ? { dailyPriceMoves: dailyPriceMoves(valued.positions, data.ledgerPrices, now) } : {}),
    twr,
    ...(current.equityUsd === null ? {} : { valuationDate: now.toISOString().slice(0, 10) }),
    ...(freshness.sync ? { sync: freshness.sync } : {}),
    ...(freshness.shouldShowStaleBanner !== undefined ? { shouldShowStaleBanner: freshness.shouldShowStaleBanner } : {}),
  };
}

export async function loadDashboardSummary(portfolioId: string, supabase: SupabaseClient) {
  const data = await loadCurrentDashboardData(portfolioId, supabase);
  const now = new Date();
  return projectDashboardSummary(data, now, await loadDashboardFreshness(data, now));
}

function projectRequestedSeries(data: DashboardDataWithLedger, now: Date, options?: PageOptions) {
  return projectEvolution(data, {
    granularity: options?.evolutionGranularity ?? DEFAULT_GRANULARITY,
    from: options?.evolutionFrom,
    to: options?.evolutionTo,
    today: now,
  });
}

export function loadDashboardPage(
  portfolioId: string, supabase: SupabaseClient, options: PageOptions & { includeMonthlySummary: true },
): Promise<MonthlyPage>;
export function loadDashboardPage(
  portfolioId: string, supabase: SupabaseClient, options?: PageOptions & { includeMonthlySummary?: never },
): Promise<DashboardPagePayload>;
export async function loadDashboardPage(
  portfolioId: string, supabase: SupabaseClient, options?: PageOptions & { includeMonthlySummary?: true },
): Promise<DashboardPagePayload | MonthlyPage> {
  const data = await loadDashboardData(portfolioId, supabase);
  const now = new Date();
  const [freshness, monthlySummary] = await Promise.all([
    loadDashboardFreshness(data, now),
    options?.includeMonthlySummary ? loadMonthlyPortfolioSummary(data, supabase, now) : undefined,
  ]);
  const page = {
    summary: projectDashboardSummary(data, now, freshness),
    evolution: projectRequestedSeries(data, now, options),
  };
  return monthlySummary ? { ...page, monthlySummary } : page;
}

export function loadDashboardAggregate(
  portfolioId: string,
  supabase: SupabaseClient,
  scope: "full",
  options: DashboardAggregateOptions & { includeMonthlySummary: true },
): Promise<MonthlyDashboardAggregate>;
export function loadDashboardAggregate(
  portfolioId: string,
  supabase: SupabaseClient,
  scope?: DashboardAggregateScope,
  options?: DashboardAggregateOptions & { includeMonthlySummary?: never },
): Promise<DashboardAggregate>;
export async function loadDashboardAggregate(
  portfolioId: string,
  supabase: SupabaseClient,
  scope: DashboardAggregateScope = "full",
  options?: DashboardAggregateOptions & { includeMonthlySummary?: true },
): Promise<DashboardAggregate | MonthlyDashboardAggregate> {
  if (scope === "advanced") {
    const data = await loadCurrentDashboardData(portfolioId, supabase);
    return { snapshot: await loadSnapshot(data, supabase) };
  }
  const data = await loadDashboardData(portfolioId, supabase);
  const now = new Date();
  const [snapshot, monthlySummary] = await Promise.all([
    loadSnapshot(data, supabase, now),
    options?.includeMonthlySummary
      ? loadMonthlyPortfolioSummary(data, supabase, now)
      : undefined,
  ]);

  const valued = buildDashboardValuation(data, now);
  const summary = projectDashboardSummary(data, now, snapshot, valued);
  const series = projectRequestedSeries(data, now, options);
  const evolution: EvolutionResponse = series;
  const monthly = series.granularity === "monthly" && !options?.evolutionFrom && !options?.evolutionTo
    ? series : projectEvolution(data, { today: now });
  const performance = projectHistoricalPerformance(monthly, data.ledgerTrades, snapshot.benchmark?.points ?? [], now);

  const returnsGroupBy = options?.returnsGroupBy ?? DEFAULT_GROUP_BY;
  const returns: ReturnsResponse =
    returnsGroupBy === "year"
      ? { groupBy: "year", rows: performance.annualRows }
      : aggregateCurrentReturns(valued, returnsGroupBy);

  const dimension = options?.distributionDimension ?? DEFAULT_DIMENSION;
  const distribution: DistributionResponse = projectDistribution(valued, dimension);

  const base = { summary, evolution, returns, distribution, snapshot, comparison: performance.comparison };
  return monthlySummary ? { ...base, monthlySummary } : base;
}

