import { expect, it } from "vitest";
import { syntheticAnnualHistory } from "../../fixtures/annual-history.mjs";

it("mantiene los niveles sintéticos de los índices en rangos solapados", () => {
  const history = (from: string) => syntheticAnnualHistory(new URLSearchParams({ from, to: "2025-01-06" }), new Map());
  const longer = history("2024-12-27");
  const shorter = history("2024-12-30");
  expect(shorter.series.map(({ points }) => points)).toEqual(longer.series.map(({ points }) => points.slice(1)));
});
