import { cache } from "react";
import { cacheLife, cacheTag } from "next/cache";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { AssetMeta, BrokerMeta, DashboardTrade } from "@/lib/calculations/holdings";
import { isCivilDate, parseLedgerDecimal, type LedgerAsset, type LedgerPrice, type LedgerTrade } from "@/lib/calculations/position-ledger";
import type { MarketPriceRow } from "@/lib/calculations/pricing";
import { createServiceSupabaseClient } from "@/lib/supabase/server";
import { TRADE_TYPES } from "@/lib/validations/trades";

export type HistoricalPriceRow = {
  asset_id: string;
  price_usd: number;
  observed_at: string;
};

export type DashboardData = {
  trades: DashboardTrade[];
  assets: AssetMeta[];
  brokers: BrokerMeta[];
  latestMarketPrices: MarketPriceRow[];
  historicalPrices: HistoricalPriceRow[];
  portfolioId: string;
};

type CachedLedgerPrice = LedgerPrice & { source?: string; price?: string; currency?: string; previous_close?: string | null };
export type DashboardDataWithLedger = DashboardData & {
  assets: LedgerAsset[];
  ledgerTrades: LedgerTrade[];
  ledgerPrices: CachedLedgerPrice[];
  ledgerTradesComplete?: boolean;
};
export type CurrentDashboardData = Omit<DashboardDataWithLedger, "historicalPrices">;

const decimalText = z.string().regex(/^-?\d+(?:\.\d+)?$/);
const tradeRow = z.object({
  id: z.guid(), asset_id: z.guid(), broker_id: z.guid(), trade_type: z.enum(TRADE_TYPES),
  trade_date: z.string(), quantity: decimalText, price_usd: decimalText, commission_usd: decimalText,
  total_invested_usd: decimalText, deleted_at: z.null(),
  assets: z.object({ ticker: z.string(), name: z.string().nullable(), sector: z.string().nullable(),
    country: z.string().nullable(), exchange: z.string().nullable(), currency: z.string().nullable(),
    yahoo_symbol: z.string().nullable() }).nullable(),
  brokers: z.object({ code: z.string(), name: z.string() }).nullable(),
});
const timestamp = z.iso.datetime({ offset: true });
const marketPrice = z.object({ asset_id: z.guid(), price_usd: decimalText, observed_at: timestamp });
const historyRow = marketPrice.extend({ id: z.guid() });
const latestRow = marketPrice.extend({ delayed_until: timestamp.nullable(), source: z.string(),
  price: decimalText.optional(), currency: z.string().optional(), previous_close: decimalText.nullish() });

function readCompleteRows<Row>(data: unknown, schema: z.ZodType<Row>, identify: (row: Row) => string): Row[] {
  const parsed = z.object({ count: z.int().nonnegative(), rows: z.array(schema) }).safeParse(data);
  if (!parsed.success || parsed.data.rows.length !== parsed.data.count ||
      new Set(parsed.data.rows.map(identify)).size !== parsed.data.count) {
    throw new Error("No se pudo verificar la lectura completa del dashboard.");
  }
  return parsed.data.rows;
}

