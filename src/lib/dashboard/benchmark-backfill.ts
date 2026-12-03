import type { SupabaseClient } from "@supabase/supabase-js";

import { getPriceProvider } from "@/lib/market-data/registry";
import type { YahooRange } from "@/lib/market-data/types";
import { BENCHMARK_TICKER } from "@/lib/dashboard/snapshot";

export type BenchmarkBackfillResult = {
  inserted: number;
  skipped: number;
  message?: string;
};

export async function backfillBenchmarkHistory(
  supabase: SupabaseClient,
  range: YahooRange = "2y",
): Promise<BenchmarkBackfillResult> {
  const { data: benchmarkAsset, error: assetError } = await supabase
    .from("assets")
    .select("id, ticker, yahoo_symbol")
    .or(`ticker.eq.${BENCHMARK_TICKER},yahoo_symbol.eq.${BENCHMARK_TICKER}`)
    .limit(1)
    .maybeSingle();

  if (assetError) {
    return { inserted: 0, skipped: 0, message: assetError.message };
  }
  if (!benchmarkAsset) {
    return { inserted: 0, skipped: 0, message: `No se encontró el activo benchmark ${BENCHMARK_TICKER}.` };
  }

  const assetId = (benchmarkAsset as { id: string }).id;
  const yahooSymbol = (benchmarkAsset as { yahoo_symbol: string | null }).yahoo_symbol ?? BENCHMARK_TICKER;

  const provider = getPriceProvider();
  let history;
  try {
    history = await provider.fetchHistory(yahooSymbol, range);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { inserted: 0, skipped: 0, message: `Yahoo fetchHistory failed: ${message}` };
  }
  if (history.currency !== "USD") {
    return { inserted: 0, skipped: history.points.length, message: "El histórico del S&P 500 debe cotizar en USD" };
  }
  if (history.symbol !== yahooSymbol) {
    return { inserted: 0, skipped: history.points.length, message: "Yahoo no confirmó el símbolo histórico del S&P 500" };
  }

  const { data, error } = await supabase.rpc("save_verified_price_history", {
    p_asset_id: assetId, p_source: "BENCHMARK_HISTORY", p_currency: history.currency, p_symbol: yahooSymbol,
    p_points: history.points.map(({ date, value }) => ({ observedAt: date, price: value })),
  });
  if (error || !data || !Number.isSafeInteger(data.inserted) || !Number.isSafeInteger(data.skipped)) {
    return { inserted: 0, skipped: 0, message: "No se pudo guardar el histórico del benchmark." };
  }
  return { inserted: data.inserted, skipped: data.skipped, ...(data.invalid_values ? {
    message: `${data.invalid_values} cierre(s) del benchmark fuera del rango de precios admitido.`,
  } : {}) };
}
