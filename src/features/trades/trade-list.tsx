"use client";

import { memo } from "react";
import { Pencil, Trash2 } from "lucide-react";

import { getTradeLabels } from "@/lib/i18n/trades";
import { cn } from "@/lib/utils";
import type { TradeDTO } from "@/lib/validations/trades";

const labels = getTradeLabels();

const typeBadgeClasses: Record<TradeDTO["trade_type"], string> = {
  BUY: "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300",
  SELL: "bg-red-100 text-red-700 dark:bg-red-950/50 dark:text-red-300",
  DIVIDEND: "bg-blue-100 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300",
  FEE: "bg-amber-100 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300",
  TRANSFER_IN: "bg-cyan-100 text-cyan-700 dark:bg-cyan-950/50 dark:text-cyan-300",
  TRANSFER_OUT: "bg-orange-100 text-orange-700 dark:bg-orange-950/50 dark:text-orange-300",
};

const currencyFormatter = new Intl.NumberFormat("es-CO", {
  style: "currency",
  currency: "USD",
  currencyDisplay: "code",
});
const quantityFormatter = new Intl.NumberFormat("es-CO", { maximumFractionDigits: 8 });

const dateFormatter = new Intl.DateTimeFormat("es", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

interface TradeRowProps {
  trade: TradeDTO;
  onEdit: (id: string) => void;
  onDelete: (id: string) => void;
  canWrite: boolean;
  selected?: boolean;
  onSelect?: (id: string, checked: boolean) => void;
}

function TradeRowImpl({ trade, onEdit, onDelete, canWrite, selected, onSelect }: TradeRowProps) {
  const dateFormatted = dateFormatter.format(new Date(trade.trade_date));
  const totalUsd = Number(trade.total_invested_usd);
  const totalClass = totalUsd >= 0 ? "text-text-primary" : "text-loss";

  return (
    <article
      className="grid min-w-0 gap-3 border-b border-border-subtle px-3.5 py-3 last:border-b-0 sm:px-5 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1.6fr)_auto] lg:items-center lg:gap-5"
    >
      <div className="flex min-w-0 flex-wrap items-start justify-between gap-x-3 gap-y-2 lg:flex-col">
        <div className="flex min-w-0 items-center gap-2">
          {onSelect && (
            <label className="grid size-9 shrink-0 cursor-pointer place-items-center rounded-lg hover:bg-surface-muted pointer-coarse:size-11">
              <input
                type="checkbox"
                aria-label={labels.selectTrade(trade.ticker ?? labels.referenceUnavailable)}
                checked={selected ?? false}
                onChange={(e) => onSelect(trade.id, e.target.checked)}
                className="size-4 accent-action-primary"
              />
            </label>
          )}
          <div className="min-w-0 flex-1">
            <p className="wrap-anywhere text-base font-semibold text-text-primary">
              {trade.ticker ?? "—"}
            </p>
            {trade.asset_name && trade.asset_name !== trade.ticker && (
              <p className="wrap-anywhere text-xs text-text-muted">
                {trade.asset_name}
              </p>
            )}
          </div>
        </div>
        <div className="flex min-w-0 flex-wrap items-center gap-2 text-xs text-text-muted">
          <span className={cn("rounded-md px-2 py-0.5 font-semibold", typeBadgeClasses[trade.trade_type])}>
            {labels[trade.trade_type]}
          </span>
          <time dateTime={trade.trade_date}>{dateFormatted}</time>
          {trade.broker_name && (
            <span className="wrap-anywhere font-medium text-text-secondary">
              {trade.broker_name}
            </span>
          )}
        </div>
      </div>

      <dl className="grid grid-cols-2 gap-x-3 gap-y-2.5 rounded-lg bg-surface-soft px-3 py-2.5 text-sm tabular-nums sm:grid-cols-[1fr_1fr_1.3fr] lg:bg-transparent lg:px-0">
        <div className="min-w-0">
          <dt className="text-xs text-text-muted">{labels.quantity}</dt>
          <dd className="wrap-anywhere font-semibold text-text-primary">{quantityFormatter.format(trade.quantity)}</dd>
        </div>
        <div className="min-w-0">
          <dt className="text-xs text-text-muted">{labels.price}</dt>
          <dd className="wrap-anywhere font-semibold text-text-primary">
            {currencyFormatter.format(Number(trade.price_usd))}
          </dd>
        </div>
        <div className="col-span-2 flex min-w-0 flex-wrap items-baseline justify-between gap-x-2 gap-y-1 border-t border-border-subtle pt-2.5 sm:col-span-1 sm:block sm:border-0 sm:pt-0">
          <dt className="text-xs font-medium text-text-secondary">{labels.total}</dt>
          <dd className={cn("font-semibold sm:wrap-anywhere", totalClass)}>
            {currencyFormatter.format(Math.abs(totalUsd))}
          </dd>
        </div>
      </dl>

      {canWrite && (
        <div className="flex flex-wrap justify-end gap-1.5">
          <button
            type="button"
            onClick={() => onEdit(trade.id)}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2.5 text-sm font-medium text-accent hover:bg-accent-soft"
          >
            <Pencil className="size-3.5" aria-hidden="true" />
            {labels.edit}
          </button>
          <button
            type="button"
            onClick={() => onDelete(trade.id)}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2.5 text-sm font-medium text-loss hover:bg-red-50 dark:hover:bg-red-950/30"
          >
            <Trash2 className="size-3.5" aria-hidden="true" />
            {labels.delete}
          </button>
        </div>
      )}
    </article>
  );
}

const areTradeRowsEqual = (prev: TradeRowProps, next: TradeRowProps) =>
  prev.trade === next.trade &&
  prev.onEdit === next.onEdit &&
  prev.onDelete === next.onDelete &&
  prev.canWrite === next.canWrite &&
  prev.selected === next.selected &&
  prev.onSelect === next.onSelect;

export const TradeRow = memo(TradeRowImpl, areTradeRowsEqual);

interface TradeListProps {
  trades: TradeDTO[];
  onEdit: (id: string) => void;
  onDelete: (id: string) => void;
  canWrite: boolean;
  selectedIds?: Set<string>;
  onSelect?: (id: string, checked: boolean) => void;
}

export function TradeList({ trades, onEdit, onDelete, canWrite, selectedIds, onSelect }: TradeListProps) {
  if (trades.length === 0) {
    return (
      <div className="app-panel p-6 sm:p-8">
        <p className="text-lg font-semibold text-text-primary">
          {labels.noTrades}
        </p>
        <p className="mt-2 text-sm text-text-secondary">
          {labels.noTradesDescription}
        </p>
      </div>
    );
  }

  return (
    <div className="app-panel">
      {trades.map((trade) => (
        <TradeRow
          key={trade.id}
          trade={trade}
          onEdit={onEdit}
          onDelete={onDelete}
          canWrite={canWrite}
          selected={selectedIds?.has(trade.id)}
          onSelect={onSelect}
        />
      ))}
    </div>
  );
}
