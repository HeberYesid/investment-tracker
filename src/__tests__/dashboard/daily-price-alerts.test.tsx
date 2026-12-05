import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { DailyPriceAlerts } from "@/features/dashboard/daily-price-alerts";

it("muestra el movimiento, los precios originales y la cobertura parcial", () => {
  render(<DailyPriceAlerts moves={{ tracked: 2, evaluated: 1, alerts: [{
    assetId: "one", ticker: "ABC", percent: -5, currency: "COP", previousClose: "100",
    price: "95", observedAt: "2026-12-04T20:00:00Z",
  }] }} />);
  expect(screen.getByText("ABC bajó un 5 %")).toBeInTheDocument();
  expect(screen.getByText(/Cierre anterior 100 COP · Último precio 95 COP/)).toBeInTheDocument();
  expect(screen.getByText(/pendientes.*1/)).toBeInTheDocument();
});
