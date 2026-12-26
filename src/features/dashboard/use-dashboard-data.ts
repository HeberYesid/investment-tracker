"use client";

import { useEffect, useMemo, useState } from "react";

import type { DashboardAggregate } from "@/lib/dashboard/aggregate";
import { loadDemoEvolution } from "@/lib/dashboard/demo-evolution";
import { filterEvolution } from "@/lib/dashboard/filter-evolution";
import { getDashboardLabels } from "@/lib/i18n/dashboard";
import type { EvolutionResponse, SummaryResponse } from "@/lib/validations/dashboard";

export type DashboardPayload = {
  summary: SummaryResponse | null;
  evolution: EvolutionResponse | null;
};

async function fetchJson<T>(url: string, signal: AbortSignal): Promise<T> {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error(getDashboardLabels().errorLoading);
  return response.json();
}

async function loadPayload(
  initial: DashboardPayload, query: string, demo: boolean, full: boolean, signal: AbortSignal,
): Promise<DashboardPayload> {
  const params = new URLSearchParams(query);
  if (demo) {
    const evolution = await loadDemoEvolution(Object.fromEntries(params));
    return { ...initial, evolution };
  }
  const suffix = query ? `&${query}` : "";
  if (full) {
    const aggregate = await fetchJson<DashboardAggregate>(
      `/api/v1/dashboard/aggregate?granularity=monthly&groupBy=stock${suffix}`, signal,
    );
    return { summary: aggregate.summary ?? null, evolution: aggregate.evolution ?? null };
  }
  const evolution = await fetchJson<EvolutionResponse>(
    `/api/v1/dashboard/evolution?granularity=monthly${suffix}`, signal,
  );
  return { ...initial, evolution };
}

export function useDashboardData(initial: DashboardPayload, query = "", changed = false, demo = false, unfiltered = true) {
  // Returning to the server range or changing accounts discards prior filtered results.
  const source = useMemo(() => ({ initial, demo, changed }), [initial, demo, changed]);
  const selection = useMemo(() => ({ source, query }), [source, query]);
  const [retry, setRetry] = useState<{ selection: typeof selection; full: boolean }>();
  const request = retry?.selection === selection ? retry : selection;
  const [result, setResult] = useState<{
    source: typeof source; request: typeof request; payload: DashboardPayload; error: string | null;
  }>();
  const current = result?.request === request ? result : undefined;
  const local = changed && unfiltered && request !== retry && !current
    ? filterEvolution(initial.evolution, query) : null;
  // Commit the selected range before rendering the chart and retain it if a later request fails.
  if (local) setResult({ source, request, payload: { ...initial, evolution: local }, error: null });
  const needed = !current && (changed || request === retry);

  useEffect(() => {
    if (!needed) return;
    const controller = new AbortController();
    const { signal } = controller;
    loadPayload(source.initial, query, source.demo, "full" in request && request.full, signal).then(
      (payload) => {
        if (!signal.aborted) setResult({ source, request, payload, error: null });
      },
      () => {
        if (!signal.aborted) setResult((previous) => ({
          source, request, error: getDashboardLabels().errorLoading,
          payload: previous?.source === source ? previous.payload : source.initial,
        }));
      },
    );
    return () => controller.abort();
  }, [needed, source, query, request]);

  return {
    loading: needed,
    error: current?.error ?? null,
    payload: result?.source === source ? result.payload : initial,
    reload: () => setRetry({ selection, full: !current?.error || !changed }),
  };
}
