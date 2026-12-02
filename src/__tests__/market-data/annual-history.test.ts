import { describe, expect, it, vi } from "vitest";
import { historicalInstrumentKey, readAnnualMarketHistory } from "@/lib/market-data/annual-history";

const range = { from: "2025-12-31", to: "2026-01-05" };
const asset = { symbol: "SINT.CL", exchange: "BVC", currency: "COP" as const };
const session = { date: "2025-12-31", closeAt: "2025-12-31T21:00:00Z" };
const calendar = { ...range, sessions: [session, { date: "2026-01-05", closeAt: "2026-01-05T21:00:00Z" }] };
const point = { date: session.date, value: "100" };

describe("lectura histórica anual", () => {
  it("acepta solo variantes brutas en USD y descarta fechas o niveles ambiguos", async () => {
    const source = vi.fn(async () => ({ calendar, series: [
      { symbol: "^GSPC", variant: "price", currency: "USD", points: [point] },
      { symbol: "^SP500TR", variant: "gross-total-return", currency: "USD", points: [
        point, { ...point, value: "110" }, { date: "2026-01-02", value: "101" }, { date: "2026-01-05", value: "105" },
      ] },
      { symbol: "XNDX", variant: "gross-total-return", currency: "COP", points: [point] },
    ] }));
    const data = await readAnnualMarketHistory(range, [asset, asset], source);

    expect(source).toHaveBeenCalledWith({ ...range, assets: [asset] }, expect.any(AbortSignal));
    expect([...data.sp500]).toEqual([["2026-01-05", "105"]]);
    expect(data.nasdaq.size).toBe(0);
  });

  it("requiere símbolo, mercado, base de títulos y una TRM única en la fecha", async () => {
    const price = { ...asset, variant: "close-excluding-dividends", points: [
      { ...point, closeAt: session.closeAt, value: "400000", quantityBasisVerified: true },
      { date: "2026-01-02", closeAt: "2026-01-02T21:00:00Z", value: "400000", quantityBasisVerified: true },
      { date: "2026-01-05", closeAt: "2026-01-05T21:00:00Z", value: "400000", quantityBasisVerified: false },
    ] };
    const data = await readAnnualMarketHistory(range, [asset], async () => ({ calendar,
      series: [{ ...price, exchange: "NYSE" }, price, { ...price, symbol: "OTHER" }],
      fx: [{ from: "2025-12-31", to: "2026-01-01", copPerUsd: "4000" }],
    }));

    const prices = data.assets.get(historicalInstrumentKey(asset))!;
    expect(data.assets.size).toBe(1);
    expect([...prices.closes]).toEqual([["2025-12-31", { value: "400000" }], ["2026-01-02", { value: "400000" }]]);
    expect(data.fx.get("2025-12-31")).toBe("4000");
    expect(data.fx.has("2026-01-02")).toBe(false);
  });

  it("degrada el payload incompleto, la fuente ausente y el tiempo de espera", async () => {
    vi.useFakeTimers();
    try {
      const incomplete = await readAnnualMarketHistory(range, [], async () => ({ calendar: { ...calendar, from: "2026-01-01" } }));
      const disconnected = await readAnnualMarketHistory(range, []);
      const pending = readAnnualMarketHistory(range, [], () => new Promise(() => {}));
      await vi.advanceTimersByTimeAsync(4000);
      expect([incomplete, disconnected, await pending].map((data) => data.calendar)).toEqual([null, null, null]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("respeta el cierre anticipado y no toma una vela intradía antes de esa hora", async () => {
    const early = { date: "2026-01-05", closeAt: "2026-01-05T18:00:00Z" };
    const source = async () => ({ calendar: { ...range, sessions: [session, early] }, series: [
      { symbol: "XNDX", variant: "gross-total-return", currency: "USD", points: [point, { date: early.date, value: "105" }] },
    ] });
    const before = await readAnnualMarketHistory(range, [], source, new Date("2026-01-05T17:59:59Z"));
    const atClose = await readAnnualMarketHistory(range, [], source, new Date(early.closeAt));
    expect(before.nasdaq.has(early.date)).toBe(false);
    expect(atClose.nasdaq.get(early.date)).toBe("105");
  });
});
