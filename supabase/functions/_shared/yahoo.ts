// supabase/functions/_shared/yahoo.ts
//
// Small Deno-compatible wrapper around Yahoo Finance's unofficial
// /v8/finance/chart endpoint. Returns the latest regular-market price
// for a single symbol. The Deno runtime provides a global `fetch`,
// matching the Node 20+ behaviour the Next.js side relies on.

const DEFAULT_BASE_URL = "https://query1.finance.yahoo.com";
const DEFAULT_USER_AGENT = "investment-tracker/0.1 (market-data-sync)";

export type FetchedQuote = {
  symbol: string;
  priceUsd: number;
  currency: string;
  observedAt: string;
  delayedUntil: string | null;
  previousClose?: number;
};

export type YahooProviderErrorCode = "TRANSIENT" | "PERMANENT" | "RATE_LIMITED" | "NOT_FOUND";

export type YahooProviderError = {
  code: YahooProviderErrorCode;
  message: string;
};

export type YahooProviderResult =
  | { ok: true; value: FetchedQuote }
  | { ok: false; error: YahooProviderError };

type ChartResponse = {
  chart?: {
    result?: Array<{
      meta?: {
        symbol?: string;
        regularMarketPrice?: number | null;
        delayedPrice?: number | null;
        previousClose?: number | null;
        chartPreviousClose?: number | null;
        currency?: string;
        regularMarketTime?: number;
      };
      indicators?: {
        adjclose?: Array<{ adjclose?: Array<number | null> }>;
      };
    }>;
    error?: { code?: string; description?: string } | null;
  };
};

const denoEnv = (globalThis as typeof globalThis & { Deno?: { env: { get(name: string): string | undefined } } }).Deno?.env;

export function getYahooBaseUrl(): string {
  return denoEnv?.get("MARKET_DATA_YAHOO_BASE_URL") ?? DEFAULT_BASE_URL;
}

export function getUserAgent(): string {
  return denoEnv?.get("MARKET_DATA_USER_AGENT") ?? DEFAULT_USER_AGENT;
}

export function parseChartResponse(symbol: string, json: unknown): YahooProviderResult {
  const data = json as ChartResponse | null;
  const result = data?.chart?.result?.[0];
  const meta = result?.meta;
  if (!meta) {
    return { ok: false, error: { code: "PERMANENT", message: "Yahoo: no meta in chart response" } };
  }
  const price =
    typeof meta.regularMarketPrice === "number" && Number.isFinite(meta.regularMarketPrice)
      ? meta.regularMarketPrice
      : typeof meta.delayedPrice === "number" && Number.isFinite(meta.delayedPrice)
        ? meta.delayedPrice
        : typeof meta.previousClose === "number" && Number.isFinite(meta.previousClose)
          ? meta.previousClose
          : null;
  if (price === null || price <= 0) {
    return {
      ok: false,
      error: { code: "PERMANENT", message: "Yahoo: no usable price in chart response" },
    };
  }
  // The quote endpoint requests exactly one session, so chartPreviousClose
  // refers to the close before that session, including after a market holiday.
  const previousClose = meta.previousClose ?? meta.chartPreviousClose;
  const comparable = typeof previousClose === "number" && Number.isFinite(previousClose) && previousClose > 0
    && meta.symbol?.toUpperCase() === symbol.toUpperCase()
    && (meta.currency === "USD" || meta.currency === "COP")
    && typeof meta.regularMarketTime === "number" && meta.regularMarketTime > 0
    && typeof meta.regularMarketPrice === "number" && meta.regularMarketPrice === price;
  const observedAt = typeof meta.regularMarketTime === "number"
    ? new Date(meta.regularMarketTime * 1000).toISOString()
    : new Date().toISOString();
  return {
    ok: true,
    value: {
      symbol: meta.symbol ?? symbol,
      priceUsd: price,
      currency: meta.currency ?? "USD",
      observedAt,
      delayedUntil: null,
      ...(comparable ? { previousClose } : {}),
    },
  };
}

