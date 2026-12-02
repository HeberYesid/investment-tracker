import { createClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import { loadAnnualPortfolioBenchmark } from "@/lib/dashboard/annual-benchmark";
import type { LedgerTrade } from "@/lib/calculations/position-ledger";
import type { ReadPublicHistory } from "@/lib/market-data/annual-history";

const a = "20000000-0000-4000-8000-000000000001";
const b = "20000000-0000-4000-8000-000000000002";
const security = "30000000-0000-4000-8000-000000000001";
const broker = "40000000-0000-4000-8000-000000000001";
const asOf = new Date("2025-01-08T22:00:00Z");

function trade(id: number, date: string, price: string, trade_type = "BUY"): LedgerTrade & { assets: { yahoo_symbol: string; exchange: string; currency: string } } {
  return { id: `50000000-0000-4000-8000-${String(id).padStart(12, "0")}`, asset_id: security, broker_id: broker,
    trade_date: date, quantity: "1", price_usd: price, commission_usd: "0", trade_type, deleted_at: null,
    assets: { yahoo_symbol: "SINT", exchange: "NYSE", currency: "USD" } };
}

const source = vi.fn<ReadPublicHistory>(async (range) => {
  const sessions = ["2023-12-29", "2024-12-30", "2024-12-31", "2025-01-08"].map((date) => ({ date, closeAt: `${date}T21:00:00Z` }));
  return { calendar: { from: range.from, to: range.to, sessions, closedDates: ["2023-12-30", "2023-12-31"] }, series: [
    ...["^SP500TR", "XNDX"].map((symbol) => ({ symbol, variant: "gross-total-return", currency: "USD", points: sessions.map(({ date }) => ({ date, value: "100" })) })),
    { symbol: "SINT", exchange: "NYSE", variant: "close-excluding-dividends", currency: "USD",
      points: [...sessions, { date: "2025-01-07", closeAt: "2025-01-07T21:00:00Z" }].map((session) => ({ ...session, value: "100", quantityBasisVerified: true })) },
  ] };
});

function client(rows: Record<string, ReturnType<typeof trade>[]>, options: { truncated?: boolean; error?: boolean } = {}) {
  const fetch = vi.fn(async (input: RequestInfo | URL) => {
    const url = new URL(input instanceof Request ? input.url : input.toString());
    expect(url.pathname).toBe("/rest/v1/trades");
    expect(url.searchParams.get("deleted_at")).toBe("is.null");
    const id = url.searchParams.get("portfolio_id")!.slice(3);
    if (options.error) return Response.json({ message: "detalle privado" }, { status: 400 });
    const entries = (rows[id] ?? []).filter(({ deleted_at }) => deleted_at === null);
    if (url.searchParams.get("select") === "trade_date") return Response.json(entries.slice(0, 1));
    const returned = options.truncated ? entries.slice(1) : entries;
    return Response.json(returned, { headers: { "Content-Range": returned.length ? `0-${returned.length - 1}/${entries.length}` : `*/${entries.length}` } });
  });
  return createClient("http://127.0.0.1:9011", "public-synthetic", { global: { fetch }, auth: { persistSession: false } });
}

describe("carga anual privada", () => {
  it("aísla dos portafolios con el mismo símbolo, incluye lo vendido y excluye borrados", async () => {
    const supabase = client({ [a]: [trade(1, "2024-12-31", "100"), trade(2, "2025-01-08", "100", "SELL"),
      { ...trade(4, "2023-12-31", "100"), deleted_at: "2024-02-01" }], [b]: [trade(3, "2024-12-31", "80")] });
    source.mockClear();
    const first = await loadAnnualPortfolioBenchmark(a, supabase, asOf, source);
    const second = await loadAnnualPortfolioBenchmark(b, supabase, asOf, source);
    expect(first).toMatchObject({ kind: "ready", rows: [{ portfolio: 0 }, { portfolio: 0 }] });
    expect(second).toMatchObject({ kind: "ready", rows: [{ portfolio: expect.closeTo(0.25) }, { portfolio: 0 }] });
    expect(source.mock.calls).toEqual(Array.from({ length: 2 }, () => [
      { from: "2023-12-01", to: "2025-01-08", assets: [{ symbol: "SINT", exchange: "NYSE", currency: "USD" }] }, expect.any(AbortSignal),
    ]));
    expect(JSON.stringify(first)).not.toMatch(/50000000|30000000|SINT|detalle privado/);
  });

  it("distingue vacío confirmado, truncamiento y error recuperable", async () => {
    expect(await loadAnnualPortfolioBenchmark(a, client({}), asOf, source)).toEqual({ kind: "empty" });
    const rows = { [a]: [trade(1, "2024-12-30", "100"), trade(2, "2025-01-08", "100")] };
    const partial = await loadAnnualPortfolioBenchmark(a, client(rows, { truncated: true }), asOf, source);
    expect(partial).toMatchObject({ kind: "ready", rows: [{ year: 2024, partial: false, portfolio: null, sp500: 0 }, { year: 2025, portfolio: null }] });
    await expect(loadAnnualPortfolioBenchmark(a, client(rows, { error: true }), asOf, source)).rejects.toThrow("No se pudo leer el historial del portafolio.");
  });
});