export const loadTradesAndAssets = async (
  portfolioId: string,
  supabase: SupabaseClient,
): Promise<{
  trades: DashboardTrade[];
  ledgerTrades: LedgerTrade[];
  assets: LedgerAsset[];
  brokers: BrokerMeta[];
  assetIds: string[];
}> => {
  const { data, error } = await supabase.rpc("read_dashboard_trades", { p_portfolio_id: portfolioId });
  if (error) throw new Error(error.message);
  const rows = readCompleteRows(data, tradeRow, (row) => row.id);

  const trades: DashboardTrade[] = rows.map((row) => ({
    asset_id: row.asset_id,
    broker_id: row.broker_id,
    trade_type: row.trade_type,
    trade_date: row.trade_date,
    quantity: Number(row.quantity),
    price_usd: Number(row.price_usd),
    commission_usd: Number(row.commission_usd),
    total_invested_usd: Number(row.total_invested_usd),
    deleted_at: row.deleted_at,
  }));

  const ledgerTrades = rows.map(({ id, asset_id, broker_id, trade_date, trade_type, quantity, price_usd, commission_usd, deleted_at }) =>
    ({ id, asset_id, broker_id, trade_date, trade_type, quantity, price_usd, commission_usd, deleted_at }));
  const assetMap = new Map<string, LedgerAsset>();
  const brokerMap = new Map<string, BrokerMeta>();
  const assetIds = new Set<string>();

  for (const row of rows) {
    assetIds.add(row.asset_id);
    const asset = row.assets;
    if (asset && !assetMap.has(row.asset_id)) {
      assetMap.set(row.asset_id, {
        id: row.asset_id,
        ticker: asset.ticker,
        name: asset.name,
        sector: asset.sector,
        country: asset.country,
        exchange: asset.exchange ?? null,
        currency: asset.currency ?? null,
        yahoo_symbol: asset.yahoo_symbol,
      });
    }
    const broker = row.brokers;
    if (broker && !brokerMap.has(row.broker_id)) {
      brokerMap.set(row.broker_id, {
        id: row.broker_id,
        code: broker.code,
        name: broker.name,
      });
    }
  }

  return {
    trades,
    ledgerTrades,
    assets: Array.from(assetMap.values()),
    brokers: Array.from(brokerMap.values()),
    assetIds: Array.from(assetIds),
  };
};

export async function countTradesThroughCutoff(
  portfolioId: string, supabase: SupabaseClient, endDate: string,
): Promise<number | null> {
  const { count, error } = await supabase.from("trades").select("id", { count: "exact", head: true })
    .eq("portfolio_id", portfolioId).is("deleted_at", null).lte("trade_date", endDate);
  if (error) throw new Error(error.message);
  return count;
}

async function fetchLatestMarketPricesInner(
  assetIds: string[],
): Promise<CachedLedgerPrice[]> {
  const supabase = createServiceSupabaseClient();
  const { data, error } = await supabase.rpc("read_dashboard_latest_prices", {
    p_asset_ids: assetIds,
  });
  if (error) throw new Error(error.message);
  const rows = readCompleteRows(data, latestRow, (row) => row.asset_id);
  const allowed = new Set(assetIds);
  if (rows.some(({ asset_id }) => !allowed.has(asset_id))) throw new Error("Cotización fuera del conjunto solicitado.");
  return rows;
}

function toSnapshotMarketPrices(rows: CachedLedgerPrice[]): MarketPriceRow[] {
  return rows.map((row) => ({
    asset_id: row.asset_id,
    price_usd: Number(row.price_usd),
    observed_at: row.observed_at,
    delayed_until: row.delayed_until,
    ...(row.source ? { source: row.source } : {}),
  }));
}

async function fetchLatestMarketPrices(
  assetIds: string[],
): Promise<CachedLedgerPrice[]> {
  "use cache";
  cacheTag("market-prices");
  cacheLife({ revalidate: 60 });
  return fetchLatestMarketPricesInner(assetIds);
}

const loadLatestMarketPrices = async (
  assetIds: string[],
  _supabase: SupabaseClient,
): Promise<CachedLedgerPrice[]> => {
  if (assetIds.length === 0) return [];
  return fetchLatestMarketPrices(assetIds);
};

async function fetchHistoricalPricesInner(
  assetIds: string[],
  from: string,
  to: string,
): Promise<HistoricalPriceRow[]> {
  if (assetIds.length === 0) return [];
  const supabase = createServiceSupabaseClient();
  const { data, error } = await supabase.rpc("read_dashboard_price_history", { p_asset_ids: assetIds, p_from: from, p_to: to });
  if (error) throw new Error(error.message);
  const rows = readCompleteRows(data, historyRow, (row) => row.id);
  const allowed = new Set(assetIds);
  if (rows.some(({ asset_id }) => !allowed.has(asset_id))) throw new Error("Histórico fuera del conjunto solicitado.");
  return rows.map(({ asset_id, price_usd, observed_at }) => ({ asset_id, price_usd: Number(price_usd), observed_at }));
}

