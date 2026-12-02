import { render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { BenchmarkChart } from "./benchmark-chart";

vi.mock("@/features/dashboard/sync-now-button", () => ({ SyncNowButton: () => null }));
vi.mock("@/lib/theme/theme-provider", () => ({ useTheme: () => ({ resolvedTheme: "light" }) }));

it("informa cobertura insuficiente y omite el botón PNG", () => {
  render(<BenchmarkChart comparison={{ points: [], years: [], summary: null }} benchmark={{
    symbol: "^GSPC", label: "S&P 500", normalizedTo: 100, from: "2025-01-31", to: "2025-01-31",
    points: [{ date: "2025-01-31", value: 100 }], lastObservedAt: "2025-01-31", isStale: false,
  }} />);
  expect(screen.getByTestId("benchmark-no-overlap")).toHaveTextContent("dos cierres comunes");
  expect(screen.queryByRole("button", { name: "Descargar gráfico" })).not.toBeInTheDocument();
});
