import Link from "next/link";
import { redirect } from "next/navigation";

import { ArrowLeft } from "lucide-react";

import { MainNavigation } from "@/components/layout/main-navigation";
import { getTradeLabels } from "@/lib/i18n/trades";
import { requireCurrentPortfolio } from "@/lib/supabase/auth";

import { NewTradeClient } from "@/features/trades/new-trade-client";

const labels = getTradeLabels();

export default async function NewTradePage() {
  const portfolio = await requireCurrentPortfolio();
  if (portfolio.role === "VIEWER") {
    redirect("/trades?denied=write");
  }

  return (
    <main className="min-h-screen bg-background text-text-primary">
      <MainNavigation />
      <div className="app-frame [--app-width:52rem]">
        <header>
          <Link href="/trades" className="inline-flex min-h-11 items-center gap-2 rounded-lg text-sm font-semibold text-accent hover:underline">
            <ArrowLeft className="size-4" aria-hidden="true" />
            {labels.tradesTitle}
          </Link>
          <h1 className="app-page-title">{labels.newTrade}</h1>
        </header>

        <NewTradeClient key={portfolio.portfolioId} portfolioId={portfolio.portfolioId} />
      </div>
    </main>
  );
}
