import { NextRequest, NextResponse } from "next/server";

import { aggregateCurrentReturns } from "@/lib/calculations/current-valuation";
import { projectHistoricalPerformance } from "@/lib/calculations/historical-performance";
import { projectEvolution } from "@/lib/dashboard/history";
import { buildDashboardValuation } from "@/lib/dashboard/current";
import { badRequest, serverError, validationError } from "@/lib/api/errors";
import { requireApiUserWithPortfolio } from "@/lib/api/auth";
import { loadCurrentDashboardData, loadDashboardData } from "@/lib/dashboard/loader";
import { ReturnsQuery } from "@/lib/validations/dashboard";

export async function GET(request: NextRequest) {
  const auth = await requireApiUserWithPortfolio();
  if (auth.response) return auth.response;
  const { supabase, portfolio } = auth;

  try {
    const params = Object.fromEntries(request.nextUrl.searchParams);
    const parsed = ReturnsQuery.safeParse(params);
    if (!parsed.success) return validationError(parsed.error.issues);

    if (
      parsed.data.portfolio_id &&
      parsed.data.portfolio_id !== portfolio.portfolioId
    ) {
      return badRequest("portfolio_id no coincide con tu portafolio.");
    }
    const { groupBy } = parsed.data;
    if (groupBy === "year") {
      const data = await loadDashboardData(portfolio.portfolioId, supabase);
      const now = new Date();
      const series = projectEvolution(data, { today: now });
      return NextResponse.json({ groupBy, rows: projectHistoricalPerformance(series, data.ledgerTrades, [], now).annualRows });
    }

    const data = await loadCurrentDashboardData(portfolio.portfolioId, supabase);
    return NextResponse.json(aggregateCurrentReturns(buildDashboardValuation(data), groupBy));
  } catch {
    return serverError();
  }
}
