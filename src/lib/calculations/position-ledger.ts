import type { AssetMeta, BrokerMeta } from "@/lib/calculations/holdings";
import type { LedgerIssue } from "@/lib/validations/dashboard";

export type LedgerTrade = {
  id: string;
  asset_id: string;
  broker_id: string;
  trade_date: string;
  trade_type: string;
  quantity: string;
  price_usd: string;
  commission_usd: string;
  deleted_at: string | null;
};

export type LedgerAsset = AssetMeta & { exchange?: string | null; currency?: string | null; yahoo_symbol?: string | null };
export type LedgerPrice = { asset_id: string; price_usd: string; observed_at: string; delayed_until: string | null };
export type LedgerBalance = { quantity: bigint; cost: bigint; realized: bigint };
export type LedgerPosition = {
  assetId: string;
  brokerId: string;
  asset?: LedgerAsset;
  broker?: BrokerMeta;
} & ({ balance: LedgerBalance; issue?: undefined } | { balance: null; issue: LedgerIssue });

export const QUANTITY_SCALE = 10n ** 8n;
export const MONEY_SCALE = QUANTITY_SCALE ** 3n;
const compare = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0;
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const inputDecimal = /^\d{1,12}(?:\.\d{1,8})?$/;
const tradeTypes = new Set(["BUY", "SELL", "TRANSFER_IN", "TRANSFER_OUT", "DIVIDEND", "FEE"]);

export function isCivilDate(value: string) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith("0000-")) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function parseLedgerDecimal(value: unknown) {
  if (typeof value !== "string" || !inputDecimal.test(value)) return null;
  const [whole, fraction = ""] = value.split(".");
  return BigInt(whole) * QUANTITY_SCALE + BigInt(fraction.padEnd(8, "0"));
}

function proportional(cost: bigint, removed: bigint, quantity: bigint) {
  if (!removed) return 0n;
  return (cost * removed + quantity / 2n) / quantity;
}

function applyPositionDay(position: LedgerPosition, rows: readonly LedgerTrade[], date: string): LedgerPosition {
  if (!position.balance) return position;
  let { quantity, cost, realized } = position.balance;
  let added = 0n, removed = 0n, sold = 0n, costAdded = 0n, proceeds = 0n, separateFees = 0n;
  for (const row of rows) {
    const q = parseLedgerDecimal(row.quantity);
    const price = parseLedgerDecimal(row.price_usd);
    const commission = parseLedgerDecimal(row.commission_usd);
    if (!uuid.test(row.id) || !tradeTypes.has(row.trade_type) ||
      q === null || price === null || commission === null || (row.trade_type === "FEE" ? q !== 0n : q === 0n)) {
      return { ...position, balance: null, issue: { code: "INVALID_TRADE", tradeDate: date } };
    }
    const gross = q * price * QUANTITY_SCALE;
    const fee = commission * (MONEY_SCALE / QUANTITY_SCALE);
    switch (row.trade_type) {
      case "BUY": added += q; costAdded += gross + fee; break;
      case "TRANSFER_IN": added += q; costAdded += gross; break;
      case "SELL": sold += q; removed += q; proceeds += gross - fee; break;
      case "TRANSFER_OUT": removed += q; break;
      case "DIVIDEND": realized += gross; break;
      case "FEE": separateFees += fee; break;
    }
  }
  if (removed > quantity + added) {
    return { ...position, balance: null, issue: { code: "INSUFFICIENT_QUANTITY", tradeDate: date } };
  }
  if ((added > 0n && removed > 0n) || (separateFees > 0n && (removed > 0n || (added > 0n && quantity === 0n)))) {
    return { ...position, balance: null, issue: { code: "AMBIGUOUS_DAY_ORDER", tradeDate: date } };
  }
  if (quantity > 0n) costAdded += separateFees;
  else realized -= separateFees;
  const removedCost = proportional(cost, removed, quantity);
  const soldCost = sold === removed ? removedCost : proportional(cost, sold, quantity);
  quantity += added - removed;
  cost += costAdded - removedCost;
  realized += proceeds - soldCost;
  return { ...position, balance: { quantity, cost, realized } };
}

