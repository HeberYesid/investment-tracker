import { getDashboardLabels } from "@/lib/i18n/dashboard";
import type { SummaryResponse } from "@/lib/validations/dashboard";
import { formatCivilDateEs, formatNextAttemptEs, formatRelativeEs } from "@/lib/i18n/dates";
import { formatCurrentUsdAmount, formatUsdWithCode } from "./current-money";
import { LedgerNotice } from "./ledger-notice";

const labels = getDashboardLabels();

const pctFormatter = new Intl.NumberFormat("es-CO", {
  style: "percent",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
  signDisplay: "exceptZero",
});

interface SummaryCardsProps {
  summary: SummaryResponse;
}

function pnlToneClass(value: number): string {
  if (value > 0) return "text-gain";
  if (value < 0) return "text-loss";
  return "text-text-primary";
}

const metricLabelClass = "min-w-0 text-xs font-medium text-text-secondary sm:text-sm";
const metricValueClass = "min-w-0 text-right text-base font-semibold tracking-tight wrap-anywhere tabular-nums sm:text-lg";
const metricRowClass = "grid grid-cols-[minmax(0,1fr)_fit-content(68%)] items-baseline gap-x-2 gap-y-1.5 px-3 py-3 sm:px-4 lg:px-5";
const noticeClass = "rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950 dark:border-amber-700 dark:bg-amber-950/35 dark:text-amber-100";

export function SummaryCards({ summary }: SummaryCardsProps) {
  const { sync, valuationDate } = summary;
  const available = summary.ledgerStatus === "complete";
  const showStale = available && (summary.shouldShowStaleBanner ?? (summary.isAnyStale && !summary.isEstimated));
  const noOpenCost = summary.investedUsd === "0";
  const reason = sync ? labels.staleReasons[sync.lastFailureReason] : "";
  const nextAttempt = reason && sync?.nextRunEstimate ? formatNextAttemptEs(sync.nextRunEstimate) : null;
  return (
    <section
      aria-label={labels.valuationCurrent}
      className="flex min-w-0 flex-col gap-2"
      data-testid="summary-cards"
    >
      <dl className="flex flex-1 flex-col overflow-hidden rounded-xl border border-border-subtle bg-surface-soft">
        <div className="bg-panel-emphasis px-4 py-4 text-panel-emphasis-fg sm:px-5 sm:py-5 lg:py-7">
          <dt className="text-sm font-medium">{labels.kpiEquity}</dt>
          <dd className="mt-2 text-[clamp(1.6rem,7.6vw,2.05rem)] leading-none font-semibold tracking-tight wrap-anywhere tabular-nums xl:text-[2.6rem]">
            {formatCurrentUsdAmount(summary.equityUsd)}
          </dd>
          <dd className="mt-2.5 text-[.8125rem] text-panel-emphasis-muted">{labels.usdCurrency}</dd>
          {summary.equityUsd !== null && valuationDate && (
            <dd className="mt-1 text-[.8125rem] leading-snug text-panel-emphasis-muted">
              {labels.valuationDatePrefix} <time dateTime={valuationDate}>{formatCivilDateEs(valuationDate)}</time> {labels.valuationDateSuffix}
            </dd>
          )}
        </div>
        <div className={metricRowClass}>
          <dt className={metricLabelClass}>{labels.kpiInvested}</dt>
          <dd className={metricValueClass}>{formatUsdWithCode(summary.investedUsd)}</dd>
        </div>
        <div className={`${metricRowClass} border-t border-border-subtle`}>
          <dt className={metricLabelClass}>{labels.kpiPnl}</dt>
          <dd className={`${metricValueClass} ${pnlToneClass(Number(summary.totalPnlUsd))}`}>
            {formatUsdWithCode(summary.totalPnlUsd, true)}
          </dd>
          {summary.hasActiveTrades && summary.holdingsCount === 0 && (
            <dd className="col-span-full text-xs text-text-secondary">{labels.returnsRealized}: {formatUsdWithCode(summary.realizedPnlUsd)}</dd>
          )}
        </div>
        <div className={`${metricRowClass} border-t border-border-subtle`}>
          <dt className={metricLabelClass}>{labels.kpiReturn}</dt>
          <dd className={`${metricValueClass} ${pnlToneClass(summary.returnPct ?? 0)}`}>
            {summary.returnPct === null ? labels.metricUnavailable : noOpenCost ? labels.noValue : pctFormatter.format(summary.returnPct / 100)}
          </dd>
          {available && <dd className="col-span-full text-[.8125rem] leading-relaxed text-text-secondary">{noOpenCost ? labels.noOpenCost : labels.simpleReturnHint}</dd>}
        </div>
      </dl>

      {!available && <LedgerNotice issues={summary.ledgerIssues} />}
      {summary.isEstimated && (
        <div role="status" className={noticeClass} data-testid="summary-estimated-banner">
          <p className="font-semibold">{labels.estimatedBanner}</p>
          <p className="mt-1 text-[.8125rem] leading-relaxed">{labels.estimatedBannerDescription}</p>
        </div>
      )}

      {showStale && (
        <div role="status" className={noticeClass} data-testid="summary-stale-banner">
          <p className="font-semibold">{labels.staleBanner}</p>
          <div className="mt-1 space-y-1 text-[.8125rem] leading-relaxed">
            <p>
              {summary.staleTickers.length > 0
                ? labels.staleBannerDetail.replace(
                    "{tickers}",
                    summary.staleTickers.join(", "),
                  )
                : labels.staleBannerDescription}
            </p>
            {sync?.lastSuccessAt && <p>{labels.staleLastSync.replace("{time}", formatRelativeEs(sync.lastSuccessAt))}</p>}
            {reason && <p>{reason}</p>}
            {nextAttempt && (
              <p>{labels.staleNextSync.replace("{time}", nextAttempt)}</p>
            )}
          </div>
        </div>
      )}

    </section>
  );
}
