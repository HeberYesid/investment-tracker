import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import AvanzadoPage from "./page";
import AvanzadoError from "./error";
import AvanzadoLayout from "./layout";
import { PageSkeleton } from "@/components/layout/page-skeleton";

const { loadAnnual, getContext, redirect } = vi.hoisted(() => ({
  loadAnnual: vi.fn(), getContext: vi.fn(), redirect: vi.fn((path) => { throw new Error(path); }),
}));

vi.mock("next/navigation", () => ({ redirect, usePathname: () => "/avanzado" }));
vi.mock("@/components/layout/main-navigation", () => ({ MainNavigation: () => <nav /> }));
vi.mock("@/lib/supabase/auth", () => ({ getPortfolioContext: getContext }));
vi.mock("@/lib/dashboard/annual-benchmark", () => ({ loadAnnualPortfolioBenchmark: loadAnnual }));

const supabase = {};

describe("/avanzado", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    getContext.mockResolvedValue({ kind: "active", portfolio: { portfolioId: "active" }, supabase });
  });

  it("renderiza una tabla de cuatro columnas con fechas, Parcial, cero y faltantes", async () => {
    loadAnnual.mockResolvedValue({ kind: "ready", rows: [
      { year: 2025, current: false, start: "2025-04-14", end: "2025-12-31", partial: true, portfolio: 0, sp500: 0.05, nasdaq: 0.1 },
      { year: 2026, current: true, start: "2025-12-31", end: null, partial: false, portfolio: null, sp500: null, nasdaq: null },
    ] });
    render(<AvanzadoLayout>{await AvanzadoPage()}</AvanzadoLayout>);
    expect(loadAnnual).toHaveBeenCalledExactlyOnceWith("active", supabase);
    expect(screen.getByRole("heading", { name: "Análisis avanzado del portafolio" })).toBeInTheDocument();
    expect(screen.getByRole("navigation")).toBeInTheDocument();
    const table = screen.getByRole("table", { name: "Rendimiento anual en USD" });
    expect(table).toHaveAccessibleDescription(/rendimiento encadenado.*cortes.*períodos parciales no se anualizan/i);
    expect(screen.getByText(/rendimiento encadenado entre los cortes/i)).toBeVisible();
    expect(screen.getAllByRole("table")).toHaveLength(1);
    expect(within(table).getAllByRole("columnheader").map((element) => element.textContent)).toEqual(["Año", "Mi portafolio", "S&P 500", "Nasdaq-100"]);
    const partial = within(table).getByRole("row", { name: /2025 Parcial/ });
    expect(partial.textContent).toContain("14/04/2025");
    const cells = within(partial).getAllByRole("cell");
    expect(within(partial).getAllByTestId(/^annual-return-/).map((cell) => cell.textContent?.replace(/\s/g, ""))).toEqual(["0%", "5%", "10%"]);
    expect(cells.map((cell) => cell.querySelector('[aria-hidden="true"]')?.textContent)).toEqual(["Mi portafolio", "S&P 500", "Nasdaq-100"]);
    expect(within(table).getAllByText("No disponible")).toHaveLength(3);
    expect(within(table).getByText("Sin corte final verificado")).toBeInTheDocument();
    expect(screen.getByText(/ambos índices reinvierten dividendos brutos/i)).toBeInTheDocument();
    expect(screen.queryByTestId("summary-cards")).not.toBeInTheDocument();
  });

  it("redirige antes de leer cuando no hay sesión o portafolio activo", async () => {
    getContext.mockResolvedValueOnce({ kind: "anonymous" }).mockResolvedValueOnce({ kind: "no-membership" });
    await expect(AvanzadoPage()).rejects.toThrow("/login");
    await expect(AvanzadoPage()).rejects.toThrow("/");
    expect(loadAnnual).not.toHaveBeenCalled();
  });

  it("conserva las dos acciones del vacío confirmado", async () => {
    loadAnnual.mockResolvedValue({ kind: "empty" });
    render(await AvanzadoPage());
    expect(screen.getByRole("link", { name: "Registrar operación" })).toHaveAttribute("href", "/trades/new");
    expect(screen.getByRole("link", { name: "Importar CSV" })).toHaveAttribute("href", "/import");
  });

  it("anuncia la carga y reintenta el segmento sin invocar un endpoint", async () => {
    const retry = vi.fn();
    const { unmount } = render(<PageSkeleton />);
    expect(screen.getByRole("status")).toHaveTextContent("Cargando comparación anual");
    unmount();
    render(<AvanzadoError retry={retry} />);
    expect(screen.getByRole("alert")).toHaveTextContent("No se pudo cargar la comparación anual");
    await userEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(retry).toHaveBeenCalledOnce();
  });
});
