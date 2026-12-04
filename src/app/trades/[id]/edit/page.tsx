import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { ArrowLeft } from "lucide-react";

import { MainNavigation } from "@/components/layout/main-navigation";
import { getTradeLabels } from "@/lib/i18n/trades";
import { createUserSupabaseClient } from "@/lib/supabase/server";
import { requireCurrentPortfolio } from "@/lib/supabase/auth";
import { TradeDTO, serializeTradeDTO } from "@/lib/validations/trades";

import { EditTradeClient } from "@/features/trades/edit-trade-client";

const labels = getTradeLabels();

interface EditTradePageProps {
  params: Promise<{ id: string }>;
}

export default async function EditTradePage({ params }: EditTradePageProps) {
  const portfolio = await requireCurrentPortfolio();
  if (portfolio.role === "VIEWER") {
    redirect("/trades?denied=write");
  }

  const { id } = await params;
  const supabase = await createUserSupabaseClient();

  const { data, error } = await supabase
    .from("trades")
    .select("*, asset:assets(ticker), broker:brokers(code)")
    .eq("id", id)
    .eq("portfolio_id", portfolio.portfolioId)
    .is("deleted_at", null)
    .single();

  if (error || !data) {
    notFound();
  }

  const asset = Array.isArray(data.asset) ? data.asset[0] : data.asset;
  const broker = Array.isArray(data.broker) ? data.broker[0] : data.broker;
  const trade = TradeDTO.parse(serializeTradeDTO({
    ...data,
    ticker: asset?.ticker,
    broker_code: broker?.code,
  }));

  return (
    <main className="min-h-screen bg-background text-text-primary">
      <MainNavigation />
      <div className="app-frame [--app-width:52rem]">
        <header>
          <Link href="/trades" className="inline-flex min-h-11 items-center gap-2 rounded-lg text-sm font-semibold text-accent hover:underline">
            <ArrowLeft className="size-4" aria-hidden="true" />
            {labels.tradesTitle}
          </Link>
          <h1 className="app-page-title">{labels.editTrade}</h1>
        </header>

        <EditTradeClient trade={trade} />
      </div>
    </main>
  );
}
