"use client";

import dynamic from "next/dynamic";
import type { ReactNode } from "react";

import { getDashboardLabels } from "@/lib/i18n/dashboard";
import type { EvolutionResponse } from "@/lib/validations/dashboard";

const labels = getDashboardLabels();
const EvolutionChart = dynamic(
  () => import("@/components/charts/evolution-chart").then((m) => m.EvolutionChart),
  {
    ssr: false,
    loading: () => (
      <div className="min-w-0" data-testid="evolution-chart-skeleton">
        <p role="status" className="text-sm text-text-secondary">{labels.loadingEvolution}</p>
        <div aria-hidden="true" className="mt-3 h-44 rounded-xl bg-surface-muted motion-safe:animate-pulse sm:h-58" />
      </div>
    ),
  },
);

type EvolutionChartLazyProps = {
  data: EvolutionResponse;
  isEstimated?: boolean;
  range?: ReactNode;
};

export function EvolutionChartLazy({
  data,
  isEstimated = true,
  range,
}: EvolutionChartLazyProps) {
  return <EvolutionChart data={data} isEstimated={isEstimated} range={range} />;
}
