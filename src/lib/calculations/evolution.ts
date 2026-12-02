import { buildPositionLedger, isCivilDate, parseLedgerDecimal, QUANTITY_SCALE, type LedgerTrade } from "./position-ledger";

export type EvolutionGranularity = "daily" | "monthly";
export type EvolutionPoint = { date: string; valueUsd: number };
export type EvolutionHistoricalPoint = { observedAt: string; priceUsd: number };
export type EvolutionCut = { date: string; quality: "market" | "estimated" | "unavailable"; partial: boolean };

export type EvolutionSeries = {
  points: EvolutionPoint[];
  cuts: EvolutionCut[];
  granularity: EvolutionGranularity;
  from: string;
  to: string;
  isEstimated: boolean;
};

export type EvolutionInputTrade = {
  id?: string;
  asset_id: string;
  broker_id?: string;
  trade_date: string;
  trade_type: "BUY" | "SELL" | "DIVIDEND" | "FEE" | "TRANSFER_IN" | "TRANSFER_OUT";
  quantity: number;
  price_usd: number;
  commission_usd: number;
  deleted_at: string | null;
};

export type BuildEvolutionOptions = {
  granularity?: EvolutionGranularity;
  from?: string;
  to?: string;
  today?: Date;
  historicalPricesByAsset?: Map<string, EvolutionHistoricalPoint[]>;
  latestPricesByAsset?: Map<string, EvolutionHistoricalPoint>;
  tradesComplete?: boolean;
};

export const UTC_DAY_MS = 86_400_000;
const HISTORY_MAX_DAYS = 7;
const dayKey = (ms: number) => new Date(ms).toISOString().slice(0, 10);

function monthEnd(date: string) {
  const end = new Date(Date.parse(date));
  end.setUTCDate(1);
  end.setUTCMonth(end.getUTCMonth() + 1, 0);
  return end.toISOString().slice(0, 10);
}

function cutoffDates(from: string, to: string, today: string, granularity: EvolutionGranularity) {
  const dates: string[] = [];
  if (from > to) return dates;
  if (granularity === "daily") {
    for (let ms = Date.parse(from); ms <= Date.parse(to); ms += UTC_DAY_MS) dates.push(dayKey(ms));
    return dates;
  }
  for (let end = monthEnd(from); end <= to; end = monthEnd(dayKey(Date.parse(end) + UTC_DAY_MS))) dates.push(end);
  if (to.slice(0, 7) === today.slice(0, 7) && dates.at(-1) !== to) dates.push(to);
  return dates;
}

function validPrice(price: number) {
  return Number.isFinite(price) && price > 0;
}

export function prepareHistoricalQuotes(points: readonly EvolutionHistoricalPoint[]) {
  return points.flatMap(({ observedAt, priceUsd }) => {
    const time = Date.parse(observedAt);
    return Number.isFinite(time) && validPrice(priceUsd) ? [{ time, priceUsd }] : [];
  }).sort((a, b) => a.time - b.time);
}

export function quoteAtCutoff(prices: ReturnType<typeof prepareHistoricalQuotes>, date: string, lastInstant = Infinity) {
  const day = Date.parse(date);
  const boundary = Math.min(day + UTC_DAY_MS - 1, lastInstant);
  let left = 0;
  let right = prices.length;
  while (left < right) {
    const mid = Math.floor((left + right) / 2);
    if (prices[mid].time <= boundary) left = mid + 1;
    else right = mid;
  }
  const quote = prices[left - 1];
  return quote && quote.time >= day - HISTORY_MAX_DAYS * UTC_DAY_MS ? quote : undefined;
}

export function buildPortfolioValueSeries(trades: readonly LedgerTrade[], options: BuildEvolutionOptions = {}): EvolutionSeries {
  const now = options.today ?? new Date();
  const today = dayKey(now.getTime());
  const granularity = options.granularity ?? "monthly";
  const active = trades.filter((trade) => trade.deleted_at === null);
  const sorted = active.filter((trade) => isCivilDate(trade.trade_date))
    .sort((a, b) => a.trade_date.localeCompare(b.trade_date) || a.id.localeCompare(b.id));
  const first = sorted[0]?.trade_date;
  const from = options.from ?? first ?? today;
  const to = options.to ?? today;
  const points: EvolutionPoint[] = [];
  const cuts: EvolutionCut[] = [];
  const response = { points, cuts, granularity, from, to, isEstimated: false };
  if (!first || !isCivilDate(from) || !isCivilDate(to)) return response;

  const history = new Map([...options.historicalPricesByAsset ?? []]
    .map(([id, observations]) => [id, prepareHistoricalQuotes(observations)]));
  const latest = new Map([...options.latestPricesByAsset ?? []]
    .map(([id, observation]) => [id, prepareHistoricalQuotes([observation])]));
  const fallback = new Map<string, number>();
  const seenPosition = new Set<string>();
  let applied = 0;
  let ledger: ReturnType<typeof buildPositionLedger> | undefined;

  for (const date of cutoffDates(from < first ? first : from, to < today ? to : today, today, granularity)) {
    const previous = applied;
    while (applied < sorted.length && sorted[applied].trade_date <= date) {
      const trade = sorted[applied++];
      const key = `${trade.asset_id}::${trade.broker_id}`;
      const price = parseLedgerDecimal(trade.price_usd);
      const startsPosition = trade.trade_type === "TRANSFER_IN" && !seenPosition.has(key);
      if (price !== null && price > 0n && (trade.trade_type === "BUY" || trade.trade_type === "SELL" ||
        (startsPosition && !fallback.has(trade.asset_id)))) {
        fallback.set(trade.asset_id, Number(price) / Number(QUANTITY_SCALE));
      }
      if (trade.trade_type === "BUY" || trade.trade_type === "TRANSFER_IN") seenPosition.add(key);
    }
    if (!ledger || applied !== previous) ledger = buildPositionLedger(sorted.slice(0, applied), [], []);
    const partial = granularity === "monthly" && date.slice(0, 7) === today.slice(0, 7);
    const cut: EvolutionCut = { date, quality: "market", partial };
    cuts.push(cut);
    if (options.tradesComplete === false || active.length !== sorted.length || ledger.portfolioIssue ||
      ledger.positions.some((position) => position.balance === null)) {
      cut.quality = "unavailable";
      continue;
    }

    let total = 0;
    for (const { assetId, balance } of ledger.positions) {
      if (!balance?.quantity) continue;
      const lastInstant = date === today ? now.getTime() : Infinity;
      const close = quoteAtCutoff(history.get(assetId) ?? [], date, lastInstant);
      const current = partial || date === today ? quoteAtCutoff(latest.get(assetId) ?? [], date, lastInstant) : undefined;
      const market = current && (!close || current.time > close.time) ? current : close;
      const price = market?.priceUsd ?? fallback.get(assetId);
      if (price === undefined) {
        cut.quality = "unavailable";
        break;
      }
      if (!market) cut.quality = "estimated";
      total += Number(balance.quantity) / Number(QUANTITY_SCALE) * price;
    }
    if (cut.quality !== "unavailable") {
      points.push({ date, valueUsd: Math.round(total * 100) / 100 });
      if (cut.quality === "estimated") response.isEstimated = true;
    }
  }
  return response;
}
