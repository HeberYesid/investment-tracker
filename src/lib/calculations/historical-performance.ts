import { prepareHistoricalQuotes, quoteAtCutoff, UTC_DAY_MS, type EvolutionPoint, type EvolutionSeries } from "./evolution";
import { isScheduledNyseClosure } from "./nyse-calendar";
import { parseLedgerDecimal, QUANTITY_SCALE, type LedgerTrade } from "./position-ledger";
import { computeAnnualReturnsFromSeries } from "./returns-aggregation";
import type { BenchmarkComparison, BenchmarkPeriod } from "@/lib/validations/dashboard";

const scale = Number(QUANTITY_SCALE);
const roundPct = (value: number) => Math.round(value * 10_000) / 100;

function dayFlows(trades: readonly LedgerTrade[]) {
  let capital = 0;
  let income = 0;
  const transfers = new Map<string, { quantity: bigint; missingPrice: boolean; capital: number; brokers: Set<string>; incoming: boolean; outgoing: boolean }>();
  for (const trade of trades) {
    const q = parseLedgerDecimal(trade.quantity);
    const p = parseLedgerDecimal(trade.price_usd);
    const fee = parseLedgerDecimal(trade.commission_usd);
    if (q === null || p === null || fee === null) return null;
    const gross = Number(q * p) / scale ** 2;
    income -= Number(fee) / scale;
    switch (trade.trade_type) {
      case "BUY":
      case "SELL":
        if (gross <= 0) return null;
        capital += trade.trade_type === "BUY" ? gross : -gross;
        break;
      case "TRANSFER_IN":
      case "TRANSFER_OUT": {
        const incoming = trade.trade_type === "TRANSFER_IN";
        const group = transfers.get(trade.asset_id) ?? { quantity: 0n, missingPrice: false, capital: 0, brokers: new Set<string>(), incoming: false, outgoing: false };
        group.quantity += incoming ? q : -q;
        group.capital += incoming ? gross : -gross;
        group.missingPrice ||= gross <= 0;
        group.incoming ||= incoming;
        group.outgoing ||= !incoming;
        group.brokers.add(trade.broker_id);
        transfers.set(trade.asset_id, group);
        break;
      }
      case "DIVIDEND": income += gross; break;
      case "FEE": break;
      default: return null;
    }
  }
  for (const group of transfers.values()) {
    if (group.missingPrice) return null;
    if (group.quantity === 0n && group.incoming && group.outgoing && group.brokers.size > 1) continue;
    capital += group.capital;
  }
  return { capital, income };
}

function groupFlows(trades: readonly LedgerTrade[]) {
  const byDay = new Map<string, LedgerTrade[]>();
  for (const trade of trades) {
    if (trade.deleted_at !== null) continue;
    const group = byDay.get(trade.trade_date);
    if (group) group.push(trade);
    else byDay.set(trade.trade_date, [trade]);
  }
  return [...byDay].sort(([a], [b]) => a.localeCompare(b)).map(([date, rows]) => ({ date, flow: dayFlows(rows) }));
}

function periodReturn(start: EvolutionPoint, end: EvolutionPoint, dates: ReturnType<typeof groupFlows>) {
  const endTime = Date.parse(end.date);
  const duration = endTime - Date.parse(start.date);
  if (!(duration > 0) || !(start.valueUsd > 0)) return null;
  let capital = 0;
  let income = 0;
  let base = start.valueUsd;
  for (const { date, flow } of dates) {
    if (date <= start.date) continue;
    if (date > end.date) break;
    if (!flow) return null;
    capital += flow.capital;
    income += flow.income;
    base += (endTime - Date.parse(date)) / duration * flow.capital;
  }
  if (!(base > 0)) return null;
  const result = (end.valueUsd - start.valueUsd - capital + income) / base;
  return Number.isFinite(result) && result >= -1 ? result : null;
}

export function calculatePeriodReturn(start: EvolutionPoint, end: EvolutionPoint, trades: readonly LedgerTrade[]) {
  return periodReturn(start, end, groupFlows(trades));
}

function benchmarkAtCutoff(quotes: ReturnType<typeof prepareHistoricalQuotes>, date: string, now: Date) {
  const quote = quoteAtCutoff(quotes, date, now.getTime());
  if (!quote) return undefined;
  const lastSession = Math.floor(quote.time / UTC_DAY_MS) * UTC_DAY_MS;
  for (let day = lastSession + UTC_DAY_MS; day <= Date.parse(date); day += UTC_DAY_MS) {
    if (!isScheduledNyseClosure(day)) return undefined;
  }
  return quote;
}

