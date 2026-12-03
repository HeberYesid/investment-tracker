import { describe, expect, it } from "vitest";
import { parseChartHistoryResponse } from "../../../supabase/functions/_shared/yahoo";

function response(currency?: string, symbol?: string) {
  return { chart: { result: [{
    meta: { currency, symbol },
    timestamp: [Date.parse("2025-01-31T15:00:00Z") / 1000],
    indicators: { quote: [{ close: [40_000] }], adjclose: [{ adjclose: [38_000] }] },
  }] } };
}

describe("histórico de Yahoo", () => {
  it("conserva el cierre original y su moneda para normalizarlo después", () => {
    expect(parseChartHistoryResponse("TEST.CL", response("COP", "TEST.CL"))).toEqual({
      ok: true,
      value: [{ observedAt: "2025-01-31T15:00:00.000Z", price: 40_000, currency: "COP" }],
    });
  });

  it("rechaza el histórico sin moneda o con moneda incompatible", () => {
    expect(parseChartHistoryResponse("TEST", response(undefined, "TEST"))).toMatchObject({ ok: false });
    expect(parseChartHistoryResponse("TEST", response("GBp", "TEST"))).toMatchObject({ ok: false });
  });

  it.each([undefined, "OTHER.CL"])("rechaza un histórico en COP si el proveedor no acredita el símbolo (%s)", (symbol) => {
    expect(parseChartHistoryResponse("TEST.CL", response("COP", symbol))).toMatchObject({
      ok: false, error: { message: expect.stringContaining("símbolo") },
    });
  });
});
