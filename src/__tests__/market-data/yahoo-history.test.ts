import { describe, expect, it } from "vitest";
import { parseChartHistoryResponse } from "../../../supabase/functions/_shared/yahoo";

function response(currency?: string) {
  return { chart: { result: [{
    meta: { currency },
    timestamp: [Date.parse("2025-01-31T15:00:00Z") / 1000],
    indicators: { quote: [{ close: [40_000] }], adjclose: [{ adjclose: [38_000] }] },
  }] } };
}

describe("histórico de Yahoo", () => {
  it("conserva el cierre original y su moneda para normalizarlo después", () => {
    expect(parseChartHistoryResponse("TEST.CL", response("COP"))).toEqual({
      ok: true,
      value: [{ observedAt: "2025-01-31T15:00:00.000Z", price: 40_000, currency: "COP" }],
    });
  });

  it("rechaza el histórico sin moneda o con moneda incompatible", () => {
    expect(parseChartHistoryResponse("TEST", response())).toMatchObject({ ok: false });
    expect(parseChartHistoryResponse("TEST", response("GBp"))).toMatchObject({ ok: false });
  });
});
