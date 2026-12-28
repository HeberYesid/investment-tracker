import { isCivilDate, MONEY_SCALE, parseLedgerDecimal, QUANTITY_SCALE, type LedgerTrade } from "@/lib/calculations/position-ledger";
import type { AnnualMarketHistory } from "@/lib/market-data/annual-history";

export interface AnnualBenchmarkRow {
  year: number;
  start: string | null;
  end: string | null;
  partial: boolean;
  current: boolean;
  portfolio: number | null;
  sp500: number | null;
  nasdaq: number | null;
}

interface AnnualBenchmarkInput {
  trades: readonly LedgerTrade[];
  complete: boolean;
  firstRecordedDate: string;
  market: AnnualMarketHistory;
  marketKeysByAsset: ReadonlyMap<string, string>;
  asOf: Date;
}

const NEW_YORK_DATE = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" });
const DAY_MS = 86_400_000;
const USD_SCALE = MONEY_SCALE / QUANTITY_SCALE;
const ID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export function newYorkDate(value: Date): string {
  const parts = NEW_YORK_DATE.formatToParts(value);
  const part = (type: "year" | "month" | "day") => parts.find((item) => item.type === type)!.value;
  return `${part("year")}-${part("month")}-${part("day")}`;
}

function previousDay(date: string): string {
  return new Date(Date.parse(date) - DAY_MS).toISOString().slice(0, 10);
}

type Quantities = Map<string, bigint>;
interface Activity {
  asset: string;
  added: bigint;
  removed: bigint;
  fees: bigint;
  transfersIn: bigint;
  transfersOut: bigint;
  purchases: bigint;
  sales: bigint;
  dividends: bigint;
}

function dailyActivity(trades: readonly LedgerTrade[], seen: Set<string>): Map<string, Activity> | null {
  const groups = new Map<string, Activity>();
  for (const trade of trades) {
    const id = trade.id.toLowerCase();
    const asset = trade.asset_id.toLowerCase();
    if (!ID.test(id) || seen.has(id) || !ID.test(asset) || !ID.test(trade.broker_id)) return null;
    seen.add(id);
    const quantity = parseLedgerDecimal(trade.quantity);
    const price = parseLedgerDecimal(trade.price_usd);
    const fee = parseLedgerDecimal(trade.commission_usd);
    if (quantity === null || price === null || fee === null || (trade.trade_type === "FEE" ? quantity !== 0n : quantity === 0n)) return null;

    const key = `${asset}:${trade.broker_id.toLowerCase()}`;
    const group = groups.get(key) ?? { asset, added: 0n, removed: 0n, fees: 0n,
      transfersIn: 0n, transfersOut: 0n, purchases: 0n, sales: 0n, dividends: 0n };
    const gross = quantity * price * QUANTITY_SCALE;
    group.fees += fee * USD_SCALE;
    switch (trade.trade_type) {
      case "BUY": group.added += quantity; group.purchases += gross; break;
      case "SELL": group.removed += quantity; group.sales += gross; break;
      case "TRANSFER_IN": group.added += quantity; group.transfersIn += quantity; break;
      case "TRANSFER_OUT": group.removed += quantity; group.transfersOut += quantity; break;
      case "DIVIDEND": group.dividends += gross; break;
      case "FEE": break;
      default: return null;
    }
    groups.set(key, group);
  }
  return groups;
}

interface BookDay {
  date: string;
  positions: Quantities;
  activity: Activity[];
}