async function fetchHistoricalPrices(
  assetIds: string[],
  from: string,
  to: string,
): Promise<HistoricalPriceRow[]> {
  "use cache";
  cacheTag("asset-prices-history");
  cacheLife({ revalidate: 60 });
  return fetchHistoricalPricesInner(assetIds, from, to);
}

const loadHistoricalPrices = async (
  assetIds: string[],
  from: string,
  to: string,
  _supabase: SupabaseClient,
): Promise<HistoricalPriceRow[]> => {
  if (assetIds.length === 0) return [];
  return fetchHistoricalPrices(assetIds, from, to);
};

export function groupHistoricalPricesByAsset(
  rows: HistoricalPriceRow[],
): Map<string, Array<{ observedAt: string; priceUsd: number }>> {
  const grouped = new Map<
    string,
    Array<{ observedAt: string; priceUsd: number }>
  >();
  for (const row of rows) {
    const list = grouped.get(row.asset_id) ?? [];
    list.push({ observedAt: row.observed_at, priceUsd: row.price_usd });
    grouped.set(row.asset_id, list);
  }
  return grouped;
}

interface MonthlyPriceQuery {
  assetIds: readonly string[];
  fromInclusive: string;
  toExclusive: string;
}

interface HistoricalPriceDbRow {
  id: string;
  asset_id: string;
  observed_at: string;
  price_usd: string;
}

const MONTHLY_PRICE_ASSET_BATCH = 100;
const MONTHLY_PRICE_PAGE_SIZE = 500;
const HISTORY_SOURCES = ["PRICE_HISTORY_VERIFIED", "PRICE_HISTORY"];
const PRICE_CURSOR_ID = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
const PRICE_CURSOR_TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/;

function priceCursorFilter({ observed_at, id }: HistoricalPriceDbRow, direction: "gt" | "lt") {
  return `observed_at.${direction}.${observed_at},and(observed_at.eq.${observed_at},id.${direction}.${id})`;
}

function nextPriceCursor(rows: HistoricalPriceDbRow[], previous?: HistoricalPriceDbRow) {
  const last = rows.at(-1)!;
  if (!PRICE_CURSOR_ID.test(last.id) || !PRICE_CURSOR_TIMESTAMP.test(last.observed_at) ||
    !Number.isFinite(Date.parse(last.observed_at)) ||
    (previous?.id === last.id && previous.observed_at === last.observed_at)) {
    throw new Error("Invalid historical price cursor");
  }
  return last;
}

export async function loadMonthlyClosingPrices(
  supabase: SupabaseClient,
  { assetIds, fromInclusive, toExclusive }: MonthlyPriceQuery,
): Promise<Map<string, string>> {
  const ids = [...new Set(assetIds)];
  const values = new Map<string, string>();
  const fromMs = Date.parse(fromInclusive);
  const toMs = Date.parse(toExclusive);
  for (let start = 0; start < ids.length; start += MONTHLY_PRICE_ASSET_BATCH) {
    const batch = ids.slice(start, start + MONTHLY_PRICE_ASSET_BATCH);
    const pending = new Set(batch);
    let cursor: HistoricalPriceDbRow | undefined;
    while (pending.size > 0) {
      const query = supabase
        .from("eligible_market_prices")
        .select("id, asset_id, observed_at, price_usd::text")
        .in("asset_id", batch)
        .in("source", HISTORY_SOURCES)
        .eq("currency", "USD")
        .gte("observed_at", fromInclusive)
        .lt("observed_at", toExclusive)
        .order("observed_at", { ascending: false })
        .order("id", { ascending: false });
      if (cursor) query.or(priceCursorFilter(cursor, "lt"));
      const { data, error } = await query.limit(MONTHLY_PRICE_PAGE_SIZE);
      if (error || !data) throw new Error(error?.message ?? "Missing monthly price response");
      const rows = data as unknown as HistoricalPriceDbRow[];
      if (rows.length === 0) break;
      for (const { asset_id, observed_at, price_usd } of rows) {
        if (!pending.has(asset_id)) continue;
        const time = Date.parse(observed_at);
        const price = parseLedgerDecimal(price_usd);
        if (time >= fromMs && time < toMs && price !== null && price > 0n) {
          pending.delete(asset_id);
          values.set(asset_id, price_usd);
        }
      }
      if (pending.size === 0) break;
      cursor = nextPriceCursor(rows, cursor);
    }
  }
  return values;
}

