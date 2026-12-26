import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { DashboardPageClient } from "@/features/dashboard/dashboard-page-client";
import { filterEvolution } from "@/lib/dashboard/filter-evolution";
import type { EvolutionResponse } from "@/lib/validations/dashboard";

const demo = vi.hoisted(() => vi.fn());
const summaryRender = vi.hoisted(() => vi.fn(() => null));
vi.mock("@/components/charts/summary-cards", () => ({ SummaryCards: summaryRender }));
vi.mock("@/lib/dashboard/demo-evolution", () => ({ loadDemoEvolution: demo }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn() }), useSearchParams: () => new URLSearchParams() }));
vi.mock("@/features/dashboard/evolution-chart-lazy", () => ({
  EvolutionChartLazy: ({ data, range }: { data: EvolutionResponse; range: React.ReactNode }) =>
    <>{range}<output data-testid="series">{data.from}</output></>,
}));

const series = (from: string): EvolutionResponse => ({
  from, to: "2026-03-31", granularity: "monthly", points: [], isEstimated: false,
});
const initial = { summary: null, evolution: series("2025-01-01") };
const change = (value: string) => fireEvent.change(document.getElementById("dashboard-from")!, { target: { value } });
const response = (from: string) => Response.json(series(from));

it("recorta los cierres ya cargados y consulta el servidor para otro corte del mes en curso", async () => {
  const fetch = vi.fn().mockResolvedValue(response("2026-02-01"));
  vi.stubGlobal("fetch", fetch);
  const evolution: EvolutionResponse = {
    ...series("2026-01-01"), to: "2026-03-20", isEstimated: true,
    points: [{ date: "2026-01-31", valueUsd: 10 }, { date: "2026-03-20", valueUsd: 20 }],
    cuts: [
      { date: "2026-01-31", quality: "estimated", partial: false },
      { date: "2026-02-28", quality: "unavailable", partial: false },
      { date: "2026-03-20", quality: "market", partial: true },
    ],
  };
  expect(filterEvolution(evolution, "from=2026-02-01")).toEqual({
    ...evolution, from: "2026-02-01", isEstimated: false,
    points: evolution.points.slice(1), cuts: evolution.cuts?.slice(1),
  });
  expect(filterEvolution(evolution, "to=2026-02-15")).toEqual({
    ...evolution, to: "2026-02-15", points: evolution.points.slice(0, 1), cuts: evolution.cuts?.slice(0, 1),
  });
  expect(filterEvolution(evolution, "from=2025-12-31")).toBeNull();
  expect(filterEvolution(evolution, "to=2026-03-21")).toBeNull();
  render(<DashboardPageClient initialPayload={{ summary: null, evolution }} />);
  change("2026-02-01");
  expect(await screen.findByText("2026-02-01")).toBeVisible();
  expect(fetch).not.toHaveBeenCalled();
  await act(async () => {
    fireEvent.change(document.getElementById("dashboard-to")!, { target: { value: "2026-03-10" } });
  });
  expect(fetch).toHaveBeenCalledOnce();
});