function reconstructBook(trades: readonly LedgerTrade[], through: string) {
  const byDate = new Map<string, LedgerTrade[]>();
  const seen = new Set<string>();
  const byBroker = new Map<string, bigint>();
  const days: BookDay[] = [];
  let invalidSince: string | null = null;
  let firstExposure: string | null = null;
  for (const trade of trades) {
    if (trade.deleted_at !== null) continue;
    if (!isCivilDate(trade.trade_date)) return { days, firstExposure, invalidSince: "0000-01-01" };
    if (trade.trade_date > through) continue;
    const daily = byDate.get(trade.trade_date) ?? [];
    daily.push(trade);
    byDate.set(trade.trade_date, daily);
  }

  let positions: Quantities = new Map();
  for (const date of [...byDate.keys()].sort((a, b) => a.localeCompare(b))) {
    const groups = dailyActivity(byDate.get(date)!, seen);
    if (!groups) { invalidSince = date; break; }
    positions = new Map(positions);
    for (const [key, group] of groups) {
      const before = byBroker.get(key) ?? 0n;
      if (group.removed > before) {
        invalidSince = date;
        break;
      }
      const delta = group.added - group.removed;
      byBroker.set(key, before + delta);
      const assetTotal = (positions.get(group.asset) ?? 0n) + delta;
      if (assetTotal) positions.set(group.asset, assetTotal);
      else positions.delete(group.asset);
    }
    if (invalidSince) break;
    if (positions.size) firstExposure ??= date;
    const activity = [...groups.values()].filter((group) => group.added || group.removed || group.dividends || group.fees);
    if (activity.length) days.push({ date, positions, activity });
  }
  return { days, firstExposure, invalidSince };
}

