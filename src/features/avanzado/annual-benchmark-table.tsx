import Link from "next/link";

import { Button } from "@/components/ui/button";
import type { AnnualBenchmarkRow } from "@/lib/calculations/annual-benchmark";
import { getDashboardLabels } from "@/lib/i18n/dashboard";

const labels = getDashboardLabels();
const text = labels.annualBenchmark;
const series = ["portfolio", "sp500", "nasdaq"] as const;
const percent = new Intl.NumberFormat("es-CO", { style: "percent", maximumFractionDigits: 2, signDisplay: "negative" });
const dateFormat = new Intl.DateTimeFormat("es-CO", { timeZone: "UTC", day: "2-digit", month: "2-digit", year: "numeric" });

function Cutoff({ date }: { date: string }) {
  return <time dateTime={date}>{dateFormat.format(new Date(`${date}T00:00:00Z`))}</time>;
}

export function AnnualBenchmarkTable({ rows }: { rows: readonly AnnualBenchmarkRow[] }) {
  return (
    <section className="app-panel">
      <div role="region" aria-labelledby="annual-benchmark-caption" tabIndex={0} className="rounded-t-2xl">
        <table role="table" aria-labelledby="annual-benchmark-caption" aria-describedby="annual-benchmark-scope" className="block w-full table-fixed border-separate border-spacing-0 text-sm sm:table">
          <caption className="block px-4 py-4 text-left sm:table-caption sm:px-6">
            <span id="annual-benchmark-caption" className="app-panel-title">{text.title}</span>
            <span id="annual-benchmark-scope" className="mt-1 block text-sm leading-relaxed text-text-secondary">{text.scope}</span>
          </caption>
          <thead className="sr-only bg-surface-muted sm:not-sr-only sm:table-header-group">
            <tr>
              <th scope="col" className="w-1/3 px-6 py-3 text-left">{text.year}</th>
              {series.map((key) => (
                <th scope="col" key={key} className={`px-1.5 py-3 text-right wrap-break-word sm:px-6 ${key === "portfolio" ? "bg-accent-soft text-accent" : ""}`}>{text[key]}</th>
              ))}
            </tr>
          </thead>
          <tbody role="rowgroup" className="block sm:table-row-group">
            {rows.map((row) => (
              <tr key={row.year} role="row" className="block border-t border-border-subtle sm:table-row sm:border-0">
                <th scope="row" role="rowheader" className="block bg-surface-soft px-4 py-3 text-left font-normal sm:table-cell sm:border-b sm:border-border-subtle sm:bg-surface sm:px-6">
                  <span className="text-base font-semibold tabular-nums sm:text-sm">{row.year}</span>{" "}
                  {row.partial && <span className="inline-block rounded-md bg-surface-muted px-1.5 py-0.5 text-xs font-medium text-text-secondary">{text.partial}</span>}
                  <span className="mt-1 flex flex-wrap gap-x-2 text-[.8125rem] leading-relaxed text-text-secondary">
                    <span>{row.start ? <>{text.startCutoff}: <Cutoff date={row.start} /></> : text.noStart}</span>
                    <span>{row.end ? <>{row.current ? text.currentCutoff : text.endCutoff}: <Cutoff date={row.end} /></> : text.noEnd}</span>
                  </span>
                </th>
                {series.map((key) => {
                  const change = row[key];
                  return <td key={key} role="cell" className={`flex items-baseline justify-between gap-3 border-t border-border-subtle px-4 py-2.5 text-right tabular-nums sm:table-cell sm:border-t-0 sm:border-b sm:px-6 sm:py-3 ${key === "portfolio" ? "bg-accent-soft font-semibold text-accent sm:bg-surface-soft sm:text-text-primary" : "text-text-secondary"}`}>
                    <span aria-hidden="true" className="text-left sm:hidden">{text[key]}</span>
                    <span data-testid={`annual-return-${key}`} className="font-semibold">{change === null ? labels.metricUnavailable : percent.format(change)}</span>
                  </td>;
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <details className="border-t border-border-subtle px-4 py-2 sm:px-6">
        <summary className="w-fit cursor-pointer rounded py-2 text-sm font-medium text-accent hover:underline">{text.methodologyTitle}</summary>
        <p className="max-w-4xl pb-2 text-sm leading-relaxed text-text-secondary">{text.methodology}</p>
      </details>
    </section>
  );
}

export function AnnualBenchmarkEmpty() {
  return (
    <section className="app-panel p-6 sm:p-8">
      <h2 className="text-2xl font-bold tracking-tight">{labels.emptyHeading}</h2>
      <p className="mt-3 max-w-md text-sm text-text-secondary">{labels.emptyDescription}</p>
      <div className="mt-5 flex flex-wrap items-center gap-3">
        <Button asChild><Link href="/trades/new">{labels.emptyPrimaryCta}</Link></Button>
        <Button asChild variant="secondary"><Link href="/import">{labels.emptySecondaryCta}</Link></Button>
      </div>
    </section>
  );
}