export function createPositionLedgerCursor(
  trades: readonly LedgerTrade[], assets: readonly LedgerAsset[] = [], brokers: readonly BrokerMeta[] = [],
) {
  const assetById = new Map(assets.map((asset) => [asset.id, asset]));
  const brokerById = new Map(brokers.map((broker) => [broker.id, broker]));
  const datedTrades: LedgerTrade[] = [];
  const undated: LedgerTrade[] = [];
  for (const trade of trades) {
    if (trade.deleted_at !== null) continue;
    if (isCivilDate(trade.trade_date)) datedTrades.push(trade);
    else undated.push(trade);
  }
  datedTrades.sort((a, b) => compare(a.trade_date, b.trade_date) || String(a.id).localeCompare(String(b.id)));

  const byKey = new Map<string, LedgerPosition>();
  const firstById = new Map<string, { key: string; date: string | null }>();
  let portfolioIssue: LedgerIssue | undefined;

  function invalidate(key: string, date: string | null) {
    const position = byKey.get(key)!;
    if (position.issue && (position.issue.tradeDate ?? "") < (date ?? "")) return;
    byKey.set(key, { ...position, balance: null, issue: { code: "INVALID_TRADE", tradeDate: date } });
  }

  function applyDay(rows: readonly LedgerTrade[], date: string | null) {
    const groups = new Map<string, LedgerTrade[]>();
    for (const row of rows) {
      if (!uuid.test(row.asset_id) || !uuid.test(row.broker_id)) {
        portfolioIssue = { code: "INVALID_TRADE", tradeDate: null };
        continue;
      }
      const assetId = row.asset_id.toLowerCase();
      const brokerId = row.broker_id.toLowerCase();
      const key = `${assetId}::${brokerId}`;
      if (!byKey.has(key)) {
        byKey.set(key, {
          assetId, brokerId, asset: assetById.get(assetId), broker: brokerById.get(brokerId),
          balance: { quantity: 0n, cost: 0n, realized: 0n },
        });
      }
      if (date === null) invalidate(key, null);
      if (uuid.test(row.id)) {
        const id = row.id.toLowerCase();
        const first = firstById.get(id);
        // Un duplicado posterior invalida ambas posiciones desde este corte, sin alterar los ya emitidos.
        if (first) {
          invalidate(first.key, first.date);
          invalidate(key, date);
        } else firstById.set(id, { key, date });
      }
      const group = groups.get(key);
      if (group) group.push(row);
      else groups.set(key, [row]);
    }
    if (date === null) return;
    for (const [key, group] of groups) {
      byKey.set(key, applyPositionDay(byKey.get(key)!, group, date));
    }
  }

  if (undated.length) applyDay(undated, null);
  let index = 0;
  let keys: string[] = [];
  let positions: LedgerPosition[] = [];
  let lastCut = "";
  function advanceThrough(date: string) {
    if (date < lastCut) throw new RangeError("Los cortes deben avanzar en orden cronológico");
    lastCut = date;
    const previous = index;
    while (index < datedTrades.length && datedTrades[index].trade_date <= date) {
      const start = index;
      const day = datedTrades[index].trade_date;
      do { index++; } while (index < datedTrades.length && datedTrades[index].trade_date === day);
      applyDay(datedTrades.slice(start, index), day);
    }
    if (index !== previous || keys.length !== byKey.size) {
      if (keys.length !== byKey.size) keys = [...byKey.keys()].sort(compare);
      positions = keys.map((key) => byKey.get(key)!);
    }
    return { positions, portfolioIssue, hasActiveTrades: index > 0 || undated.length > 0 };
  }

  return { datedTrades: datedTrades as readonly LedgerTrade[], hasInvalidDates: undated.length > 0, advanceThrough };
}

export function buildPositionLedger(trades: readonly LedgerTrade[], assets: readonly LedgerAsset[], brokers: readonly BrokerMeta[]) {
  return createPositionLedgerCursor(trades, assets, brokers).advanceThrough("9999-12-31");
}
