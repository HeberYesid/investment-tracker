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
      <div role="region" aria-labelledby="annual-benchmark-caption" tabIndex={0}
        className="overflow-x-auto rounded-t-2xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring">
        <table aria-describedby="annual-benchmark-methodology" className="w-full min-w-[17rem] table-fixed border-separate border-spacing-0 text-xs sm:min-w-0 sm:text-sm">
          <caption id="annual-benchmark-caption" className="app-panel-title px-4 py-4 text-left sm:px-6">
            {text.title}
          </caption>
          <thead className="bg-surface-muted">
            <tr>
              <th scope="col" className="sticky left-0 w-1/3 bg-surface-muted px-2 py-3 text-left sm:px-6">{text.year}</th>
              {series.map((key) => (
                <th scope="col" key={key} className={`px-1.5 py-3 text-right wrap-break-word sm:px-6 ${key === "portfolio" ? "bg-accent-soft text-accent" : ""}`}>{text[key]}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.year}>
                <th scope="row" className="sticky left-0 border-b border-border-subtle bg-surface px-2 py-3 text-left font-normal sm:px-6">
                  <span className="font-semibold tabular-nums">{row.year}</span>{" "}
                  {row.partial && <span className="inline-block rounded-md bg-surface-muted px-1.5 py-0.5 text-xs font-medium text-text-secondary">{text.partial}</span>}
                  <span className="mt-1 block text-xs leading-relaxed text-text-secondary">
                    {row.start ? <Cutoff date={row.start} /> : text.noStart}
                    <br />
                    {row.end ? <>{row.current ? `${text.currentCutoff}: ` : "– "}<Cutoff date={row.end} /></> : text.noEnd}
                  </span>
                </th>
                {series.map((key) => {
                  const change = row[key];
                  return <td key={key} className={`border-b border-border-subtle px-1.5 py-3 text-right wrap-break-word tabular-nums sm:px-6 ${key === "portfolio" ? "bg-surface-soft font-semibold text-text-primary" : "text-text-secondary"}`}>
                    {change === null ? <span className="text-text-secondary">{labels.metricUnavailable}</span> : percent.format(change)}
                  </td>;
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p id="annual-benchmark-methodology" className="max-w-4xl px-4 py-4 text-sm leading-relaxed text-text-secondary sm:px-6">
        {text.methodology}
      </p>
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