export function projectHistoricalPerformance(
  series: EvolutionSeries, trades: readonly LedgerTrade[], benchmarkPoints: ReadonlyArray<{ date: string; value: number }>, now: Date,
) {
  const flows = groupFlows(trades);
  const values = new Map(series.points.map((point) => [point.date, point]));
  const quotes = prepareHistoricalQuotes(benchmarkPoints.map(({ date, value }) => ({ observedAt: date, priceUsd: value })));
  const cuts = series.cuts.map(({ date, quality }) => ({ date, point: quality === "market" ? values.get(date) : undefined,
    benchmark: benchmarkAtCutoff(quotes, date, now) }));
  const periods = cuts.map((cut, i) => {
    const previous = cuts[i - 1];
    return previous?.point && cut.point ? periodReturn(previous.point, cut.point, flows) : null;
  });
  const datesToIndex = new Map(cuts.map(({ date }, index) => [date, index]));
  function linked(from: number, to: number) {
    if (from < 0 || to <= from) return null;
    let factor = 1;
    for (let i = from + 1; i <= to; i++) {
      const change = periods[i];
      if (change === null) return null;
      factor *= 1 + change;
    }
    return Number.isFinite(factor) ? factor : null;
  }
  function isCommon(index: number) {
    const cut = cuts[index];
    return cut?.point !== undefined && cut.benchmark !== undefined;
  }
  function commonPeriod(from: number, to: number): BenchmarkPeriod | null {
    const factor = linked(from, to);
    const start = cuts[from]?.benchmark;
    const end = cuts[to]?.benchmark;
    if (factor === null || !start || !end || start.time === end.time) return null;
    if (cuts.slice(from, to + 1).some((cut) => cut.benchmark === undefined)) return null;
    return { from: cuts[from].date, to: cuts[to].date, portfolio: roundPct(factor - 1),
      benchmark: roundPct(end.priceUsd / start.priceUsd - 1) };
  }

  const chartPoints: BenchmarkComparison["points"] = [];
  let first = -1;
  let last = -1;
  let portfolio = 100;
  for (let i = 0; i < cuts.length; i++) {
    const cut = cuts[i];
    if (first < 0) {
      if (!isCommon(i) || !(cut.point!.valueUsd > 0)) continue;
      first = i;
    } else {
      const change = periods[i];
      if (change === null || !isCommon(i)) {
        if (last > first) break;
        chartPoints.length = 0;
        first = -1;
        if (isCommon(i) && cut.point!.valueUsd > 0) {
          first = i;
          portfolio = 100;
        } else continue;
      } else portfolio *= 1 + change;
    }
    last = i;
    chartPoints.push({ date: cut.date, portfolio, benchmark: cut.benchmark!.priceUsd / cuts[first].benchmark!.priceUsd * 100 });
  }
  const summary = commonPeriod(first, last);
  const currentYear = now.getUTCFullYear();
  const years = [...new Set(cuts.map(({ date }) => Number(date.slice(0, 4))))].reverse();
  const annual = new Map<number, { from: number; to: number }>();
  const comparisonYears: BenchmarkComparison["years"] = [];
  for (const year of years) {
    const isYtd = year === currentYear;
    const yearStart = datesToIndex.get(`${year - 1}-12-31`) ?? -1;
    const firstOfYear = cuts.findIndex(({ date }) => date.startsWith(`${year}-`));
    const lastOfYear = cuts.findLastIndex(({ date }) => date.startsWith(`${year}-`));
    const finalCut = isYtd ? lastOfYear : datesToIndex.get(`${year}-12-31`) ?? -1;
    annual.set(year, { from: isYtd && yearStart === -1 ? firstOfYear : yearStart, to: finalCut });
    const firstCommon = isYtd && !isCommon(yearStart)
      ? cuts.findIndex(({ date, point, benchmark }) => date.startsWith(`${year}-`) && !!point && benchmark !== undefined)
      : yearStart;
    const lastCommon = isYtd
      ? cuts.findLastIndex(({ date, point, benchmark }) => date.startsWith(`${year}-`) && !!point && benchmark !== undefined)
      : finalCut;
    const comparison = commonPeriod(firstCommon, lastCommon);
    comparisonYears.push({ year, isYtd, from: comparison?.from ?? null, to: comparison?.to ?? null,
      portfolio: comparison?.portfolio ?? null, benchmark: comparison?.benchmark ?? null });
  }
  const annualRows = computeAnnualReturnsFromSeries(series.points).map((row) => {
    const range = annual.get(Number(row.key));
    const factor = range ? linked(range.from, range.to) : null;
    return { ...row, adjustedReturnPct: factor === null ? null : roundPct(factor - 1) };
  });
  const comparison: BenchmarkComparison = { points: summary ? chartPoints : [], summary, years: comparisonYears };
  return { comparison, annualRows };
}