afterEach(() => {
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

it("hidrata sin petición y descarta el rango tardío sin recargar el agregado", async () => {
  window.history.replaceState(null, "", "/?tab=home#chart");
  const first = Promise.withResolvers<Response>();
  const fetch = vi.fn().mockReturnValueOnce(first.promise).mockResolvedValueOnce(response("2026-02-01"));
  vi.stubGlobal("fetch", fetch);
  render(<DashboardPageClient initialPayload={initial} />);
  expect(fetch).not.toHaveBeenCalled();
  change("2026-01-01");
  change("2026-02-01");
  expect(await screen.findByText("2026-02-01")).toBeVisible();
  await act(async () => first.resolve(response("2026-01-01")));
  expect(screen.getByTestId("series")).toHaveTextContent("2026-02-01");
  expect(fetch.mock.calls.map(([url]) => url)).toEqual([
    "/api/v1/dashboard/evolution?granularity=monthly&from=2026-01-01",
    "/api/v1/dashboard/evolution?granularity=monthly&from=2026-02-01",
  ]);
  expect(location.search + location.hash).toBe("?tab=home&from=2026-02-01#chart");
});

it("reintenta solo la serie, limpia el rango y restaura la URL al navegar", async () => {
  const fetch = vi.fn().mockResolvedValueOnce(new Response(null, { status: 500 }))
    .mockResolvedValueOnce(response("2026-02-01")).mockResolvedValueOnce(response("2026-03-01"));
  vi.stubGlobal("fetch", fetch);
  render(<DashboardPageClient initialPayload={initial} />);
  change("2026-02-01");
  expect(await screen.findByRole("alert")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
  expect(await screen.findByText("2026-02-01")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: /limpiar|borrar|restablecer/i }));
  expect(location.search).toBe("");
  expect(await screen.findByText("2025-01-01")).toBeVisible();
  window.history.replaceState(null, "", "/?from=2026-03-01");
  fireEvent(window, new PopStateEvent("popstate"));
  expect(await screen.findByText("2026-03-01")).toBeVisible();
  expect(fetch.mock.calls.every(([url]) => url.startsWith("/api/v1/dashboard/evolution?"))).toBe(true);
});

it("descarta una respuesta de demo al cambiar la cuenta y los datos del servidor", async () => {
  const pending = Promise.withResolvers<EvolutionResponse>();
  demo.mockReturnValueOnce(pending.promise);
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  const { rerender } = render(<DashboardPageClient initialPayload={initial} isDemo />);
  change("2026-01-01");
  expect(demo).toHaveBeenCalledOnce();
  rerender(<DashboardPageClient initialPayload={{ ...initial, evolution: series("2024-01-01") }} />);
  await act(async () => pending.resolve(series("2026-01-01")));
  expect(screen.getByTestId("series")).toHaveTextContent("2024-01-01");
  expect(document.getElementById("dashboard-from")).toHaveValue("");
  expect(fetch).not.toHaveBeenCalled();
});

it("vincula la evolución al portafolio visible si otra pestaña cambia la sesión", async () => {
  const fetch = vi.fn().mockResolvedValue(new Response(null, { status: 400 }));
  vi.stubGlobal("fetch", fetch);
  const portfolioId = "20000000-0000-4000-8000-000000000002";
  render(<DashboardPageClient initialPayload={initial} portfolioId={portfolioId} />);
  change("2026-01-01");
  expect(await screen.findByRole("alert")).toBeVisible();
  expect(new URL(fetch.mock.calls[0][0], location.href).searchParams.get("portfolio_id")).toBe(portfolioId);
  expect(screen.getByTestId("series")).toHaveTextContent("2025-01-01");
});

it("conserva la última serie válida durante una carga y un error sin volver a renderizar las métricas", async () => {
  const pending = Promise.withResolvers<Response>();
  vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(response("2026-01-01")).mockReturnValueOnce(pending.promise));
  const summary = {
    ledgerStatus: "complete" as const, ledgerIssues: [], equityUsd: "10", investedUsd: "10", realizedPnlUsd: "0",
    unrealizedPnlUsd: "0", totalPnlUsd: "0", returnPct: 0, twr: null, holdingsCount: 1, hasActiveTrades: true,
    isEstimated: false, isAnyStale: false, staleTickers: [],
  };
  render(<DashboardPageClient initialPayload={{ ...initial, summary }} />);
  change("2026-01-01");
  expect(await screen.findByText("2026-01-01")).toBeVisible();
  change("2026-02-01");
  expect(screen.getByTestId("series")).toHaveTextContent("2026-01-01");
  await act(async () => pending.resolve(new Response(null, { status: 503 })));
  expect(await screen.findByRole("alert")).toBeVisible();
  expect(screen.getByTestId("series")).toHaveTextContent("2026-01-01");
  fireEvent.click(screen.getByRole("button", { name: "Limpiar" }));
  expect(screen.getByTestId("series")).toHaveTextContent("2025-01-01");
  expect(summaryRender).toHaveBeenCalledOnce();
});
