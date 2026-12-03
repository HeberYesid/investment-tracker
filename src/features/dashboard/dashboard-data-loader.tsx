import { loadDashboardAggregate } from "@/lib/dashboard/aggregate";
import { loadDemoDashboardAggregate } from "@/lib/dashboard/demo-loader";
import { getDashboardLabels } from "@/lib/i18n/dashboard";
import { logger } from "@/lib/logger";
import type { PortfolioContext } from "@/lib/supabase/auth";

import { DashboardPageClient } from "./dashboard-page-client";
import { MonthlySummaryCard } from "./monthly-summary-card";

export async function DashboardDataLoader({ context }: {
  context: Extract<PortfolioContext, { kind: "active" | "anonymous" }>;
}) {
  const isDemo = context.kind === "anonymous";
  const request = isDemo ? loadDemoDashboardAggregate().then((aggregate) => ({ ...aggregate, monthlySummary: undefined })) : loadDashboardAggregate(
    context.portfolio.portfolioId, context.supabase, "full",
    { evolutionGranularity: "monthly", returnsGroupBy: "stock", distributionDimension: "broker", includeMonthlySummary: true },
  );
  const aggregate = await request.catch((error: unknown) => {
    logger.error("dashboard", "Error al cargar los datos", error);
    return null;
  });
  if (!aggregate) {
    return <p role="alert" data-testid="dashboard-error" className="rounded-2xl bg-surface-muted p-4 text-text-primary">{getDashboardLabels().errorLoading}</p>;
  }
  return (
    <>
      {aggregate.monthlySummary && <MonthlySummaryCard result={aggregate.monthlySummary} />}
      <DashboardPageClient
        isDemo={isDemo}
        initialPayload={{
          summary: aggregate.summary ?? null,
          evolution: aggregate.evolution ?? null,
          returns: aggregate.returns ?? null,
          snapshot: aggregate.snapshot ?? null,
        }}
      />
    </>
  );
}
