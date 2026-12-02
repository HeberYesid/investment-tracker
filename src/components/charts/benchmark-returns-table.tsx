"use client";

import { useId } from "react";
import { getDashboardLabels } from "@/lib/i18n/dashboard";
import { formatCivilDateEs } from "@/lib/i18n/dates";
import type { BenchmarkComparison } from "@/lib/validations/dashboard";

const labels = getDashboardLabels();
const percent = new Intl.NumberFormat("es-CO", { style: "percent", maximumFractionDigits: 2, signDisplay: "exceptZero" });
const difference = new Intl.NumberFormat("es-CO", { maximumFractionDigits: 2, signDisplay: "exceptZero" });

export function BenchmarkReturnsTable({ comparison }: { comparison: BenchmarkComparison }) {
  const title = useId();
  return (
    <section className="min-w-0 rounded-2xl bg-surface p-5 shadow-sm ring-1 ring-border-subtle" data-testid="benchmark-returns-table">
      <h2 id={title} className="text-lg font-semibold text-text-primary">{labels.benchmarkReturnsTitle}</h2>
      {!comparison.years.length ? <p className="mt-3 text-sm text-text-muted">{labels.benchmarkReturnsEmpty}</p> : (
        <div className="mt-4 overflow-x-auto" tabIndex={0} role="region" aria-labelledby={title}>
          <table className="w-full text-sm">
            <thead><tr className="border-b border-border-subtle text-xs font-semibold text-text-muted">
              <th scope="col" className="pb-2 text-left">{labels.benchmarkReturnsYear}</th>
              {[labels.benchmarkReturnsThrough, labels.benchmarkReturnsPortfolio, labels.benchmarkReturnsSp500, labels.benchmarkReturnsDelta].map((label) =>
                <th key={label} scope="col" className="px-2 pb-2 text-right whitespace-nowrap">{label}</th>)}
            </tr></thead>
            <tbody>{comparison.years.map((row) => {
              const delta = row.portfolio !== null && row.benchmark !== null ? row.portfolio - row.benchmark : null;
              return <tr key={row.year} className="border-b border-border-subtle last:border-0">
                <th scope="row" className="py-2 text-left font-medium whitespace-nowrap text-text-primary">{row.isYtd ? labels.benchmarkReturnsYtd(row.year) : row.year}</th>
                <td className="px-2 py-2 text-right whitespace-nowrap" title={row.from && row.to ? labels.benchmarkCoverage(formatCivilDateEs(row.from), formatCivilDateEs(row.to)) : undefined}>
                  {row.to ? formatCivilDateEs(row.to, true) : labels.benchmarkReturnsNa}
                </td>
                {[row.portfolio, row.benchmark].map((value, index) => <td key={index} className="px-2 py-2 text-right font-mono">
                  {value === null ? labels.benchmarkReturnsNa : percent.format(value / 100)}</td>)}
                <td className="px-2 py-2 text-right font-mono whitespace-nowrap">{delta === null ? labels.benchmarkReturnsNa : labels.benchmarkPoints(difference.format(delta))}</td>
              </tr>;
            })}</tbody>
          </table>
        </div>
      )}
    </section>
  );
}
