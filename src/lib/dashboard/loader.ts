import { cache } from "react";
import { cacheLife, cacheTag } from "next/cache";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { AssetMeta, BrokerMeta, DashboardTrade } from "@/lib/calculations/holdings";
import { isCivilDate, parseLedgerDecimal, type LedgerAsset, type LedgerPrice, type LedgerTrade } from "@/lib/calculations/position-ledger";
import type { MarketPriceRow } from "@/lib/calculations/pricing";
import { createServiceSupabaseClient } from "@/lib/supabase/server";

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

type CachedLedgerPrice = LedgerPrice & { source?: string };
export type DashboardDataWithLedger = DashboardData & {
  assets: LedgerAsset[];
  ledgerTrades: LedgerTrade[];
  ledgerPrices: CachedLedgerPrice[];
  ledgerTradesComplete?: boolean;
};

type TradeRow = Omit<LedgerTrade, "trade_type"> & {
  trade_type: DashboardTrade["trade_type"];
  total_invested_usd: number;
  assets:
    | Omit<LedgerAsset, "id">
    | Array<Omit<LedgerAsset, "id">>
    | null;
  brokers:
    | { code: string; name: string }
    | Array<{ code: string; name: string }>
    | null;
};

function firstJoin<T>(value: T | T[] | null | undefined): T | null {
  if (value == null) return null;
  if (Array.isArray(value)) return value[0] ?? null;
  return value;
}

