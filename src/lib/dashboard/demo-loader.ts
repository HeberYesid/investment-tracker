import { loadDashboardPage } from "@/lib/dashboard/aggregate";
import { createServiceSupabaseClient } from "@/lib/supabase/server";

export const DEMO_PORTFOLIO_ID = "20000000-0000-0000-0000-000000000001";

export async function loadDemoDashboardPage(range: {
  evolutionFrom?: string;
  evolutionTo?: string;
} = {}) {
  return loadDashboardPage(DEMO_PORTFOLIO_ID, createServiceSupabaseClient(), range);
}