export async function loadMonthlyCopClosingPrices(
  supabase: SupabaseClient,
  assets: ReadonlyMap<string, string>,
  { fromInclusive, toExclusive }: Omit<MonthlyPriceQuery, "assetIds">,
): Promise<Map<string, string>> {
  const from = fromInclusive.slice(0, 10);
  const until = toExclusive.slice(0, 10);
  const prices = new Map<string, string>();
  if (!assets.size) return prices;
  const { data, error } = await supabase.rpc("read_monthly_cop_closes", {
    p_pairs: Array.from(assets, ([asset_id, yahoo_symbol]) => ({ asset_id, yahoo_symbol })),
    p_from: from,
    p_until: until,
  });
  if (error) throw new Error(error.message);
  const [{ result }] = z.tuple([z.object({ result: z.unknown() })]).parse(data);
  const rows = readCompleteRows(result, z.object({
    asset_id: z.guid(), yahoo_symbol: z.string(), quote_date: z.string(), price_usd: z.string(),
  }), (row) => row.asset_id);
  for (const { asset_id, quote_date, yahoo_symbol, price_usd } of rows) {
    const price = parseLedgerDecimal(price_usd);
    if (yahoo_symbol === assets.get(asset_id) && isCivilDate(quote_date) &&
        quote_date >= from && quote_date < until && price !== null && price > 0n) {
      prices.set(asset_id, price_usd);
    }
  }
  return prices;
}

const loadPortfolioRows = cache(loadTradesAndAssets);

const withCurrentPrices = cache(async (
  portfolioId: string,
  supabase: SupabaseClient,
  { assetIds, ...portfolio }: Awaited<ReturnType<typeof loadTradesAndAssets>>,
): Promise<CurrentDashboardData> => {
  const ledgerPrices = await loadLatestMarketPrices(assetIds, supabase);
  return {
    ...portfolio,
    latestMarketPrices: toSnapshotMarketPrices(ledgerPrices),
    ledgerPrices,
    portfolioId,
    ledgerTradesComplete: true,
  };
});

export async function loadCurrentDashboardData(portfolioId: string, supabase: SupabaseClient) {
  return withCurrentPrices(portfolioId, supabase, await loadPortfolioRows(portfolioId, supabase));
}

export const loadDashboardData = cache(
  async (
    portfolioId: string,
    supabase: SupabaseClient,
  ): Promise<DashboardDataWithLedger> => {
    const rows = await loadPortfolioRows(portfolioId, supabase);
    const firstTradeDate = rows.trades.reduce<string | null>((acc, trade) => {
      if (!acc || trade.trade_date < acc) return trade.trade_date;
      return acc;
    }, null);
    const today = new Date().toISOString().slice(0, 10);
    const [current, historicalPrices] = await Promise.all([
      withCurrentPrices(portfolioId, supabase, rows),
      firstTradeDate ? loadHistoricalPrices(rows.assetIds,
        new Date(Date.parse(firstTradeDate) - 7 * 86_400_000).toISOString(),
        new Date(Date.parse(today) + 86_400_000).toISOString(), supabase) : [],
    ]);
    return { ...current, historicalPrices };
  },
);
