import { describe, expect, it } from "vitest";
import { calculateAnnualBenchmark } from "@/lib/calculations/annual-benchmark";
import type { LedgerTrade } from "@/lib/calculations/position-ledger";
import type { AnnualMarketHistory } from "@/lib/market-data/annual-history";

const security = "30000000-0000-4000-8000-000000000001";
const broker = "40000000-0000-4000-8000-000000000001";
const otherBroker = "40000000-0000-4000-8000-000000000002";
const sessions = ["2022-12-30", "2023-04-14", "2023-12-29", "2024-12-31", "2025-04-25", "2025-04-28", "2025-04-29"];
const now = new Date("2025-04-29T18:00:00Z");
let nextId = 0;

function trade(date: string, type: string, quantity = "1", price = "100", commission = "0", brokerId = broker): LedgerTrade {
  return {
    id: `50000000-0000-4000-8000-${String(++nextId).padStart(12, "0")}`,
    trade_date: date, trade_type: type, asset_id: security, broker_id: brokerId,
    quantity, price_usd: price, commission_usd: commission, deleted_at: null,
  };
}

function history(closes: Record<string, string>, calendar: string[] = sessions): AnnualMarketHistory {
  return {
    calendar: { from: "2022-12-01", to: "2025-04-29", closedDates: new Set(["2022-12-31", "2023-12-30", "2023-12-31"]),
      sessions: calendar.map((date) => ({ date, closeAt: `${date}T20:00:00Z` })) },
    sp500: new Map(calendar.map((date, index) => [date, String(95 + index * 5)])),
    nasdaq: new Map(calendar.map((date, index) => [date, String(180 + index * 20)])),
    assets: new Map([["SINT:NYSE:USD", { currency: "USD", closedDates: new Set(), closes: new Map(Object.entries(closes).map(([date, value]) => [date, { value }])) }]]),
    fx: new Map(),
  };
}

function calculate(trades: LedgerTrade[], market: AnnualMarketHistory, complete = true, firstRecordedDate = trades[0].trade_date) {
  return calculateAnnualBenchmark({ trades, market, marketKeysByAsset: new Map([[security, "SINT:NYSE:USD"]]), firstRecordedDate, complete, asOf: now });
}

describe("comparación anual y cortes", () => {
  it("muestra primer año parcial y usa los mismos cierres y los dos niveles de retorno total", () => {
    const rows = calculate([trade("2023-04-15", "BUY")], history({ "2023-04-15": "100", "2023-12-29": "100", "2024-12-31": "100", "2025-04-25": "100" }));
    expect(rows.map(({ year, start, end, partial }) => [year, start, end, partial])).toEqual([
      [2023, "2023-04-14", "2023-12-29", true],
      [2024, "2023-12-29", "2024-12-31", false],
      [2025, "2024-12-31", "2025-04-25", false],
    ]);
    expect(rows[0]).toMatchObject({ portfolio: 0, sp500: 0.05, nasdaq: 0.1 });
  });

  it("retrocede solo el cierre vigente si llega tarde un índice y excluye sesiones abiertas", () => {
    const data = history({ "2024-12-31": "100", "2025-04-25": "100", "2025-04-28": "101", "2025-04-29": "120" });
    data.nasdaq.delete("2025-04-28");
    const row = calculate([trade("2024-12-31", "BUY")], data).at(-1);
    expect(row).toMatchObject({ year: 2025, end: "2025-04-25", portfolio: 0 });
  });

  it("conserva cada año y separa un índice faltante de un cierre anual sin comprobar", () => {
    const data = history({ "2023-04-15": "100", "2023-12-29": "100", "2024-12-31": "100" });
    data.nasdaq.delete("2023-12-29");
    const trades = [trade("2023-04-15", "BUY"), trade("2024-12-31", "SELL")];
    expect(calculate(trades, data)[0]).toMatchObject({ portfolio: 0, sp500: 0.05, nasdaq: null });
    data.calendar!.to = "2024-10-01";
    const rows = calculate(trades, data);
    expect(rows.map(({ year }) => year)).toEqual([2023, 2024, 2025]);
    expect(rows[1]).toMatchObject({ end: null, portfolio: null, sp500: null, nasdaq: null });
  });

  it("no adelanta el corte si falta la última sesión aunque el rango coincida", () => {
    const data = history({}, [...sessions.filter((date) => date !== "2024-12-31"), "2024-12-30"].sort());
    const rows = calculate([trade("2023-04-15", "BUY")], data);
    expect(rows[1]).toMatchObject({ end: null, sp500: null, nasdaq: null });
    expect(rows[2]).toMatchObject({ start: null, sp500: null, nasdaq: null });
  });

  it("no confunde la primera fila truncada con el comienzo de la exposición", () => {
    const rows = calculate([trade("2024-12-31", "BUY")], history({}), false, "2023-01-01");
    expect(rows[0]).toMatchObject({ year: 2023, start: "2022-12-30", partial: false, portfolio: null });
  });
});