export async function fetchYahooQuote(symbol: string): Promise<YahooProviderResult> {
  const url = `${getYahooBaseUrl()}/v8/finance/chart/${encodeURIComponent(symbol)}?interval=1d&range=1d`;
  const response = await fetch(url, {
    headers: {
      "User-Agent": getUserAgent(),
      Accept: "application/json",
    },
  });
  if (response.status === 404) {
    return { ok: false, error: { code: "NOT_FOUND", message: `Yahoo: 404 for ${symbol}` } };
  }
  if (response.status === 429) {
    return { ok: false, error: { code: "RATE_LIMITED", message: `Yahoo: 429 for ${symbol}` } };
  }
  if (response.status >= 500) {
    return { ok: false, error: { code: "TRANSIENT", message: `Yahoo: ${response.status} for ${symbol}` } };
  }
  if (!response.ok) {
    return { ok: false, error: { code: "PERMANENT", message: `Yahoo: ${response.status} for ${symbol}` } };
  }
  let json: unknown;
  try {
    json = await response.json();
  } catch {
    return { ok: false, error: { code: "PERMANENT", message: `Yahoo: invalid JSON for ${symbol}` } };
  }
  return parseChartResponse(symbol, json);
}

export type YahooHistoryPoint = {
  observedAt: string;
  price: number;
  currency: "USD" | "COP";
};

export type YahooHistoryResult =
  | { ok: true; value: YahooHistoryPoint[] }
  | { ok: false; error: YahooProviderError };

type YahooAdjustedHistoryResult =
  | { ok: true; value: { symbol: string | undefined; currency: string | undefined; points: HistoryPoint[] } }
  | { ok: false; error: YahooProviderError };

const JSON_NUMBER_SOURCE = Symbol("json-number-source");
type HistoryNumber = number | { numeric: number; [JSON_NUMBER_SOURCE]: string };
type HistoryPoint = { observedAt: string; price: number; exactClose?: string };

type ChartHistoryResponse = {
  chart?: {
    result?: Array<{
      meta?: { symbol?: string; currency?: string };
      timestamp?: HistoryNumber[];
      indicators?: {
        adjclose?: Array<{ adjclose?: Array<HistoryNumber | null> }>;
        quote?: Array<{ close?: Array<HistoryNumber | null> }>;
      };
    }>;
    error?: { code?: string; description?: string } | null;
  };
};

export function parseChartHistoryResponse(symbol: string, json: unknown): YahooHistoryResult {
  const result = (json as ChartHistoryResponse | null)?.chart?.result?.[0];
  if (result?.meta?.symbol !== symbol) {
    return { ok: false, error: { code: "PERMANENT", message: `Yahoo: no confirmó el símbolo histórico ${symbol}` } };
  }
  const currency = result?.meta?.currency;
  if (currency !== "USD" && currency !== "COP") {
    return { ok: false, error: { code: "PERMANENT", message: `Yahoo: moneda histórica no compatible para ${symbol}` } };
  }
  const parsed = parseHistoryPoints(symbol, result?.timestamp, result?.indicators?.quote?.[0]?.close);
  if (!parsed.ok) return parsed;
  return { ok: true, value: parsed.value.map(({ observedAt, price }) => ({ observedAt, price, currency })) };
}

function parseAdjustedHistory(symbol: string, json: unknown): YahooAdjustedHistoryResult {
  const result = (json as ChartHistoryResponse | null)?.chart?.result?.[0];
  const parsed = parseHistoryPoints(symbol, result?.timestamp, result?.indicators?.adjclose?.[0]?.adjclose);
  if (!parsed.ok) return parsed;
  return { ok: true, value: { symbol: result?.meta?.symbol, currency: result?.meta?.currency, points: parsed.value } };
}

