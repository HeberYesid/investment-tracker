import Link from "next/link";
import { memo, type ReactNode } from "react";

import { SummaryCards } from "@/components/charts/summary-cards";
import { Button } from "@/components/ui/button";
import { getDashboardLabels } from "@/lib/i18n/dashboard";
import type { DashboardPayload } from "./use-dashboard-data";

import { DailyPriceAlerts } from "./daily-price-alerts";
import { EvolutionChartLazy } from "./evolution-chart-lazy";

export type DashboardViewPayload = DashboardPayload;

const labels = getDashboardLabels();
const MemoSummaryCards = memo(SummaryCards);
const MemoDailyPriceAlerts = memo(DailyPriceAlerts);

export function DashboardView({ payload, range }: { payload: DashboardViewPayload; range?: ReactNode }) {
  const isEmpty =
    payload.summary?.hasActiveTrades === false && payload.summary.ledgerStatus === "complete";

  if (isEmpty) {
    return (
      <section
        className="rounded-xl border border-border-subtle bg-surface-soft p-5 sm:p-8"
        data-testid="dashboard-empty"
      >
        <h3 className="text-xl font-semibold tracking-tight text-text-primary">
          {labels.emptyHeading}
        </h3>
        <p className="mt-2 max-w-md text-sm text-text-secondary">
          {labels.emptyDescription}
        </p>
        <div className="mt-5 flex flex-wrap gap-3">
          <Button asChild>
            <Link href="/trades/new">{labels.emptyPrimaryCta}</Link>
          </Button>
          <Button asChild variant="secondary">
            <Link href="/import">{labels.emptySecondaryCta}</Link>
          </Button>
        </div>
        {range && <div className="mt-5">{range}</div>}
      </section>
    );
  }

  return (
    <div className="grid min-w-0 gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,2.05fr)]" data-testid="dashboard-ready">
      {payload.summary && <MemoSummaryCards summary={payload.summary} />}
      {payload.evolution && (
        <EvolutionChartLazy
          data={payload.evolution}
          range={range}
          isEstimated={payload.evolution.isEstimated ?? true}
        />
      )}
      {!payload.evolution && range}
      {payload.summary?.dailyPriceMoves && <MemoDailyPriceAlerts moves={payload.summary.dailyPriceMoves} />}
    </div>
  );
}
