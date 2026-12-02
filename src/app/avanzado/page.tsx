import { redirect } from "next/navigation";

import { AnnualBenchmarkTable, AnnualBenchmarkEmpty } from "@/features/avanzado/annual-benchmark-table";
import { loadAnnualPortfolioBenchmark } from "@/lib/dashboard/annual-benchmark";
import { getPortfolioContext } from "@/lib/supabase/auth";

export default async function AvanzadoPage() {
  const context = await getPortfolioContext();
  if (context.kind === "anonymous") redirect("/login");
  if (context.kind !== "active") redirect("/");
  const { portfolio, supabase } = context;
  const result = await loadAnnualPortfolioBenchmark(portfolio.portfolioId, supabase);
  return result.kind === "empty" ? <AnnualBenchmarkEmpty /> : <AnnualBenchmarkTable rows={result.rows} />;
}
