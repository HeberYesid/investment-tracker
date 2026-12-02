import type { ServiceClient } from "../_shared/supabase.ts";
import { fetchHistoricalTrm, findHistoricalTrm, type PriceWindow } from "../_shared/historical-trm.ts";
import type { fetchYahooHistoryForAsset } from "../_shared/yahoo.ts";

type CopAsset = { asset_id: string; yahoo_symbol: string };
type CopTrade = { asset_id: string; assets: { yahoo_symbol: string } | Array<{ yahoo_symbol: string }> };
type CopPriceInsert = CopAsset & { quote_date: string; price_cop: string; trm: string; trm_valid_from: string; trm_valid_to: string };

export function getMonthlyWindows(now: Date): [PriceWindow, PriceWindow] {
  const closing = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 0));
  const opening = new Date(Date.UTC(closing.getUTCFullYear(), closing.getUTCMonth(), 0));
  const window = (date: Date) => {
    const through = date.toISOString().slice(0, 10);
    date.setUTCDate(date.getUTCDate() - 7);
    return { from: date.toISOString().slice(0, 10), through };
  };
  return [window(opening), window(closing)];
}

export async function listMonthlyCopAssets(supabase: ServiceClient, endDate: string): Promise<CopAsset[]> {
  const assets = new Map<string, CopAsset>();
  let cursor: string | undefined;
  while (true) {
    const query = supabase.from("trades")
      .select("asset_id, assets!inner(yahoo_symbol)")
      .is("deleted_at", null)
      .lte("trade_date", endDate)
      .eq("assets.currency", "COP")
      .not("assets.yahoo_symbol", "is", null)
      .order("asset_id", { ascending: true })
      .limit(500);
    if (cursor) query.gt("asset_id", cursor);
    const { data, error } = await query;
    if (error || !data) throw new Error(`Activos COP: ${error?.message ?? "sin respuesta"}`);
    const rows = data as unknown as CopTrade[];
    if (!rows.length) return [...assets.values()];
    for (const { asset_id, assets: joined } of rows) {
      const asset = Array.isArray(joined) ? joined[0] : joined;
      if (asset?.yahoo_symbol?.trim()) assets.set(asset_id, { asset_id, yahoo_symbol: asset.yahoo_symbol });
    }
    const last = rows[rows.length - 1].asset_id;
    if (cursor && last <= cursor) throw new Error("Activos COP: cursor inválido");
    cursor = last;
  }
}

export async function backfillMonthlyCopPrices(
  supabase: ServiceClient,
  asset: CopAsset,
  windows: readonly PriceWindow[],
  rates: Awaited<ReturnType<typeof fetchHistoricalTrm>>,
  history: Awaited<ReturnType<typeof fetchYahooHistoryForAsset>>["adjusted"],
) {
  if (!history.ok) return { inserted: 0, message: history.error.message };
  if (history.value.currency !== "COP" || history.value.symbol !== asset.yahoo_symbol) {
    return { inserted: 0, message: "Yahoo no confirmó el símbolo vinculado en COP" };
  }

  const pricesByDay = new Map<string, string | null>();
  for (const { observedAt, exactClose } of history.value.points) {
    const day = observedAt.slice(0, 10);
    if (!windows.some(({ from, through }) => from <= day && day <= through)) continue;
    const price = exactClose && /^\d+(?:\.\d+)?(?:[eE][+-]?\d+)?$/.test(exactClose) ? exactClose : null;
    pricesByDay.set(day, !pricesByDay.has(day) || pricesByDay.get(day) === price ? price : null);
  }

  const omitted: string[] = [];
  const rows: CopPriceInsert[] = [];
  for (const [quote_date, price] of pricesByDay) {
    const trm = findHistoricalTrm(rates, quote_date);
    if (price === null || !trm) {
      omitted.push(quote_date);
      continue;
    }
    rows.push({
      ...asset, quote_date, price_cop: price, trm: trm.rate,
      trm_valid_from: trm.from, trm_valid_to: trm.through,
    });
  }

  async function insertPrices(batch: CopPriceInsert[]): Promise<number> {
    if (!batch.length) return 0;
    const { data, error } = await supabase.from("monthly_cop_prices")
      .upsert(batch, { onConflict: "asset_id,yahoo_symbol,quote_date", ignoreDuplicates: true })
      .select("asset_id");
    if (error?.code === "23514" || error?.code === "22003") {
      if (batch.length === 1) {
        omitted.push(batch[0].quote_date);
        return 0;
      }
      // Una conversión fuera de la precisión del libro no invalida los demás días.
      const middle = Math.floor(batch.length / 2);
      return await insertPrices(batch.slice(0, middle)) + await insertPrices(batch.slice(middle));
    }
    if (error || !data) throw new Error(error?.message ?? "Sin respuesta al guardar cierres COP");
    return data.length;
  }
  const inserted = await insertPrices(rows);
  const missing = windows.filter(({ from, through }) =>
    !rows.some(({ quote_date }) => from <= quote_date && quote_date <= through && !omitted.includes(quote_date))
  );
  const diagnostics = [
    ...(omitted.length ? [`Sin cierre COP o TRM verificable: ${omitted.sort().join(", ")}`] : []),
    ...missing.map(({ through }) => `Sin cierre COP verificable para el corte ${through}`),
  ];
  return { inserted, message: diagnostics.length ? diagnostics.join("; ") : undefined };
}
