import Link from "next/link";

import { Plus } from "lucide-react";

import { MainNavigation } from "@/components/layout/main-navigation";
import { Button } from "@/components/ui/button";
import { getTradeLabels } from "@/lib/i18n/trades";
import { requireCurrentPortfolio } from "@/lib/supabase/auth";
import { createUserSupabaseClient } from "@/lib/supabase/server";
import { fetchTradesPage } from "@/lib/trades/queries";
import { TradeListQuery } from "@/lib/validations/trades";

import { TradesPageClient } from "@/features/trades/trades-page-client";

const labels = getTradeLabels();

const INITIAL_LIMIT = 50;
const SMALL_TRADE_THRESHOLD_USD = 1;

export default async function TradesPage() {
  const portfolio = await requireCurrentPortfolio();
  const canWrite = portfolio.role !== "VIEWER";
  const supabase = await createUserSupabaseClient();

  const initialQuery = TradeListQuery.parse({
    page: 1,
    limit: INITIAL_LIMIT,
    min_total_usd: SMALL_TRADE_THRESHOLD_USD,
  });

  const initialData = await fetchTradesPage(supabase, portfolio.portfolioId, initialQuery);

  return (
    <main className="min-h-screen bg-background text-text-primary">
      <MainNavigation />
      <div className="app-frame">

        <header className="app-page-heading">
          <div>
            <h1 className="app-page-title">{labels.tradesTitle}</h1>
            <p className="app-page-description">{labels.tradesDescription}</p>
          </div>
          {canWrite && (
            <Button asChild>
              <Link href="/trades/new">
                <Plus className="mr-1.5 size-4" aria-hidden="true" />
                {labels.newTrade}
              </Link>
            </Button>
          )}
        </header>

        <TradesPageClient key={portfolio.portfolioId} portfolioId={portfolio.portfolioId} initialData={initialData} canWrite={canWrite} />
      </div>
    </main>
  );
}
