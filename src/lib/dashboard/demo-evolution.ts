"use server";

import { DEMO_PORTFOLIO_ID } from "@/lib/dashboard/demo-loader";
import { projectEvolution } from "@/lib/dashboard/history";
import { loadDashboardData } from "@/lib/dashboard/loader";
import { getPortfolioContext } from "@/lib/supabase/auth";
import { createServiceSupabaseClient } from "@/lib/supabase/server";
import { EvolutionQuery } from "@/lib/validations/dashboard";

const demoRange = EvolutionQuery.pick({ from: true, to: true }).strict();

export async function loadDemoEvolution(input: unknown) {
  const range = demoRange.parse(input);
  if ((await getPortfolioContext()).kind !== "anonymous") throw new Error("Demo no disponible");
  const data = await loadDashboardData(DEMO_PORTFOLIO_ID, createServiceSupabaseClient());
  return projectEvolution(data, { ...range, granularity: "monthly" });
}
