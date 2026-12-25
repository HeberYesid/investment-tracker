import type { SupabaseClient } from "@supabase/supabase-js";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";

import { DashboardDataLoader } from "@/features/dashboard/dashboard-data-loader";
import { MonthlySummaryCard } from "@/features/dashboard/monthly-summary-card";
import type { DashboardPayload } from "@/features/dashboard/use-dashboard-data";
import type { MonthlyPortfolioSummary } from "@/lib/dashboard/monthly-summary-types";

const { aggregate, demoAggregate, reload, refresh, initialPhase } = vi.hoisted(() => ({
  aggregate: vi.fn(), demoAggregate: vi.fn(), reload: vi.fn(), refresh: vi.fn(), initialPhase: vi.fn<() => "error" | "ready">(),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("@/lib/dashboard/aggregate", () => ({ loadDashboardPage: aggregate }));
vi.mock("@/lib/dashboard/demo-loader", () => ({ loadDemoDashboardPage: demoAggregate }));
vi.mock("@/features/dashboard/use-date-filters", () => ({
  useDateFilters: () => ({ from: "", to: "", setFilters: vi.fn(), pending: false, queryString: "" }),
}));
vi.mock("@/features/dashboard/use-dashboard-data", () => ({
  useDashboardData(initial: DashboardPayload) {
    expect(Object.keys(initial).sort()).toEqual(["evolution", "summary"]);
    const [phase, setPhase] = useState<"error" | "loading" | "ready">(initialPhase() ?? "ready");
    return {
      loading: phase === "loading",
      error: phase === "error" ? "Falló la gráfica" : null,
      payload: initial,
      reload: async () => {
        setPhase("loading");
        await reload();
        setPhase("ready");
      },
    };
  },
}));

const summary: MonthlyPortfolioSummary = {
  openingCutoffDate: "2024-12-31", startDate: "2025-01-01", endDate: "2025-01-31",
  openingValueUsd: "1000", openingReason: null, closingValueUsd: "0", closingReason: null,
  changeUsd: "-1000", activity: { BUY: 0, SELL: 1, TRANSFER_IN: 0, TRANSFER_OUT: 0, DIVIDEND: 0, FEE: 0 }, activityReason: null,
};

describe("tarjeta de resumen mensual", () => {
  it("aplica el rango a la evolución y presenta las métricas antes del cierre mensual", async () => {
    const supabase = {} as SupabaseClient;
    aggregate.mockResolvedValueOnce({
      summary: {
        ledgerStatus: "complete", ledgerIssues: [], equityUsd: "2200000", investedUsd: "2000000",
        realizedPnlUsd: "0", unrealizedPnlUsd: "200000", totalPnlUsd: "200000", returnPct: 10,
        twr: null, holdingsCount: 1, hasActiveTrades: true, isEstimated: true, isAnyStale: false, staleTickers: [],
      },
      monthlySummary: { kind: "summary", summary },
    });
    render(await DashboardDataLoader({ context: {
      kind: "active", supabase, user: { id: "user", aud: "authenticated", created_at: "", app_metadata: {}, user_metadata: {} }, options: [], portfolio: {
        portfolioId: "active", role: "OWNER", portfolio: { id: "active", name: "Activo", base_currency: "USD" },
      },
    }, searchParams: Promise.resolve({ from: "2024-10-01", to: "2024-12-31" }) }));
    expect(aggregate).toHaveBeenCalledWith("active", supabase, expect.objectContaining({
      evolutionFrom: "2024-10-01", evolutionTo: "2024-12-31", includeMonthlySummary: true,
    }));
    const metrics = await screen.findByTestId("summary-cards");
    expect(metrics.compareDocumentPosition(screen.getByTestId("monthly-summary")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(metrics).getByRole("status")).toHaveTextContent("Valores estimados");
    expect(screen.getByTestId("monthly-summary").querySelector('time[datetime="2025-01-31"]')).toBeVisible();
  });

  it("distingue cero y no disponible en la tarjeta", () => {
    const { rerender } = render(<MonthlySummaryCard result={{ kind: "summary", summary }} />);
    const card = screen.getByTestId("monthly-summary");
    expect(within(card).getByRole("heading", { name: "Resumen mensual", level: 2 })).toBeVisible();
    expect(Array.from(card.querySelectorAll("time"), (node) => node.dateTime)).toEqual([
      "2025-01-01", "2025-01-31", "2024-12-31", "2025-01-31",
    ]);
    expect(within(card).getByText("USD 1.000,00")).toBeVisible();
    expect(within(card).getByText("USD 0,00")).toBeVisible();
    expect(within(card).getByText("Cambio de valor").nextElementSibling).toHaveTextContent("-USD 1.000,00");
    const details = card.querySelector("details");
    expect(details).not.toHaveAttribute("open");
    fireEvent.click(within(card).getByText("Ver fechas de cierre y actividad"));
    expect(details).toHaveAttribute("open");
    expect(within(card).getByText(/Valor inicial: cierre del/).querySelector("time")).toHaveAttribute("datetime", "2024-12-31");
    expect(within(card).getByText(/Valor final: cierre del/).querySelector("time")).toHaveAttribute("datetime", "2025-01-31");
    expect(within(card).getByText(/cotizaciones históricas en USD/)).toHaveTextContent(/no es un cierre contable/);
    for (const [label, count] of [["Compras", "0"], ["Ventas", "1"], ["Transferencias entrantes de títulos", "0"],
      ["Transferencias salientes de títulos", "0"], ["Dividendos", "0"], ["Comisiones", "0"]]) {
      const term = within(card).getByText(label);
      expect(term.tagName).toBe("DT");
      expect(term.nextElementSibling).toHaveTextContent(count);
    }
    expect(card.querySelector("[tabindex], button, a, input")).toBeNull();
    expect(card).not.toHaveTextContent(/rentabilidad|ganancia|pérdida|depósitos|retiros|aportes|%/i);

    rerender(<MonthlySummaryCard result={{ kind: "summary", summary: {
      ...summary, openingValueUsd: null, openingReason: "NO_HISTORY", changeUsd: null,
    } }} />);
    expect(within(card).getAllByText("No disponible")).toHaveLength(2);
    expect(within(card).getByText(/No hay operaciones registradas hasta esa fecha/)).toBeVisible();
    expect(within(card).getByText("USD 0,00")).toBeVisible();
    expect(within(card).getByText("Ventas").nextElementSibling).toHaveTextContent("1");

    rerender(<MonthlySummaryCard result={{ kind: "summary", summary: { ...summary, closingValueUsd: "1320", changeUsd: "320" } }} />);
    expect(within(card).getByText("+USD 320,00")).toBeVisible();
  });

  it("explica los datos incompletos y distingue historial no verificado de ausencia", () => {
    const { rerender } = render(<MonthlySummaryCard result={{ kind: "summary", summary: {
      ...summary, openingValueUsd: null, closingValueUsd: null, changeUsd: null, activity: null,
      openingReason: "INCOMPLETE_TRADES", closingReason: "INCOMPLETE_TRADES", activityReason: "INCOMPLETE_TRADES",
    } }} />);
    expect(screen.getAllByText("No disponible")).toHaveLength(4);
    expect(screen.getByText(/datos de operaciones están incompletos/i)).toBeVisible();
    expect(screen.queryByText("USD 0,00")).not.toBeInTheDocument();
    rerender(<MonthlySummaryCard result={{ kind: "history-unverified" }} />);
    expect(screen.queryByTestId("monthly-summary")).not.toBeInTheDocument();
    expect(screen.getByText("No se pudo comprobar el historial del resumen mensual")).toBeVisible();
    rerender(<MonthlySummaryCard result={{ kind: "absent" }} />);
    expect(screen.queryByText(/No se pudo comprobar/)).not.toBeInTheDocument();
  });

  it("distingue moneda desconocida de precio faltante y atribuye la TRM si se usó", () => {
    const partial: MonthlyPortfolioSummary = {
      ...summary, openingValueUsd: "210", closingValueUsd: null, closingReason: "NO_PRICE", changeUsd: null, usesHistoricalTrm: true,
    };
    const { rerender } = render(<MonthlySummaryCard result={{ kind: "summary", summary: partial }} />);
    expect(screen.getByText(/Falta una cotización histórica verificable/)).toBeVisible();
    expect(screen.getByText(/TRM de la Superintendencia Financiera de Colombia/)).toBeVisible();
    expect(screen.getAllByText("No disponible")).toHaveLength(2);
    expect(screen.getByText("USD 210,00")).toBeVisible();
    expect(screen.getByText("Ventas").nextElementSibling).toHaveTextContent("1");

    rerender(<MonthlySummaryCard result={{ kind: "summary", summary: {
      ...summary, closingValueUsd: null, closingReason: "UNSUPPORTED_CURRENCY", changeUsd: null,
    } }} />);
    expect(screen.getByText(/moneda desconocida o no admitida en el catálogo/)).toBeVisible();
    expect(screen.queryByText(/Falta una cotización histórica verificable|TRM de la Superintendencia/)).not.toBeInTheDocument();
  });

  it("conserva el resumen al fallar y reintentar el gráfico", async () => {
    aggregate.mockClear();
    initialPhase.mockReturnValueOnce("error");
    let completeReload!: () => void;
    reload.mockReturnValueOnce(new Promise<void>((resolve) => { completeReload = resolve; }));
    const supabase = {} as SupabaseClient;
    aggregate.mockResolvedValueOnce({ monthlySummary: { kind: "summary", summary } });
    render(await DashboardDataLoader({ context: {
      kind: "active", supabase, user: { id: "user", aud: "authenticated", created_at: "", app_metadata: {}, user_metadata: {} }, options: [], portfolio: {
        portfolioId: "active", role: "OWNER", portfolio: { id: "active", name: "Activo", base_currency: "USD" },
      },
    } }));
    expect(aggregate).toHaveBeenCalledWith("active", supabase, expect.objectContaining({ includeMonthlySummary: true }));
    expect(demoAggregate).not.toHaveBeenCalled();
    const card = screen.getByTestId("monthly-summary");
    const original = card.textContent;
    expect(screen.getByRole("alert")).toHaveTextContent("Falló la gráfica");
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(reload).toHaveBeenCalledOnce();
    expect(screen.getByTestId("dashboard-reloading")).toBeVisible();
    expect(screen.getByTestId("monthly-summary")).toBe(card);
    expect(card.textContent).toBe(original);
    completeReload();
    await vi.waitFor(() => expect(screen.queryByTestId("dashboard-reloading")).not.toBeInTheDocument());
    expect(screen.getByTestId("dashboard-ready")).toBeVisible();
    expect(screen.getByTestId("monthly-summary")).toBe(card);
    expect(card.textContent).toBe(original);
    expect(aggregate).toHaveBeenCalledOnce();
  });

  it("permite reintentar la carga inicial sin mostrar datos internos", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      demoAggregate.mockRejectedValueOnce(new Error("datos internos"));
      render(await DashboardDataLoader({ context: { kind: "anonymous" } }));
      expect(screen.getByRole("alert")).toHaveTextContent("No se pudo cargar el portafolio.");
      expect(screen.queryByText("datos internos")).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
      expect(refresh).toHaveBeenCalledOnce();
    } finally {
      log.mockRestore();
    }
  });
});
