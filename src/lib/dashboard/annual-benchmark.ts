import type { SupabaseClient } from "@supabase/supabase-js";

import { calculateAnnualBenchmark, newYorkDate, type AnnualBenchmarkRow } from "@/lib/calculations/annual-benchmark";
import { isCivilDate, type LedgerTrade } from "@/lib/calculations/position-ledger";
import { historicalInstrumentKey, localAnnualHistorySource, readAnnualMarketHistory, type HistoricalInstrument, type ReadPublicHistory } from "@/lib/market-data/annual-history";
import { selectActiveTrades } from "@/lib/trades/queries";

export type AnnualBenchmarkResult = { kind: "empty" } | { kind: "ready"; rows: AnnualBenchmarkRow[] };

type AssetReference = { yahoo_symbol: string | null; exchange: string | null; currency: string | null };
type TradeWithReference = LedgerTrade & { assets: AssetReference | AssetReference[] | null };

const COLUMNS = "id, asset_id, broker_id, trade_type, trade_date, quantity::text, price_usd::text, commission_usd::text, deleted_at, assets(yahoo_symbol, exchange, currency)";
const TRADE_READ_ERROR = "No se pudo leer el historial del portafolio.";

export async function loadAnnualPortfolioBenchmark(
  portfolioId: string,
  supabase: SupabaseClient,
  asOf = new Date(),
  source: ReadPublicHistory | undefined = localAnnualHistorySource(),
): Promise<AnnualBenchmarkResult> {
  const today = newYorkDate(asOf);
  const { data, count, error } = await selectActiveTrades(supabase, portfolioId, COLUMNS, "exact");
  const trades = data as unknown as TradeWithReference[];
  if (error || !trades || trades.some((row) => !isCivilDate(row.trade_date))) throw new Error(TRADE_READ_ERROR);
  const complete = count === trades.length;
  if (complete && !count) return { kind: "empty" };

  let firstRecordedDate = trades.reduce<string | null>((first, { trade_date }) => !first || trade_date < first ? trade_date : first, null);
  if (!complete) {
    const earliest = await selectActiveTrades(supabase, portfolioId, "trade_date").order("trade_date").limit(1);
    const date = (earliest.data as unknown as { trade_date: string }[] | null)?.[0]?.trade_date;
    if (earliest.error || !date || !isCivilDate(date) || (firstRecordedDate && date > firstRecordedDate)) throw new Error(TRADE_READ_ERROR);
    firstRecordedDate = date;
  }
  if (!firstRecordedDate || firstRecordedDate.slice(0, 4) > today.slice(0, 4)) throw new Error(TRADE_READ_ERROR);

  const instruments = new Map<string, HistoricalInstrument>();
  for (const trade of trades) {
    if (trade.trade_date > today || instruments.has(trade.asset_id.toLowerCase())) continue;
    const asset = Array.isArray(trade.assets) ? trade.assets[0] : trade.assets;
    if (asset?.yahoo_symbol && asset.exchange && (asset.currency === "USD" || asset.currency === "COP")) {
      instruments.set(trade.asset_id.toLowerCase(), { symbol: asset.yahoo_symbol, exchange: asset.exchange, currency: asset.currency });
    }
  }

  const range = { from: `${String(Number(firstRecordedDate.slice(0, 4)) - 1).padStart(4, "0")}-12-01`, to: today };
  // Un libro truncado no permite valorar posiciones; solo se necesitan los índices.
  const market = await readAnnualMarketHistory(range, complete ? [...instruments.values()] : [], source, asOf);
  const marketKeysByAsset = new Map([...instruments].map(([id, instrument]) => [id, historicalInstrumentKey(instrument)]));
  return { kind: "ready", rows: calculateAnnualBenchmark({ trades, complete, firstRecordedDate, market, marketKeysByAsset, asOf }) };
}
