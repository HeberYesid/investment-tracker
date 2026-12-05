import { parseLedgerDecimal, type LedgerPosition } from "@/lib/calculations/position-ledger";
import type { DashboardDataWithLedger } from "@/lib/dashboard/loader";
import type { DailyPriceMoves } from "@/lib/validations/dashboard";

export function dailyPriceMoves(positions: readonly LedgerPosition[], quotes: DashboardDataWithLedger["ledgerPrices"], now: Date): DailyPriceMoves {
  const held = new Map<string, string>();
  for (const p of positions) {
    if (p.asset && p.balance && p.balance.quantity > 0n) held.set(p.assetId, p.asset.ticker);
  }
  const result: DailyPriceMoves = { tracked: held.size, evaluated: 0, alerts: [] };
  for (const q of quotes) {
    const ticker = held.get(q.asset_id);
    const age = now.getTime() - Date.parse(q.observed_at);
    if (!ticker || q.source !== "YAHOO" || !Number.isFinite(age) || age < 0 || age >= 86_400_000
      || (q.delayed_until && Date.parse(q.delayed_until) > now.getTime())
      || (q.currency !== "USD" && q.currency !== "COP") || !q.price || !q.previous_close) continue;
    const current = parseLedgerDecimal(q.price);
    const previous = parseLedgerDecimal(q.previous_close);
    if (!previous || !current) continue;
    result.evaluated++;
    const change = (current - previous) * 100n;
    if (change > -5n * previous && change < 5n * previous) continue;
    result.alerts.push({ assetId: q.asset_id, ticker, currency: q.currency, price: q.price,
      previousClose: q.previous_close, percent: Number(change) / Number(previous), observedAt: q.observed_at });
  }
  result.alerts.sort((a, b) => Math.abs(b.percent) - Math.abs(a.percent) || a.ticker.localeCompare(b.ticker));
  return result;
}
