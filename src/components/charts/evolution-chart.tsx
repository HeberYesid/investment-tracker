"use client";

import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useChartExport } from "@/lib/chart-export";
import { ChartExportButton } from "@/components/ui/chart-export-button";
import { getDashboardLabels } from "@/lib/i18n/dashboard";
import { formatCivilDateEs } from "@/lib/i18n/dates";
import { getChartPalette } from "@/lib/theme/chart-palette";
import { useTheme } from "@/lib/theme/theme-provider";
import type { EvolutionResponse } from "@/lib/validations/dashboard";

const labels = getDashboardLabels();
const usd = new Intl.NumberFormat("es-CO", { style: "currency", currency: "USD" });
const axis = new Intl.NumberFormat("es-CO", { style: "currency", currency: "USD", maximumFractionDigits: 0 });

export function EvolutionChart({ data, isEstimated = data.isEstimated }: { data: EvolutionResponse; isEstimated?: boolean }) {
  const { resolvedTheme } = useTheme();
  const palette = getChartPalette(resolvedTheme);
  const { containerRef, exporting, exportAsPng, failed } = useChartExport("evolucion");
  const money = new Map(data.points.map(({ date, valueUsd }) => [date, valueUsd]));
  const cuts = data.cuts ?? data.points.map(({ date }) => ({ date, partial: false, quality: isEstimated ? "estimated" as const : "market" as const }));
  const chartData = cuts.map((cut) => ({ ...cut, valueUsd: money.get(cut.date) ?? null }));
  const partial = cuts.find((cut) => cut.partial);
  const hasGap = cuts.some((cut) => cut.quality === "unavailable");
  function detail(date: unknown) {
    const cut = chartData.find((item) => item.date === date);
    const quality = cut?.quality === "estimated" ? labels.evolutionEstimated
      : cut?.quality === "market" ? labels.evolutionMarket : labels.metricUnavailable;
    return [formatCivilDateEs(date), quality, cut?.partial ? labels.evolutionPartial : null].filter(Boolean).join(" · ");
  }

  return (
    <section className="min-w-0 rounded-2xl bg-surface p-5 shadow-sm ring-1 ring-border-subtle sm:p-6" data-testid="evolution-chart">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold text-text-primary">{labels.evolutionTitle}</h2>
        {data.points.length > 0 && <ChartExportButton exporting={exporting} onExport={exportAsPng} />}
      </div>
      {failed && <p role="alert" className="mt-2 text-sm text-text-secondary">{labels.chartExportError}</p>}
      {data.points.length > 0 ? <>
        <div className="mt-4 h-64 min-w-0" ref={containerRef}>
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={chartData} accessibilityLayer aria-label={labels.evolutionTitle} margin={{ top: 12, right: 18, left: 4, bottom: 0 }}>
              <CartesianGrid stroke={palette.grid} strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="date" tick={{ fontSize: 11, fill: palette.axis }}
                tickFormatter={(value) => formatCivilDateEs(value, true)} stroke={palette.grid} minTickGap={16} interval="preserveStartEnd" />
              <YAxis width="auto" tick={{ fontSize: 11, fill: palette.axis }}
                tickFormatter={(value) => axis.format(value)} stroke={palette.grid} />
              {partial && <ReferenceLine x={partial.date} stroke={palette.axis} strokeDasharray="3 3" />}
              <Tooltip formatter={(value) => value == null ? labels.metricUnavailable : usd.format(Number(value))}
                filterNull={false} labelFormatter={detail}
                contentStyle={{ backgroundColor: palette.tooltipBg, borderColor: palette.tooltipBorder, color: palette.text, fontSize: 12, maxWidth: "15rem", whiteSpace: "normal" }} />
              <Line type="linear" dataKey="valueUsd" name={labels.evolutionValue} stroke={palette.primary} strokeWidth={2}
                dot={{ r: 2 }} isAnimationActive={false} connectNulls={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
        <p className="mt-3 text-xs text-text-secondary">{isEstimated ? labels.evolutionFootnote : labels.evolutionFootnoteHistorical}</p>
      </> : !hasGap && <p className="mt-3 text-sm text-text-muted">{labels.evolutionEmpty}</p>}
      {partial && <p className="mt-2 text-xs text-text-secondary">{labels.evolutionPartial}: {formatCivilDateEs(partial.date)}</p>}
      {hasGap && <p className="mt-2 text-xs text-text-secondary">{labels.evolutionGap}</p>}
    </section>
  );
}