function bookIndex(days: BookDay[], date: string): number {
  let lo = 0;
  let hi = days.length;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (days[mid].date <= date) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

function closingPrice({ market, marketKeysByAsset }: AnnualBenchmarkInput, asset: string, date: string, internal: boolean): bigint | null {
  const key = marketKeysByAsset.get(asset);
  const instrument = key && market.assets.get(key);
  if (!instrument) return null;
  let priceDate = date;
  if (internal) {
    while (instrument.closedDates.has(priceDate)) priceDate = previousDay(priceDate);
  }
  const point = instrument.closes.get(priceDate);
  const price = parseLedgerDecimal(point?.value);
  if (price === null || price <= 0n) return null;
  if (instrument.currency === "USD") return price * QUANTITY_SCALE;
  const fx = parseLedgerDecimal(market.fx.get(date));
  return fx && fx > 0n ? price * USD_SCALE / fx : null;
}

function valuePositions(input: AnnualBenchmarkInput, positions: Quantities | undefined, date: string, internal: boolean): bigint | null {
  let value = 0n;
  for (const [asset, quantity] of positions ?? []) {
    const price = closingPrice(input, asset, date, internal);
    if (price === null) return null;
    value += quantity * price;
  }
  return value;
}

function capitalAndIncome(input: AnnualBenchmarkInput, day: BookDay, atCutoff: boolean) {
  let inflow = 0n;
  let outflow = 0n;
  let income = 0n;
  for (const group of day.activity) {
    if (group.transfersIn || group.transfersOut) {
      const price = closingPrice(input, group.asset, day.date, !atCutoff);
      if (price === null) return null;
      inflow += group.transfersIn * price;
      outflow += group.transfersOut * price;
    }
    inflow += group.purchases;
    outflow += group.sales;
    income += group.dividends - group.fees;
  }
  return { inflow, outflow, income };
}

function portfolioReturn(input: AnnualBenchmarkInput, book: ReturnType<typeof reconstructBook>, start: string, end: string): number | null {
  if (!input.complete || (book.invalidSince && book.invalidSince <= end)) return null;
  const from = bookIndex(book.days, start);
  const through = bookIndex(book.days, end);
  let positions = book.days[from - 1]?.positions;
  let value = valuePositions(input, positions, start, false);
  if (value === null) return null;
  let logFactor = 0;
  let totalLoss = false;
  let hasFactor = false;
  const chain = (numerator: bigint, denominator: bigint, isIdle: boolean) => {
    if (denominator === 0n) return isIdle;
    if (numerator < 0n) return false;
    if (numerator === 0n) totalLoss = true;
    else if (!totalLoss) {
      // log1p conserva cambios pequeños; el cociente directo evita que una caída casi total se redondee a −100 %.
      const base = Number(denominator);
      logFactor += numerator * 2n < denominator
        ? Math.log(Number(numerator) / base)
        : Math.log1p(Number(numerator - denominator) / base);
    }
    hasFactor = true;
    return true;
  };

  let last = start;
  for (const day of book.days.slice(from, through)) {
    const before = previousDay(day.date);
    if (before > last) {
      const prior = valuePositions(input, positions, before, true);
      if (prior === null || !chain(prior, value, !positions?.size)) return null;
      value = prior;
    }
    const atCutoff = day.date === end;
    const final = valuePositions(input, day.positions, day.date, !atCutoff);
    const cash = capitalAndIncome(input, day, atCutoff);
    if (final === null || !cash) return null;
    const { inflow, outflow, income } = cash;
    if (!chain(final + outflow + income, value + inflow, false)) return null;
    value = final;
    positions = day.positions;
    last = day.date;
  }
  if (last < end) {
    const final = valuePositions(input, positions, end, false);
    if (final === null || !chain(final, value, !positions?.size)) return null;
  }
  if (!hasFactor) return null;
  const result = totalLoss ? -1 : Math.expm1(logFactor);
  return Number.isFinite(result) ? result : null;
}

function indexReturn(levels: Map<string, string>, start: string, end: string): number | null {
  const first = parseLedgerDecimal(levels.get(start));
  const last = parseLedgerDecimal(levels.get(end));
  if (first === null || last === null || first <= 0n || last <= 0n) return null;
  return Number(last - first) / Number(first);
}

export function calculateAnnualBenchmark(input: AnnualBenchmarkInput): AnnualBenchmarkRow[] {
  const { firstRecordedDate, market, asOf } = input;
  const today = newYorkDate(asOf);
  const firstYear = Number(firstRecordedDate.slice(0, 4));
  const currentYear = Number(today.slice(0, 4));
  const book = reconstructBook(input.trades, today);
  const calendar = market.calendar;
  const sessions = calendar?.sessions.filter(({ date, closeAt }) => date <= today && date >= calendar.from && date <= calendar.to && Date.parse(closeAt) <= +asOf) ?? [];
  const ended = new Set(sessions.map(({ date }) => date));
  const lastVerifiedSession = (date: string): string | null => {
    if (!calendar || date > calendar.to) return null;
    while (date >= calendar.from && calendar.closedDates.has(date)) date = previousDay(date);
    return ended.has(date) ? date : null;
  };
  const lastInYear = (year: number) => {
    const last = lastVerifiedSession(`${year}-12-31`);
    return last?.startsWith(`${year}-`) ? last : null;
  };
  const latestCommon = sessions.findLast(({ date }) => {
    if (!date.startsWith(`${currentYear}-`) || !market.sp500.has(date) || !market.nasdaq.has(date) || !input.complete ||
      (book.invalidSince && book.invalidSince <= date)) return false;
    const day = book.days[bookIndex(book.days, date) - 1];
    if (valuePositions(input, day?.positions, date, false) === null) return false;
    return day?.date !== date || capitalAndIncome(input, day, true) !== null;
  })?.date ?? null;

  const rows: AnnualBenchmarkRow[] = [];
  for (let year = firstYear; year <= currentYear; year++) {
    const current = year === currentYear;
    let start = lastInYear(year - 1);
    let partial = false;
    const exposure = input.complete ? book.firstExposure : null;
    if (exposure?.startsWith(`${year}-`)) {
      const cutoff = lastVerifiedSession(previousDay(exposure));
      if (cutoff?.startsWith(`${year}-`)) { start = cutoff; partial = true; }
      else if (!cutoff) start = null;
    }
    const end = current ? latestCommon : lastInYear(year);
    const row: AnnualBenchmarkRow = { year, start, end, partial, current, portfolio: null, sp500: null, nasdaq: null };
    if (start && end && start < end) {
      row.portfolio = portfolioReturn(input, book, start, end);
      row.sp500 = indexReturn(market.sp500, start, end);
      row.nasdaq = indexReturn(market.nasdaq, start, end);
    }
    rows.push(row);
  }
  return rows;
}
