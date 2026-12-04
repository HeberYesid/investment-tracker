"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { TradeForm, type TradeFormValues } from "./trade-form";
import { EXPECTED_PORTFOLIO_HEADER } from "@/lib/portfolio-context";
import { errors } from "@/lib/i18n/errors";
import { TRADE_DECIMAL_SCALE } from "@/lib/validations/trades";

export function NewTradeClient({ portfolioId }: { portfolioId: string }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (data: TradeFormValues) => {
    setError(null);

    try {
      const res = await fetch("/api/v1/trades", {
        method: "POST",
        headers: { "Content-Type": "application/json", [EXPECTED_PORTFOLIO_HEADER]: portfolioId },
        body: JSON.stringify({
          trade_type: data.trade_type,
          trade_date: data.trade_date,
          broker_code: data.broker_code,
          ticker: data.ticker,
          asset_reference: data.asset_reference,
          quantity: data.quantity,
          price_original: data.price_original.toFixed(TRADE_DECIMAL_SCALE),
          currency_original: data.currency_original,
          commission_original: data.commission_original.toFixed(TRADE_DECIMAL_SCALE),
          fx_rate_to_usd: data.fx_rate_to_usd.toFixed(TRADE_DECIMAL_SCALE),
        }),
      });

      if (!res.ok) {
        const json = await res.json().catch(() => null);
        throw new Error(json?.error?.details?.[0]?.message ?? json?.error?.message ?? "Error al guardar la operación");
      }

      router.push("/trades");
    } catch (err) {
      setError(err instanceof Error ? err.message : errors.unknown);
    }
  };

  return (
    <div className="space-y-4">
      {error && (
        <div role="alert" className="max-w-3xl rounded-lg bg-red-50 p-4 text-sm text-loss dark:bg-red-950/40">
          {error}
        </div>
      )}
      <TradeForm mode="create" onSubmit={handleSubmit} />
    </div>
  );
}
