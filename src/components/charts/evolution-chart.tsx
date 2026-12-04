"use client";

import { useId, type ReactNode } from "react";
import { Area, AreaChart, CartesianGrid, Dot, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useChartExport } from "@/lib/chart-export";
import { ChartExportButton } from "@/components/ui/chart-export-button";
import { getDashboardLabels } from "@/lib/i18n/dashboard";
import { formatCivilDateEs } from "@/lib/i18n/dates";
import { getChartPalette } from "@/lib/theme/chart-palette";
import { useTheme } from "@/lib/theme/theme-provider";
import type { EvolutionResponse } from "@/lib/validations/dashboard";

const labels = getDashboardLabels();
const usd = new Intl.NumberFormat("es-CO", { style: "currency", currency: "USD" });
const axis = new Intl.NumberFormat("es-CO", { notation: "compact", maximumFractionDigits: 1 });
const millions = new Intl.NumberFormat("es-CO", { maximumFractionDigits: 2 });
const month = new Intl.DateTimeFormat("es-CO", { month: "short", timeZone: "UTC" });
const monthYear = new Intl.DateTimeFormat("es-CO", { month: "short", year: "numeric", timeZone: "UTC" });

export function EvolutionChart({ data, isEstimated = data.isEstimated, range }: { data: EvolutionResponse; isEstimated?: boolean; range?: ReactNode }) {
  const { resolvedTheme } = useTheme();
  const palette = getChartPalette(resolvedTheme);
  const gradientId = useId();
  const { containerRef, exporting, exportAsPng, failed } = useChartExport("evolucion");
  const money = new Map(data.points.map(({ date, valueUsd }) => [date, valueUsd]));
  const cuts = data.cuts ?? data.points.map(({ date }) => ({ date, partial: false, quality: isEstimated ? "estimated" as const : "market" as const }));
  const chartData = cuts.map((cut) => ({ ...cut, valueUsd: money.get(cut.date) ?? null }));
  const partial = cuts.find((cut) => cut.partial);
  const hasGap = cuts.some((cut) => cut.quality === "unavailable");
  const firstCut = cuts[0]?.date;
  const lastCut = cuts.at(-1)?.date;
  const isMonthly = data.granularity === "monthly";
  const sameYear = firstCut?.slice(0, 4) === lastCut?.slice(0, 4);
  const inMillions = data.points.some(({ valueUsd }) => valueUsd >= 1_000_000);
  const period = firstCut && lastCut && (isMonthly
    ? monthYear.formatRange(Date.parse(firstCut), Date.parse(lastCut))
    : [firstCut, lastCut].filter((date, index) => index === 0 || date !== firstCut).map((date) => formatCivilDateEs(date)).join(" – "));

  function detail(date: unknown) {
    const cut = chartData.find((item) => item.date === date);
    const quality = cut?.quality === "estimated" ? labels.evolutionEstimated
      : cut?.quality === "market" ? labels.evolutionMarket : labels.metricUnavailable;
    return [formatCivilDateEs(date), quality, cut?.partial ? labels.evolutionPartial : null].filter(Boolean).join(" · ");
  }

  return (
    <section className="min-w-0 bg-surface" data-testid="evolution-chart">
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="app-panel-title">{labels.evolutionTitle}</h3>
          <p className="mt-0.5 text-[.8125rem] text-text-secondary">
            {period && <><span data-testid="evolution-period">{period}</span> · </>}{labels.evolutionUnits}
          </p>
        </div>
        {data.points.length > 0 && <ChartExportButton exporting={exporting} onExport={exportAsPng} />}
      </header>
      {range && <div className="mt-3 border-y border-border-subtle py-3">{range}</div>}
      {failed && <p role="alert" className="mt-2 text-sm text-text-secondary">{labels.chartExportError}</p>}
      {data.points.length > 0 ? <>
        <div className="mt-4 h-44 min-w-0 sm:h-58" ref={containerRef}>
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={chartData} accessibilityLayer aria-label={labels.evolutionTitle} margin={{ top: 8, right: 6, left: 4, bottom: 0 }}>
              <defs>
                <linearGradient id={gradientId} x1="0" x2="0" y1="0" y2="1">
                  <stop offset="0%" stopColor={palette.evolution} stopOpacity={0.18} />
                  <stop offset="100%" stopColor={palette.evolution} stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid stroke={palette.grid} vertical={false} />
               <XAxis dataKey="date" tick={{ fontSize: 13, fill: palette.axis }} tickLine={false} axisLine={false}
                tickFormatter={(value: string) => isMonthly
                  ? (sameYear ? month : monthYear).format(Date.parse(value))
                  : formatCivilDateEs(value, true)} minTickGap={10} interval="preserveStartEnd" />
              <YAxis width="auto" domain={[0, "auto"]} niceTicks="snap125" tickCount={6}
                tick={{ fontSize: 13, fill: palette.axis }} tickLine={false} axisLine={false}
                tickFormatter={(value: number) => inMillions && Math.abs(value) >= 10_000 ? `${millions.format(value / 1_000_000)} M` : axis.format(value)} />
              {partial && <ReferenceLine x={partial.date} stroke={palette.axis} strokeDasharray="4 4" />}
              <Tooltip formatter={(value) => value == null ? labels.metricUnavailable : usd.format(Number(value))}
                filterNull={false} labelFormatter={detail}
                contentStyle={{ backgroundColor: palette.tooltipBg, borderColor: palette.tooltipBorder, color: palette.text, fontSize: 12, maxWidth: "15rem", whiteSpace: "normal" }} />
              <Area type="linear" dataKey="valueUsd" name={labels.evolutionValue} stroke={palette.evolution} strokeWidth={2.5}
                fill={`url(#${gradientId})`} isAnimationActive={false} connectNulls={false}
                dot={({ cx, cy, payload }) => (
                  <Dot key={payload.date} cx={cx} cy={cy} r={payload.partial ? 3.5 : 3}
                    fill={payload.partial ? palette.surface : palette.evolution} stroke={palette.evolution} strokeWidth={2} />
                )} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </> : !hasGap && <p className="mt-3 text-sm text-text-muted">{labels.evolutionEmpty}</p>}
      {(data.points.length > 0 || partial || hasGap) && (
        <div className="mt-2 flex flex-wrap justify-between gap-x-4 gap-y-1.5 border-t border-border-subtle pt-3 text-[.8125rem] text-text-secondary">
          {data.points.length > 0 && <p>{isEstimated ? labels.evolutionFootnote : labels.evolutionFootnoteHistorical}</p>}
          {partial && <p className="font-medium"><time dateTime={partial.date}>{formatCivilDateEs(partial.date)}</time> · {labels.evolutionCutoff}</p>}
          {hasGap && <p className="w-full font-medium text-text-primary">{labels.evolutionGap}</p>}
        </div>
      )}
    </section>
  );
}