export const loadTradesAndAssets = async (
  portfolioId: string,
  supabase: SupabaseClient,
  verifyCompleteness = false,
): Promise<{
  trades: DashboardTrade[];
  ledgerTrades: LedgerTrade[];
  assets: LedgerAsset[];
  brokers: BrokerMeta[];
  assetIds: string[];
  ledgerTradesComplete?: boolean;
}> => {
  const assetColumns = `ticker, name, sector, country, exchange, currency${verifyCompleteness ? ", yahoo_symbol" : ""}`;
  const columns = `id, asset_id, broker_id, trade_type, trade_date, quantity::text, price_usd::text, commission_usd::text, total_invested_usd, deleted_at, assets(${assetColumns}), brokers(code, name)`;
  const rows: TradeRow[] = [];
  let complete = false;
  let expectedCount: number | null = null;
  let lastId: string | undefined;
  const pageSize = 500;
  for (;;) {
    const query = supabase.from("trades").select(columns, lastId ? undefined : { count: "exact" })
      .eq("portfolio_id", portfolioId).is("deleted_at", null).order("id");
    if (lastId) query.gt("id", lastId);
    const { data, error, count } = await query.limit(pageSize);
    if (error || !data) throw new Error(error?.message ?? "Missing trades response");
    if (!lastId) expectedCount = count;
    const page = data as unknown as TradeRow[];
    if (page.length === 0) {
      complete = expectedCount === rows.length;
      break;
    }
    rows.push(...page);
    if (rows.length >= (expectedCount ?? Infinity)) {
      complete = rows.length === expectedCount;
      break;
    }
    const cursor = page.at(-1)!.id;
    if (!PRICE_CURSOR_ID.test(cursor) || cursor === lastId) throw new Error("Invalid trades cursor");
    lastId = cursor;
  }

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
    const asset = firstJoin(row.assets);
    if (asset && !assetMap.has(row.asset_id)) {
      assetMap.set(row.asset_id, {
        id: row.asset_id,
        ticker: asset.ticker,
        name: asset.name,
        sector: asset.sector,
        country: asset.country,
        exchange: asset.exchange ?? null,
        currency: asset.currency ?? null,
        ...(verifyCompleteness ? { yahoo_symbol: asset.yahoo_symbol ?? null } : {}),
      });
    }
    const broker = firstJoin(row.brokers);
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
    ...(verifyCompleteness || !complete ? { ledgerTradesComplete: complete } : {}),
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
  const { data, error } = await supabase.rpc("get_latest_market_prices", {
    p_asset_ids: assetIds,
  }).select("asset_id, price_usd::text, observed_at, delayed_until, source");
  if (error) throw new Error(error.message);
  return (data ?? []) as unknown as CachedLedgerPrice[];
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
  const prices: HistoricalPriceRow[] = [];
  for (let start = 0; start < assetIds.length; start += MONTHLY_PRICE_ASSET_BATCH) {
    const batch = assetIds.slice(start, start + MONTHLY_PRICE_ASSET_BATCH);
    let cursor: HistoricalPriceDbRow | undefined;
    for (;;) {
      const query = supabase.from("eligible_market_prices").select("id, asset_id, price_usd::text, observed_at")
        .in("asset_id", batch).in("source", HISTORY_SOURCES)
        .gte("observed_at", from).lte("observed_at", to)
        .order("observed_at").order("id");
      if (cursor) query.or(priceCursorFilter(cursor, "gt"));
      const { data, error } = await query.limit(MONTHLY_PRICE_PAGE_SIZE);
      if (error || !data) throw new Error(error?.message ?? "Missing historical prices response");
      const page = data as unknown as HistoricalPriceDbRow[];
      if (page.length === 0) break;
      for (const { asset_id, price_usd, observed_at } of page) {
        prices.push({ asset_id, price_usd: Number(price_usd), observed_at });
      }
      cursor = nextPriceCursor(page, cursor);
    }
  }
  return prices;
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
  const entries = [...assets];
  const prices = new Map<string, string>();
  const batchSize = 8;
  for (let start = 0; start < entries.length; start += batchSize) {
    // La clave primaria resuelve cada símbolo sin paginar las cotizaciones de vínculos anteriores.
    await Promise.all(entries.slice(start, start + batchSize).map(async ([assetId, symbol]) => {
      const { data, error } = await supabase.from("monthly_cop_prices")
        .select("quote_date, yahoo_symbol, price_usd::text")
        .eq("asset_id", assetId)
        .eq("yahoo_symbol", symbol)
        .gte("quote_date", from)
        .lt("quote_date", until)
        .order("quote_date", { ascending: false })
        .limit(1);
      if (error || !data) throw new Error(error?.message ?? "Missing monthly COP price response");
      for (const { quote_date, yahoo_symbol, price_usd } of data as unknown as Array<{ quote_date: string; yahoo_symbol: string; price_usd: string }>) {
        const price = parseLedgerDecimal(price_usd);
        if (yahoo_symbol === symbol && isCivilDate(quote_date) && quote_date >= from && quote_date < until && price !== null && price > 0n) {
          prices.set(assetId, price_usd);
        }
      }
    }));
  }
  return prices;
}

export const loadDashboardData = cache(
  async (
    portfolioId: string,
    supabase: SupabaseClient,
    verifyCompleteness = false,
  ): Promise<DashboardDataWithLedger> => {
    const { trades, ledgerTrades, assets, brokers, assetIds, ledgerTradesComplete } = await loadTradesAndAssets(
      portfolioId,
      supabase,
      verifyCompleteness,
    );
    const firstTradeDate = trades.reduce<string | null>((acc, trade) => {
      if (!acc || trade.trade_date < acc) return trade.trade_date;
      return acc;
    }, null);
    const today = new Date().toISOString().slice(0, 10);
    const [ledgerPrices, historicalPrices] = await Promise.all([
      loadLatestMarketPrices(assetIds, supabase),
      firstTradeDate ? loadHistoricalPrices(assetIds,
        new Date(Date.parse(firstTradeDate) - 7 * 86_400_000).toISOString(), `${today}T23:59:59.999999Z`, supabase) : [],
    ]);
    return {
      trades,
      ledgerTrades,
      assets,
      brokers,
      latestMarketPrices: toSnapshotMarketPrices(ledgerPrices),
      ledgerPrices,
      historicalPrices,
      portfolioId,
      ledgerTradesComplete,
    };
  },
);
