import assert from "node:assert/strict";
import { createClient } from "npm:@supabase/supabase-js@2";
import { syncAssetPriceHistory } from "./sync.ts";
import { fetchYahooHistory } from "../_shared/yahoo.ts";
import { handlePriceHistoryRequest } from "./handler.ts";

const copId = "10000000-0000-4000-8000-000000000001";
const usdId = "10000000-0000-4000-8000-000000000002";
const soldId = "10000000-0000-4000-8000-000000000003";
const wrongId = "10000000-0000-4000-8000-000000000004";
const wrongCurrencyId = "10000000-0000-4000-8000-000000000005";
const noCurrencyId = "10000000-0000-4000-8000-000000000006";
const opening = "2024-11-29";
const closing = "2024-12-31";
const now = new Date("2025-01-01T00:30:00Z");

Deno.test("PRICES_HISTORY recupera COP fuera de las filas antiguas, conserva USD y reintenta TRM faltante", async () => {
  const originalFetch = globalThis.fetch;
  const saved = new Map<string, Record<string, string>>();
  const verifiedSymbols = new Set<string>();
  const yahooSymbols: string[] = [];
  const trmQueries: string[] = [];
  const cursors: Array<string | null> = [];
  let trmAvailable = false;
  let trmRequestFails = false;
  const assets: Record<string, string> = {
    [copId]: "MIX.CL", [usdId]: "USD", [soldId]: "MIX.CL", [wrongId]: "WRONG.CL",
    [wrongCurrencyId]: "WRONG-CURRENCY.CL", [noCurrencyId]: "NO-CURRENCY.CL",
  };

  const syntheticFetch: typeof fetch = async (input, init) => {
    const request = new Request(input, init);
    const { pathname, searchParams } = new URL(request.url);
    if (pathname.includes("/finance/chart/")) {
      const symbol = pathname.split("/").at(-1)!;
      yahooSymbols.push(symbol);
      const days = ["2024-11-22", "2024-11-25", "2024-11-26", "2024-11-27", "2024-11-28", opening, closing, "2025-01-01"];
      const currency = symbol === "NO-CURRENCY.CL" ? undefined : symbol === "USD" || symbol === "WRONG-CURRENCY.CL" ? "USD" : "COP";
      const json = JSON.stringify({ chart: { result: [{
        meta: { symbol: symbol === "WRONG.CL" ? "OTHER.CL" : symbol, currency },
        timestamp: days.map((day) => Date.parse(`${day}T14:30:00Z`) / 1000),
        indicators: {
          quote: [{ close: [9000, 1, 9000, 9000, 9000, 4100, 6100, 9999] }],
          adjclose: [{ adjclose: [9000, 0.000000001, 9000, 9000, 9000, 4000, 6000, 9999] }],
        },
      }] } });
      return new Response(json.replace(",4000,6000,", ",4000.0000199999999,6000,"), { headers: { "Content-Type": "application/json" } });
    }
    if (pathname === "/resource/32sa-8pi3.json") {
      trmQueries.push(searchParams.get("$where")!);
      if (trmRequestFails) return Response.json({}, { status: 503 });
      const rate = (valor: string, from: string, to = from) => ({ valor, vigenciadesde: `${from}T00:00:00.000`, vigenciahasta: `${to}T00:00:00.000` });
      return Response.json([
        rate("9000", "2024-11-22"), rate("4000", "2024-11-25"), rate("0", "2024-11-26"), rate("3000", "2024-11-27", "2024-11-28"),
        rate("3500", "2024-11-27", "2024-11-28"), rate("4000", opening), rate("2500", "2024-11-30", "2024-12-01"),
        ...(trmAvailable ? [rate("3000", closing)] : []), rate("1", "2025-01-01"),
      ]);
    }
    if (pathname.endsWith("/trades")) {
      if (!searchParams.has("trade_date")) {
        return Response.json((searchParams.get("offset") === "0" ? [copId, usdId] : [])
          .map((asset_id) => ({ asset_id, assets: { yahoo_symbol: assets[asset_id] } })));
      }
      assert.equal(searchParams.get("trade_date"), `lte.${closing}`);
      assert.equal(searchParams.get("deleted_at"), "is.null");
      assert.equal(searchParams.get("assets.currency"), "eq.COP");
      assert.equal(searchParams.get("assets.yahoo_symbol"), "not.is.null");
      assert.equal(searchParams.get("order"), "asset_id.asc");
      const cursor = searchParams.get("asset_id");
      cursors.push(cursor);
      const asset_id = [copId, soldId, wrongId, wrongCurrencyId, noCurrencyId].find((id) => !cursor || id > cursor.slice(3));
      return Response.json(asset_id ? [{ asset_id, assets: { yahoo_symbol: assets[asset_id] } }] : []);
    }
    if (pathname.endsWith("/rpc/insert_verified_price_history")) {
      const { p_asset_id, p_symbol, p_points } = await request.json();
      assert.equal(p_symbol, assets[p_asset_id]);
      assert(p_points.some(({ price }: { price: number }) => price === 4100));
      assert(!p_points.some(({ price }: { price: number }) => price === 4000 || price === 9999));
      if (p_asset_id === copId) return Response.json({ inserted: 0, rejected: p_points.length });
      verifiedSymbols.add(p_asset_id);
      return Response.json({ inserted: p_points.length, rejected: 0 });
    }
    if (pathname.endsWith("/monthly_cop_prices")) {
      assert.equal(searchParams.get("on_conflict"), "asset_id,yahoo_symbol,quote_date");
      assert.match(request.headers.get("prefer")!, /resolution=ignore-duplicates/);
      const rows = await request.json() as Array<Record<string, string>>;
      if (rows.some(({ quote_date }) => quote_date === "2024-11-25")) {
        return Response.json({ code: "23514", message: "La conversión redondea a cero" }, { status: 400 });
      }
      const inserted = [];
      for (const row of rows) {
        const key = `${row.asset_id}/${row.quote_date}`;
        if (saved.has(key)) continue;
        inserted.push({ asset_id: row.asset_id });
        saved.set(key, row);
      }
      return Response.json(inserted, { status: 201 });
    }
    throw new Error(`Ruta inesperada: ${pathname}`);
  };

  globalThis.fetch = syntheticFetch;
  try {
    const client = createClient("http://127.0.0.1:55421", "prueba-local", {
      auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: syntheticFetch },
    });
    const first = await syncAssetPriceHistory(client, now);
    for (const invalidId of [wrongId, wrongCurrencyId, noCurrencyId]) {
      assert(first.errors.some(({ assetId, message }) => assetId === invalidId && message.includes("no confirmó")), JSON.stringify(first.errors));
    }
    assert(first.errors.some(({ assetId, message }) => assetId === copId && /2024-11-25.*2024-11-26.*2024-11-27.*2024-11-28/.test(message)));
    assert.deepEqual([...verifiedSymbols], [usdId]);
    assert.deepEqual(cursors, [null, ...[copId, soldId, wrongId, wrongCurrencyId, noCurrencyId].map((id) => `gt.${id}`)]);
    assert.deepEqual([...saved.keys()].sort(), [`${copId}/${opening}`, `${soldId}/${opening}`]);
    assert.deepEqual(saved.get(`${copId}/${opening}`), {
      asset_id: copId, yahoo_symbol: "MIX.CL", quote_date: opening, price_cop: "4000.0000199999999", trm: "4000",
      trm_valid_from: opening, trm_valid_to: opening,
    });
    assert.equal(yahooSymbols.filter((symbol) => symbol === "MIX.CL").length, 1);
    assert.equal(trmQueries.length, 1);
    assert.match(trmQueries[0], /2024-11-23.*2024-11-30.*2024-12-24.*2024-12-31/);

    trmAvailable = true;
    const second = await syncAssetPriceHistory(client, now);
    assert.equal(second.errors.some(({ assetId, message }) => assetId === copId && message.includes(closing)), false);
    assert.deepEqual([...saved.keys()].sort(), [`${copId}/${opening}`, `${copId}/${closing}`, `${soldId}/${opening}`, `${soldId}/${closing}`]);
    assert.equal(saved.get(`${copId}/${closing}`)?.trm, "3000");
    await syncAssetPriceHistory(client, now);
    assert.equal(saved.size, 4);

    trmRequestFails = true;
    verifiedSymbols.clear();
    const failedTrm = await syncAssetPriceHistory(client, now);
    assert(failedTrm.errors.some(({ message }) => message.includes("503")));
    assert.deepEqual([...verifiedSymbols], [usdId]);
    assert.equal(saved.size, 4);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

Deno.test("el histórico general de Yahoo no adopta el plazo del trabajador mensual", async () => {
  const original = globalThis.fetch;
  globalThis.fetch = (_input, init) => {
    assert.equal(init && "signal" in init ? init.signal : undefined, undefined);
    return Promise.resolve(Response.json({ chart: { result: [{
      meta: { symbol: "^GSPC", currency: "USD" },
      timestamp: [Date.parse(`${opening}T14:30:00Z`) / 1000],
      indicators: { quote: [{ close: [123.45] }] },
    }] } }));
  };
  try {
    assert.deepEqual(await fetchYahooHistory("^GSPC"), { ok: true, value: [{ observedAt: `${opening}T14:30:00.000Z`, price: 123.45, currency: "USD" }] });
  } finally {
    globalThis.fetch = original;
  }
});

Deno.test("el lote rechaza un POST fuera del despacho antes de acceder a la base", async () => {
  const response = await handlePriceHistoryRequest(new Request("http://localhost/functions/v1/sync-asset-prices-history", { method: "POST" }));
  assert.equal(response.status, 401);
});
