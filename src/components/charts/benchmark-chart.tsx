"use client";

import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ChartExportButton } from "@/components/ui/chart-export-button";
import { SyncNowButton } from "@/features/dashboard/sync-now-button";
import { useChartExport } from "@/lib/chart-export";
import { getDashboardLabels } from "@/lib/i18n/dashboard";
import { formatCivilDateEs } from "@/lib/i18n/dates";
import { getChartPalette } from "@/lib/theme/chart-palette";
import { useTheme } from "@/lib/theme/theme-provider";
import type { BenchmarkComparison, BenchmarkSeries } from "@/lib/validations/dashboard";

const labels = getDashboardLabels();
const indexFormatter = new Intl.NumberFormat("es-CO", { maximumFractionDigits: 1 });
const percent = new Intl.NumberFormat("es-CO", { style: "percent", maximumFractionDigits: 2, signDisplay: "exceptZero" });
const difference = new Intl.NumberFormat("es-CO", { maximumFractionDigits: 2, signDisplay: "exceptZero" });

export function BenchmarkChart({ comparison, benchmark }: { comparison: BenchmarkComparison; benchmark: BenchmarkSeries }) {
  const { resolvedTheme } = useTheme();
  const palette = getChartPalette(resolvedTheme);
  const { containerRef, exporting, exportAsPng, failed } = useChartExport("benchmark");
  const { points, summary } = comparison;
  return (
    <section className="min-w-0 rounded-2xl bg-surface p-5 shadow-sm ring-1 ring-border-subtle" data-testid="benchmark-chart">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-text-primary">{labels.benchmarkTitle}</h2>
          <p className="mt-1 text-xs text-text-muted">{labels.benchmarkSubtitle}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {benchmark.isStale && <span className="text-xs text-amber-700 dark:text-amber-300" title={labels.benchmarkStaleTooltip}>{labels.benchmarkStaleBadge}</span>}
          <SyncNowButton />
          {summary && <ChartExportButton exporting={exporting} onExport={exportAsPng} />}
        </div>
      </div>
      {failed && <p role="alert" className="mt-2 text-sm text-text-secondary">{labels.chartExportError}</p>}
      {!summary ? <p className="mt-3 text-sm text-text-muted" data-testid="benchmark-no-overlap">{labels.benchmarkNoOverlap}</p> : <>
        <div className="mt-4 min-w-0" ref={containerRef}>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={points} accessibilityLayer aria-label={labels.benchmarkTitle} margin={{ top: 12, right: 18, left: 4, bottom: 0 }}>
                <CartesianGrid stroke={palette.grid} strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="date" tick={{ fontSize: 11, fill: palette.axis }} tickFormatter={(value) => formatCivilDateEs(value, true)} stroke={palette.grid} minTickGap={16} interval="preserveStartEnd" />
                <YAxis width="auto" tick={{ fontSize: 11, fill: palette.axis }} tickFormatter={(value) => indexFormatter.format(value)} stroke={palette.grid} domain={["auto", "auto"]} />
                <Tooltip labelFormatter={(value) => formatCivilDateEs(value)} formatter={(value) => indexFormatter.format(Number(value))}
                  contentStyle={{ backgroundColor: palette.tooltipBg, borderColor: palette.tooltipBorder, color: palette.text }} />
                <Line type="linear" dataKey="portfolio" name={labels.benchmarkPortfolioLegend} stroke={palette.primary} strokeWidth={2} dot={{ r: 2 }} connectNulls={false} isAnimationActive={false} />
                <Line type="linear" dataKey="benchmark" name={benchmark.label} stroke={palette.benchmark} strokeWidth={2} strokeDasharray={palette.benchmarkDash} dot={{ r: 2 }} connectNulls={false} isAnimationActive={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
          <ul data-chart-legend className="flex flex-wrap justify-center gap-x-4 gap-y-1 py-2 text-xs text-text-secondary">
            <li data-chart-legend-item className="flex items-center gap-2">
              <svg aria-hidden="true" width="20" height="12"><path d="M0 6 H20" stroke={palette.primary} strokeWidth="2" /></svg>{labels.benchmarkPortfolioLegend}
            </li>
            <li data-chart-legend-item className="flex items-center gap-2">
              <svg aria-hidden="true" width="20" height="12"><path d="M0 6 H20" stroke={palette.benchmark} strokeWidth="2" strokeDasharray={palette.benchmarkDash} /></svg>{benchmark.label}
            </li>
          </ul>
        </div>
        <p className="mt-2 text-xs text-text-secondary">{labels.benchmarkCoverage(formatCivilDateEs(summary.from), formatCivilDateEs(summary.to))}</p>
        <dl className="mt-3 grid grid-cols-3 gap-3 text-xs text-text-secondary">
          <div><dt>{labels.benchmarkPortfolioLegend}</dt><dd className="mt-1 font-mono text-sm font-semibold">{percent.format(summary.portfolio / 100)}</dd></div>
          <div><dt>{benchmark.label}</dt><dd className="mt-1 font-mono text-sm font-semibold">{percent.format(summary.benchmark / 100)}</dd></div>
          <div><dt>{labels.benchmarkDeltaVsBenchmark}</dt><dd className="mt-1 font-mono text-sm font-semibold">{labels.benchmarkPoints(difference.format(summary.portfolio - summary.benchmark))}</dd></div>
        </dl>
        <p className="mt-3 text-xs text-text-muted">{labels.groupYearHint}</p>
      </>}
    </section>
  );
}
