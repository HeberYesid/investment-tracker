import { isCivilDate, parseLedgerDecimal } from "@/lib/calculations/position-ledger";

type Currency = "USD" | "COP";
export interface HistoricalInstrument {
  symbol: string;
  exchange: string;
  currency: Currency;
}

export interface HistoryRange {
  from: string;
  to: string;
}

export interface ClosingSession {
  date: string;
  closeAt: string;
}

export interface SessionCalendar extends HistoryRange {
  sessions: ClosingSession[];
  closedDates: Set<string>;
}

export interface HistoricalQuote {
  value: string;
}

interface InstrumentCloses {
  closes: Map<string, HistoricalQuote>;
  closedDates: Set<string>;
  currency: Currency;
}

export interface AnnualMarketHistory {
  calendar: SessionCalendar | null;
  sp500: Map<string, string>;
  nasdaq: Map<string, string>;
  assets: Map<string, InstrumentCloses>;
  fx: Map<string, string>;
}

export type ReadPublicHistory = (
  query: HistoryRange & { assets: readonly HistoricalInstrument[] },
  signal: AbortSignal,
) => Promise<unknown>;

const HISTORY_TIMEOUT_MS = 4000;
const MAX_HISTORY_ROWS = 20_000;
const MAX_INSTRUMENTS = 100;
const MAX_RESPONSE_BYTES = 2_000_000;
const VERIFIED_SYMBOL = /^[A-Za-z0-9^][A-Za-z0-9.^=_-]{0,39}$/;
const VERIFIED_EXCHANGE = /^[A-Z0-9][A-Z0-9 -]{0,19}$/;
const UTC_INSTANT = /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(\.\d{3})?Z$/;

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? value as Record<string, unknown> : {};
}

function records(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value) && value.length <= MAX_HISTORY_ROWS ? value.map(record) : [];
}

function dateInRange(value: unknown, range: HistoryRange): value is string {
  return typeof value === "string" && isCivilDate(value) && value >= range.from && value <= range.to;
}

function validCloseAt(value: unknown, date: string): value is string {
  return typeof value === "string" && value.startsWith(date) && UTC_INSTANT.test(value) && Number.isFinite(Date.parse(value));
}

function positive(value: unknown): value is string {
  return (parseLedgerDecimal(value) ?? 0n) > 0n;
}

export function historicalInstrumentKey({ symbol, exchange, currency }: HistoricalInstrument): string {
  return `${symbol}:${exchange}:${currency}`;
}

export function localAnnualHistorySource(): ReadPublicHistory | undefined {
  const origin = process.env.ANNUAL_HISTORY_FIXTURE_ORIGIN;
  // La fuente sintética solo se habilita para el mismo backend local autorizado por el arnés.
  if (!origin || origin !== process.env.NEXT_PUBLIC_SUPABASE_URL || !/^http:\/\/127\.0\.0\.1:\d{1,5}$/.test(origin)) return;
  return async ({ from, to, assets }, signal) => {
    const url = new URL("/fixtures/annual-history", origin);
    url.searchParams.set("from", from);
    url.searchParams.set("to", to);
    for (const asset of assets) url.searchParams.append("asset", historicalInstrumentKey(asset));
    const response = await fetch(url, { signal, redirect: "error", cache: "no-store" });
    if (!response.ok || !response.body) return;
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let bytes = 0;
    let text = "";
    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) return JSON.parse(text + decoder.decode());
        bytes += value.byteLength;
        if (bytes > MAX_RESPONSE_BYTES) { await reader.cancel(); return; }
        text += decoder.decode(value, { stream: true });
      }
    } finally {
      reader.releaseLock();
    }
  };
}

function parseCalendar(value: unknown, range: HistoryRange): SessionCalendar | null {
  const { from, to, sessions, closedDates } = record(value);
  if (from !== range.from || to !== range.to) return null;
  const rows = records(sessions);
  if (!rows.length) return null;
  const calendar: ClosingSession[] = [];
  const seen = new Set<string>();
  for (const { date, closeAt } of rows) {
    if (!dateInRange(date, range) || !validCloseAt(closeAt, date) || seen.has(date)) return null;
    seen.add(date);
    calendar.push({ date, closeAt });
  }
  const closures = new Set<string>();
  if (Array.isArray(closedDates) && closedDates.length <= MAX_HISTORY_ROWS) {
    for (const date of closedDates) {
      if (!dateInRange(date, range) || seen.has(date)) return null;
      closures.add(date);
    }
  }
  return { ...range, sessions: calendar.sort((a, b) => a.date.localeCompare(b.date)), closedDates: closures };
}