describe("rendimiento de las posiciones", () => {
  it("encadena una compra grande sin diluir la ganancia previa", () => {
    const trades = [trade("2023-12-29", "BUY"), trade("2024-12-31", "BUY", "9", "120")];
    const prices = { "2023-12-29": "100", "2024-12-30": "120", "2024-12-31": "120" };
    expect(calculate(trades, history(prices))[1].portfolio).toBeCloseTo(0.2);
  });

  it("incluye transferencias por cierre, ventas brutas y conserva 0 % al liquidar", () => {
    const trades = [trade("2023-12-29", "BUY", "2"), trade("2024-12-30", "TRANSFER_OUT", "1", "0"),
      trade("2024-12-30", "TRANSFER_IN", "1", "0", "0", otherBroker), trade("2024-12-31", "SELL"), trade("2024-12-31", "SELL", "1", "100", "0", otherBroker)];
    const prices = { "2023-12-29": "100", "2024-12-27": "100", "2024-12-30": "100", "2024-12-31": "100" };
    const data = history(prices);
    data.assets.get("SINT:NYSE:USD")!.closedDates = new Set(["2024-12-28", "2024-12-29"]);
    expect(calculate(trades, data)[1].portfolio).toBe(0);
  });

  it("reconoce una vez un dividendo de USD 5 y un coste de USD 2", () => {
    const trades = [trade("2023-12-29", "BUY"), trade("2024-12-31", "DIVIDEND", "1", "5", "1"), trade("2024-12-31", "FEE", "0", "0", "1")];
    const prices = { "2023-12-29": "100", "2024-12-30": "100", "2024-12-31": "100" };
    expect(calculate(trades, history(prices))[1].portfolio).toBeCloseTo(0.03);
  });

  it("incluye una comisión separada el mismo día que se liquida la posición", () => {
    const trades = [trade("2023-12-29", "BUY"), trade("2024-12-31", "SELL"), trade("2024-12-31", "FEE", "0", "0", "2")];
    const data = history({ "2023-12-29": "100", "2024-12-30": "100" });
    expect(calculate(trades, data)[1].portfolio).toBeCloseTo(-0.02);
  });

  it("distingue el cero exacto de una caída muy grande seguida de recuperación", () => {
    const trades = [trade("2023-12-29", "BUY", "1", "1000000000"), trade("2024-12-31", "FEE", "0", "0", "0.00000001")];
    const data = history({ "2023-12-29": "1000000000", "2024-12-30": "0.00000001", "2024-12-31": "1000000000" });
    expect(calculate(trades, data)[1].portfolio).toBeCloseTo(0);
    expect(calculate([trade("2023-12-29", "BUY"), trade("2024-12-31", "SELL", "1", "0")],
      history({ "2023-12-29": "100", "2024-12-30": "100" }))[1].portfolio).toBe(-1);
  });

  it("convierte el mismo cierre COP a USD con la vigencia de cada corte", () => {
    const data = history({});
    const asset = data.assets.get("SINT:NYSE:USD")!;
    asset.currency = "COP";
    asset.closes.set("2023-12-29", { value: "400000" });
    asset.closes.set("2024-12-31", { value: "400000" });
    data.fx.set("2023-12-29", "4000");
    data.fx.set("2024-12-31", "5000");
    expect(calculate([trade("2023-12-29", "BUY")], data)[1].portfolio).toBeCloseTo(-0.2);
    asset.closes.delete("2024-12-31");
    expect(calculate([trade("2023-12-29", "BUY")], data)[1].portfolio).toBeNull();
  });

  it("valora un feriado interno COP con el cierre previo y la TRM del día", () => {
    const data = history({ "2023-12-29": "400000", "2024-12-27": "400000", "2024-12-31": "400000" });
    const asset = data.assets.get("SINT:NYSE:USD")!;
    asset.currency = "COP";
    asset.closedDates = new Set(["2024-12-28", "2024-12-29", "2024-12-30"]);
    for (const date of ["2023-12-29", "2024-12-29", "2024-12-30", "2024-12-31"]) data.fx.set(date, "4000");
    const trades = [trade("2023-12-29", "BUY"), trade("2024-12-30", "DIVIDEND", "1", "5")];
    expect(calculate(trades, data)[1].portfolio).toBeCloseTo(0.05);
  });

  it("no fabrica rendimiento ante denominador cero, orden ambiguo o cierre faltante", () => {
    const data = history({ "2023-12-29": "100", "2024-12-30": "100", "2024-12-31": "100" });
    expect(calculate([trade("2023-12-29", "FEE", "0", "0", "2"), trade("2024-12-31", "FEE", "0", "0", "2")], data)[1].portfolio).toBeNull();
    expect(calculate([trade("2023-12-29", "BUY"), trade("2024-12-31", "BUY"), trade("2024-12-31", "SELL", "2")], data)[1].portfolio).toBeNull();
    data.assets.get("SINT:NYSE:USD")!.closes.delete("2024-12-30");
    expect(calculate([trade("2023-12-29", "BUY"), trade("2024-12-31", "BUY")], data)[1].portfolio).toBeNull();
  });

  it("neutraliza la compra y la venta del mismo día si el saldo inicial cubre la salida", () => {
    const trades = [trade("2023-12-29", "BUY"), trade("2024-12-31", "BUY"), trade("2024-12-31", "SELL")];
    expect(calculate(trades, history({ "2023-12-29": "100", "2024-12-30": "100", "2024-12-31": "100" }))[1].portfolio).toBe(0);
  });

  it("ignora operaciones sin efecto económico al elegir valoraciones internas", () => {
    const trades = [trade("2023-12-29", "BUY"), trade("2024-07-15", "FEE", "0", "0")];
    expect(calculate(trades, history({ "2023-12-29": "100", "2024-12-31": "110" }))[1].portfolio).toBeCloseTo(0.1);
  });
});
