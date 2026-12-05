import { describe, expect, it } from "vitest";
import { dailyPriceMoves } from "@/lib/dashboard/daily-price-moves";
import { parseChartResponse } from "../../../supabase/functions/_shared/yahoo";
import type { LedgerPosition } from "@/lib/calculations/position-ledger";

const now = new Date("2026-12-04T19:00:00Z");
const holding: LedgerPosition = { assetId: "a", brokerId: "b",
  asset: { id: "a", ticker: "TEST", name: null, sector: null, country: null },
  balance: { quantity: 1n, cost: 0n, realized: 0n } };
const quote = { asset_id: "a", source: "YAHOO", price_usd: "1", price: "105", previous_close: "100",
  currency: "COP", observed_at: now.toISOString(), delayed_until: null };
describe("alertas por sesión", () => {
  it.each([["105", 5], ["95", -5], ["104.99999999", null], ["95.00000001", null]])(
    "compara %s en moneda original antes de redondear", (price, percent) => {
      const moves = dailyPriceMoves([holding, { ...holding, brokerId: "b2" }], [{ ...quote, price: String(price) }], now);
      expect(moves.tracked).toBe(1);
      expect(moves.evaluated).toBe(1);
      expect(moves.alerts.map(a => a.percent)).toEqual(percent === null ? [] : [percent]);
    });
  it.each([{ previous_close: null }, { previous_close: "0" }, { source: "PRICE_HISTORY" },
    { observed_at: "2026-12-03T19:00:00Z" }, { delayed_until: "2026-12-05T00:00:00Z" }])(
    "omite observaciones no comparables", (patch) => {
      expect(dailyPriceMoves([holding], [{ ...quote, ...patch }], now)).toEqual({ tracked: 1, evaluated: 0, alerts: [] });
    });
  it("omite posiciones cerradas", () => {
    expect(dailyPriceMoves([{ ...holding, balance: { quantity: 0n, cost: 0n, realized: 0n } }], [quote], now).tracked).toBe(0);
  });
  it("requiere cotización regular, hora y símbolo del activo para guardar el cierre", () => {
    const meta = { symbol: "TEST", currency: "COP", regularMarketTime: 1700000000, regularMarketPrice: 105, chartPreviousClose: 100 };
    const parse = (fields: object) => parseChartResponse("TEST", { chart: { result: [{ meta: fields }] } });
    expect(parse(meta)).toMatchObject({ ok: true, value: { previousClose: 100 } });
    for (const patch of [{ symbol: "OTHER" }, { regularMarketTime: undefined }, { regularMarketPrice: undefined, delayedPrice: 105 }]) {
      const result = parse({ ...meta, ...patch });
      expect(result.ok && result.value.previousClose).toBeUndefined();
    }
  });
});