function readPoints<T>(value: unknown, range: HistoryRange, parse: (row: Record<string, unknown>, date: string) => T | undefined): Map<string, T> {
  const points = new Map<string, T>();
  const seen = new Set<string>();
  for (const row of records(value)) {
    const { date } = row;
    if (!dateInRange(date, range)) continue;
    if (seen.has(date)) {
      points.delete(date);
      continue;
    }
    seen.add(date);
    const point = parse(row, date);
    if (point !== undefined) points.set(date, point);
  }
  return points;
}

function parseFx(value: unknown, range: HistoryRange): Map<string, string> {
  const fx = new Map<string, string>();
  const seen = new Set<string>();
  for (const { from, to, copPerUsd } of records(value)) {
    if (typeof from !== "string" || typeof to !== "string" || !isCivilDate(from) || !isCivilDate(to) || from > to) continue;
    // Una vigencia publicada no puede ocupar más de un año: acota payloads inconsistentes.
    if (Date.parse(to) - Date.parse(from) > 366 * 86_400_000) continue;
    const last = Date.parse(to < range.to ? to : range.to);
    for (let time = Date.parse(from > range.from ? from : range.from); time <= last; time += 86_400_000) {
      const date = new Date(time).toISOString().slice(0, 10);
      if (seen.has(date)) fx.delete(date);
      else if (positive(copPerUsd)) fx.set(date, copPerUsd);
      seen.add(date);
    }
  }
  return fx;
}

async function readPayload(source: ReadPublicHistory, query: Parameters<ReadPublicHistory>[0]): Promise<Record<string, unknown>> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const timeout = new Promise<null>((resolve) => {
      timer = setTimeout(() => {
        controller.abort();
        resolve(null);
      }, HISTORY_TIMEOUT_MS);
    });
    return record(await Promise.race([source(query, controller.signal), timeout]));
  } catch {
    return {};
  } finally {
    clearTimeout(timer);
  }
}

export async function readAnnualMarketHistory(
  range: HistoryRange,
  instruments: readonly HistoricalInstrument[],
  source?: ReadPublicHistory,
  asOf = new Date(),
): Promise<AnnualMarketHistory> {
  const unique = new Map<string, HistoricalInstrument>();
  for (const { symbol, exchange, currency } of instruments) {
    if (VERIFIED_SYMBOL.test(symbol) && VERIFIED_EXCHANGE.test(exchange) && (currency === "USD" || currency === "COP")) {
      unique.set(historicalInstrumentKey({ symbol, exchange, currency }), { symbol, exchange, currency });
    }
  }
  const assets = [...unique.values()].slice(0, MAX_INSTRUMENTS);
  const payload = source ? await readPayload(source, { ...range, assets }) : {};
  const calendar = parseCalendar(payload.calendar, range);
  const ended = new Set(calendar?.sessions.filter(({ closeAt }) => Date.parse(closeAt) <= +asOf).map(({ date }) => date));
  const series = records(payload.series);
  const index = (symbol: string) => {
    const matches = series.filter((row) => row.symbol === symbol && row.variant === "gross-total-return" && row.currency === "USD");
    return matches.length === 1 ? readPoints(matches[0].points, range, ({ value }, date) => ended.has(date) && positive(value) ? value : undefined) : new Map<string, string>();
  };
  const fx = parseFx(payload.fx, range);
  const assetCloses: AnnualMarketHistory["assets"] = new Map();
  for (const { symbol, exchange, currency } of assets) {
    const matches = series.filter((row) => row.symbol === symbol && row.exchange === exchange && row.currency === currency && row.variant === "close-excluding-dividends");
    if (matches.length !== 1) continue;
    const [match] = matches;
    const closes = readPoints(match.points, range, ({ value, quantityBasisVerified, closeAt }, date): HistoricalQuote | undefined => {
      if (!positive(value) || quantityBasisVerified !== true || !validCloseAt(closeAt, date) || Date.parse(closeAt) > +asOf) return;
      return { value };
    });
    const dates = match.closedDates;
    const closedDates = new Set(Array.isArray(dates) && dates.length <= MAX_HISTORY_ROWS ? dates.filter((day) => dateInRange(day, range)) : []);
    for (const date of closedDates) closes.delete(date);
    assetCloses.set(historicalInstrumentKey({ symbol, exchange, currency }), { currency, closes, closedDates });
  }
  return { calendar, sp500: index("^SP500TR"), nasdaq: index("XNDX"), assets: assetCloses, fx };
}
