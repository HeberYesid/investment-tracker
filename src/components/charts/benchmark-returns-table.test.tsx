import { render, screen, within } from "@testing-library/react";
import { expect, it } from "vitest";
import { BenchmarkReturnsTable } from "./benchmark-returns-table";

it("usa el fin común y omite la diferencia anual cuando faltan cierres", () => {
  render(<BenchmarkReturnsTable comparison={{ points: [], summary: null, years: [
    { year: 2025, isYtd: true, from: "2024-12-31", to: "2025-04-30", portfolio: 0, benchmark: 10 },
    { year: 2024, isYtd: false, from: null, to: null, portfolio: null, benchmark: null },
  ] }} />);
  expect(within(screen.getByRole("row", { name: /YTD 2025/ })).getByText(/30.*abr/)).toBeInTheDocument();
  expect(screen.getByText("-10 pp")).toBeInTheDocument();
  expect(within(screen.getByRole("row", { name: /^2024/ })).getAllByText("—")).toHaveLength(4);
});