function parseHistoryPoints(symbol: string, timestamps?: HistoryNumber[], closes?: Array<HistoryNumber | null>):
  { ok: true; value: HistoryPoint[] } | { ok: false; error: YahooProviderError } {
  if (!Array.isArray(timestamps) || !Array.isArray(closes) || timestamps.length === 0 || closes.length !== timestamps.length) {
    return { ok: false, error: { code: "PERMANENT", message: `Yahoo: missing history series for ${symbol}` } };
  }
  const points: HistoryPoint[] = [];
  for (let i = 0; i < timestamps.length; i += 1) {
    const timestamp = timestamps[i];
    const ts = typeof timestamp === "object" && timestamp !== null && JSON_NUMBER_SOURCE in timestamp ? timestamp.numeric : timestamp;
    const close = closes[i];
    const original = typeof close === "object" && close !== null && JSON_NUMBER_SOURCE in close ? close : undefined;
    const value = original?.numeric ?? close;
    if (typeof ts !== "number" || !Number.isFinite(ts)) continue;
    if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) continue;
    const date = new Date(ts * 1000);
    if (!Number.isFinite(date.getTime())) continue;
    points.push({
      observedAt: date.toISOString(),
      price: value,
      exactClose: original?.[JSON_NUMBER_SOURCE],
    });
  }
  if (points.length === 0) {
    return { ok: false, error: { code: "PERMANENT", message: `Yahoo: no numeric history points for ${symbol}` } };
  }
  return { ok: true, value: points };
}

export async function fetchYahooHistory(
  symbol: string,
  range: string = "2y",
  interval: string = "1d",
): Promise<YahooHistoryResult> {
  const chart = await fetchChartHistory(symbol, range, interval);
  return chart.ok ? parseChartHistoryResponse(symbol, chart.value) : chart;
}

export async function fetchYahooHistoryForAsset(
  symbol: string,
  range = "2y",
  interval = "1d",
): Promise<{ verified: YahooHistoryResult; adjusted: YahooAdjustedHistoryResult }> {
  const chart = await fetchChartHistory(symbol, range, interval, AbortSignal.timeout(10_000));
  return chart.ok ? {
    verified: parseChartHistoryResponse(symbol, chart.value),
    adjusted: parseAdjustedHistory(symbol, chart.value),
  } : { verified: chart, adjusted: chart };
}

async function fetchChartHistory(
  symbol: string, range: string, interval: string, signal?: AbortSignal,
): Promise<{ ok: true; value: unknown } | { ok: false; error: YahooProviderError }> {
  const url =
    `${getYahooBaseUrl()}/v8/finance/chart/${encodeURIComponent(symbol)}` +
    `?interval=${encodeURIComponent(interval)}&range=${encodeURIComponent(range)}`;
  const response = await fetch(url, {
    signal,
    headers: {
      "User-Agent": getUserAgent(),
      Accept: "application/json",
    },
  });
  if (response.status === 404) {
    return { ok: false, error: { code: "NOT_FOUND", message: `Yahoo: 404 for ${symbol}` } };
  }
  if (response.status === 429) {
    return { ok: false, error: { code: "RATE_LIMITED", message: `Yahoo: 429 for ${symbol}` } };
  }
  if (response.status >= 500) {
    return { ok: false, error: { code: "TRANSIENT", message: `Yahoo: ${response.status} for ${symbol}` } };
  }
  if (!response.ok) {
    return { ok: false, error: { code: "PERMANENT", message: `Yahoo: ${response.status} for ${symbol}` } };
  }
  let json: unknown;
  try {
    if (signal) {
      json = JSON.parse(await response.text(), function (this: unknown, _key, value: unknown, context?: { source?: string }) {
        // Conservar el literal decimal para COP y el número para los consumidores existentes.
        return Array.isArray(this) && typeof value === "number" && context?.source
          ? { numeric: value, [JSON_NUMBER_SOURCE]: context.source } : value;
      });
    } else {
      json = await response.json();
    }
  } catch {
    return { ok: false, error: { code: "PERMANENT", message: `Yahoo: invalid JSON for ${symbol}` } };
  }
  return { ok: true, value: json };
}
