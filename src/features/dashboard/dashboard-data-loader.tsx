import { loadDashboardPage } from "@/lib/dashboard/aggregate";
import { loadDemoDashboardPage } from "@/lib/dashboard/demo-loader";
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
    ? loadDemoDashboardPage(range).then((aggregate) => ({ ...aggregate, monthlySummary: undefined }))
    : loadDashboardPage(context.portfolio.portfolioId, context.supabase, {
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
        key={isDemo ? "demo" : context.user.id + ":" + context.portfolio.portfolioId}
        isDemo={isDemo}
        portfolioId={isDemo ? undefined : context.portfolio.portfolioId}
        from={range.evolutionFrom}
        to={range.evolutionTo}
        initialPayload={{
          summary: aggregate.summary ?? null,
          evolution: aggregate.evolution ?? null,
        }}
      />
      {aggregate.monthlySummary && <MonthlySummaryCard result={aggregate.monthlySummary} />}
    </>
  );
}
