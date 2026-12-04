"use client";

import { ChevronDown, ChevronUp, ListFilter } from "lucide-react";
import { useState } from "react";

import { DateInput } from "@/components/ui/date-input";
import { getTradeLabels } from "@/lib/i18n/trades";
import { BROKER_SEEDS } from "@/lib/reference/brokers";
import {
  TRADE_TYPES,
  SUPPORTED_CURRENCIES,
  type TradeListQuery,
} from "@/lib/validations/trades";

const labels = getTradeLabels();

interface TradeFiltersProps {
  filters: Partial<TradeListQuery>;
  onFilterChange: (filters: Partial<TradeListQuery>) => void;
  hideSmallTrades: boolean;
  onHideSmallTradesChange: (value: boolean) => void;
}

const selectClass =
  "min-h-11 w-full min-w-0 rounded-lg border border-border-default bg-surface px-2.5 text-sm text-text-primary";

export function TradeFilters({
  filters,
  onFilterChange,
  hideSmallTrades,
  onHideSmallTradesChange,
}: TradeFiltersProps) {
  const [expanded, setExpanded] = useState(false);

  return (
    <div className="app-panel">
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        aria-expanded={expanded}
        className="flex min-h-12 w-full items-center justify-between rounded-2xl px-4 py-2 text-sm font-semibold text-text-primary hover:bg-surface-soft"
      >
        <span className="flex items-center gap-2"><ListFilter className="size-4 text-accent" aria-hidden="true" />{labels.filters}</span>
        {expanded ? (
          <ChevronUp className="h-4 w-4 text-text-muted" />
        ) : (
          <ChevronDown className="h-4 w-4 text-text-muted" />
        )}
      </button>

      {expanded && (
        <div className="grid gap-3 border-t border-border-subtle px-4 py-4 sm:grid-cols-3">
          <div className="space-y-1.5">
            <label
              htmlFor="filter-type"
              className="block text-xs font-medium text-text-muted"
            >
              {labels.tradeType}
            </label>
            <select
              id="filter-type"
              value={filters.trade_type ?? ""}
              onChange={(e) =>
                onFilterChange({
                  trade_type: e.target.value
                    ? (e.target.value as TradeListQuery["trade_type"])
                    : undefined,
                })
              }
              className={selectClass}
            >
              <option value="">{labels.allTypes}</option>
              {TRADE_TYPES.map((type) => (
                <option key={type} value={type}>
                  {labels[type]}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="filter-broker"
              className="block text-xs font-medium text-text-muted"
            >
              {labels.broker}
            </label>
            <select
              id="filter-broker"
              value={filters.broker_code ?? ""}
              onChange={(e) =>
                onFilterChange({
                  broker_code: (e.target.value || undefined) as
                    | TradeListQuery["broker_code"]
                    | undefined,
                })
              }
              className={selectClass}
            >
              <option value="">{labels.allBrokers}</option>
              {BROKER_SEEDS.map((b) => (
                <option key={b.code} value={b.code}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="filter-currency"
              className="block text-xs font-medium text-text-muted"
            >
              {labels.currency}
            </label>
            <select
              id="filter-currency"
              value={filters.currency_original ?? ""}
              onChange={(e) =>
                onFilterChange({
                  currency_original: e.target.value
                    ? (e.target.value as TradeListQuery["currency_original"])
                    : undefined,
                })
              }
              className={selectClass}
            >
              <option value="">{labels.allCurrencies}</option>
              {SUPPORTED_CURRENCIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:col-span-2">
            <div className="min-w-0 space-y-1.5">
              <label
                htmlFor="filter-date-from"
                className="block text-xs font-medium text-text-muted"
              >
                Desde
              </label>
              <DateInput
                id="filter-date-from"
                date={filters.date_from ?? ""}
                value={filters.date_from ?? ""}
                onChange={(e) =>
                  onFilterChange({
                    date_from: e.target.value || undefined,
                  })
                }
                className={selectClass}
              />
            </div>
            <div className="min-w-0 space-y-1.5">
              <label
                htmlFor="filter-date-to"
                className="block text-xs font-medium text-text-muted"
              >
                Hasta
              </label>
              <DateInput
                id="filter-date-to"
                date={filters.date_to ?? ""}
                value={filters.date_to ?? ""}
                onChange={(e) =>
                  onFilterChange({
                    date_to: e.target.value || undefined,
                  })
                }
                className={selectClass}
              />
            </div>
          </div>

          <label className="flex cursor-pointer items-center gap-2 pt-1">
            <input
              type="checkbox"
              checked={hideSmallTrades}
              onChange={(e) => onHideSmallTradesChange(e.target.checked)}
              className="h-4 w-4 rounded border-border-default bg-surface text-action-primary focus:ring-2 focus:ring-focus-ring"
            />
            <span className="text-sm text-text-secondary">
              Ocultar operaciones menores a USD 1
            </span>
          </label>
        </div>
      )}
    </div>
  );
}
