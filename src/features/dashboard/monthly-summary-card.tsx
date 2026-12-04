import type { ReactNode } from "react";

import type { MonthlySummaryResult } from "@/lib/dashboard/monthly-summary-types";
import { getDashboardLabels } from "@/lib/i18n/dashboard";

const { monthly: labels, metricUnavailable } = getDashboardLabels();
const dateFormatter = new Intl.DateTimeFormat("es-CO", {
  day: "numeric", month: "long", year: "numeric", timeZone: "UTC",
});
const dayFormatter = new Intl.DateTimeFormat("es-CO", { day: "numeric", timeZone: "UTC" });
const usdOptions = {
  style: "currency", currency: "USD", currencyDisplay: "code", minimumFractionDigits: 2, maximumFractionDigits: 2,
} as const;
const usd = new Intl.NumberFormat("es-CO", usdOptions);
const signedUsd = new Intl.NumberFormat("es-CO", { ...usdOptions, signDisplay: "exceptZero" });

function Amount({ label, value, reason, signed = false }: {
  label: string; value: string | null; reason?: string; signed?: boolean;
}) {
  const tone = signed && value && Number(value) !== 0
    ? Number(value) < 0 ? "text-loss" : "text-gain"
    : "text-text-primary";
  return (
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_fit-content(68%)] items-baseline gap-x-2 sm:block">
      <dt className="text-xs font-medium text-text-secondary sm:text-sm">{label}</dt>
      <dd className="min-w-0 text-right sm:mt-0.5 sm:text-left">
        <span className={`text-base font-semibold tracking-tight wrap-anywhere tabular-nums sm:text-lg ${tone}`}>
          {value === null ? metricUnavailable : (signed ? signedUsd : usd).format(value as `${number}`)}
        </span>
      </dd>
      {reason && <dd className="col-span-full mt-1 text-xs text-text-secondary">{reason}</dd>}
    </div>
  );
}

export function MonthlySummaryCard({ result }: { result: MonthlySummaryResult }) {
  if (result.kind === "absent") return null;
  if (result.kind === "history-unverified") {
    return <p role="status" className="app-panel p-4 text-sm text-text-secondary">{labels.historyUnverified}</p>;
  }

  const { summary } = result;
  const incomplete = summary.activityReason === "INCOMPLETE_TRADES";
  const openingReason = summary.openingReason && !incomplete ? labels.reasons[summary.openingReason] : undefined;
  const closingReason = summary.closingReason && !incomplete ? labels.reasons[summary.closingReason] : undefined;
  const alwaysShowDetails = summary.openingReason || summary.closingReason || summary.activityReason;
  const start = dayFormatter.format(Date.parse(summary.startDate));
  const end = dateFormatter.format(Date.parse(summary.endDate));
  const details: ReactNode = (
    <div className="space-y-3">
      <ul className="grid gap-1 text-xs text-text-secondary sm:grid-cols-2">
        <li>{labels.openingValue}: {labels.atClose} <time dateTime={summary.openingCutoffDate}>{dateFormatter.format(Date.parse(summary.openingCutoffDate))}</time></li>
        <li>{labels.closingValue}: {labels.atClose} <time dateTime={summary.endDate}>{end}</time></li>
      </ul>
      <div className="space-y-1.5">
        <h3 className="text-sm font-semibold">{labels.activity}</h3>
        {summary.activity ? (
          <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-sm sm:grid-cols-3">
            {Object.entries(labels.tradeTypes).map(([type, label]) => (
              <div key={type} className="min-w-0">
                <dt className="text-text-secondary">{label}</dt>
                <dd className="font-semibold tabular-nums text-text-primary">{summary.activity?.[type as keyof typeof labels.tradeTypes]}</dd>
              </div>
            ))}
          </dl>
        ) : (
          <p className="text-sm text-text-secondary">
            <span className="font-semibold text-text-primary">{metricUnavailable}</span>
            {summary.activityReason && !incomplete && <span className="block">{labels.reasons[summary.activityReason]}</span>}
          </p>
        )}
      </div>
      <p className="text-xs text-text-secondary">
        {labels.sourceNote}{summary.usesHistoricalTrm ? ` ${labels.trmNote}` : ""}
      </p>
    </div>
  );

  return (
    <section data-testid="monthly-summary" aria-labelledby="monthly-summary-heading" className="app-panel min-w-0 space-y-3 p-3.5 sm:px-6 sm:py-4">
      <header className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2">
        <h2 id="monthly-summary-heading" className="text-lg font-semibold tracking-tight sm:text-xl">{labels.title}</h2>
        <p className="text-xs text-text-secondary">
          <span className="sr-only">{labels.period}: </span>
          <time dateTime={summary.startDate}>{start}</time>{labels.rangeSeparator}<time dateTime={summary.endDate}>{end}</time>{labels.utc}
        </p>
      </header>
      {incomplete && <p role="status" className="text-sm text-text-secondary">{labels.reasons.INCOMPLETE_TRADES}</p>}
      <dl className="grid gap-x-6 gap-y-2.5 border-y border-border-subtle py-3 sm:grid-cols-3">
        <Amount label={labels.openingValue} value={summary.openingValueUsd} reason={openingReason} />
        <Amount label={labels.closingValue} value={summary.closingValueUsd} reason={closingReason} />
        <Amount label={labels.change} value={summary.changeUsd} signed />
      </dl>
      {alwaysShowDetails ? details : (
        <details>
          <summary className="w-fit cursor-pointer rounded py-1 text-sm font-medium text-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring">
            {labels.details}
          </summary>
          <div className="mt-3">{details}</div>
        </details>
      )}
    </section>
  );
}
