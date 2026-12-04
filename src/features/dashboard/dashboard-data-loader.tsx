import { loadDashboardAggregate } from "@/lib/dashboard/aggregate";
import { loadDemoDashboardAggregate } from "@/lib/dashboard/demo-loader";
import { logger } from "@/lib/logger";
import type { PortfolioContext } from "@/lib/supabase/auth";
import { EvolutionQuery } from "@/lib/validations/dashboard";

import { DashboardLoadError, DashboardPageClient } from "./dashboard-page-client";
import { MonthlySummaryCard } from "./monthly-summary-card";

export async function DashboardDataLoader({ context, searchParams }: {
  context: Extract<PortfolioContext, { kind: "active" | "anonymous" }>;
  searchParams?: Promise<{ from?: string | string[]; to?: string | string[] }>;
}) {
  const { from, to } = await searchParams ?? {};
  const start = EvolutionQuery.shape.from.safeParse(Array.isArray(from) ? from.at(-1) : from);
  const end = EvolutionQuery.shape.to.safeParse(Array.isArray(to) ? to.at(-1) : to);
  const range = { evolutionFrom: start.data, evolutionTo: end.data };
  const isDemo = context.kind === "anonymous";
  const request = isDemo
    ? loadDemoDashboardAggregate(range).then((aggregate) => ({ ...aggregate, monthlySummary: undefined }))
    : loadDashboardAggregate(context.portfolio.portfolioId, context.supabase, "full", {
        ...range, includeMonthlySummary: true,
      });
  const aggregate = await request.catch((error: unknown) => {
    logger.error("dashboard", "Error al cargar los datos", error);
    return null;
  });
  if (!aggregate) return <DashboardLoadError />;
  return (
    <>
      <DashboardPageClient
        isDemo={isDemo}
        from={range.evolutionFrom}
        to={range.evolutionTo}
        initialPayload={{
          summary: aggregate.summary ?? null,
          evolution: aggregate.evolution ?? null,
          returns: aggregate.returns ?? null,
          snapshot: aggregate.snapshot ?? null,
        }}
      />
      {aggregate.monthlySummary && <MonthlySummaryCard result={aggregate.monthlySummary} />}
    </>
  );
}
