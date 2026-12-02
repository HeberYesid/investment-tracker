import type { YahooHistoryPoint } from "./yahoo.ts";

export type ActiveAssetRow = { asset_id: string; symbol: string };

export type FetchYahooHistoryFn = (
  symbol: string,
  range: string,
  interval: string,
) => Promise<{ ok: true; value: YahooHistoryPoint[] } | { ok: false; error: { message: string } }>;

type DatabaseResult = PromiseLike<{ data: unknown; error: { message: string } | null }>;
interface AssetHistoryReader {
  from(table: "trades"): {
    select(columns: string): {
      is(column: string, value: null): {
        in(column: string, values: string[]): {
          order(column: string): { range(from: number, to: number): DatabaseResult };
        };
      };
    };
  };
}
interface AssetHistoryWriter {
  rpc(name: "insert_verified_price_history", args: {
    p_asset_id: string; p_symbol: string; p_points: YahooHistoryPoint[];
  }): DatabaseResult;
}

export async function listActiveAssetSymbols(supabase: AssetHistoryReader): Promise<ActiveAssetRow[]> {
  type Asset = { yahoo_symbol: string | null };
  type Row = { asset_id: string; assets: Asset | Asset[] | null };
  const assets = new Map<string, string>();
  const pageSize = 500;
  for (let offset = 0; ; ) {
    const { data, error } = await supabase.from("trades")
      .select("asset_id, assets(yahoo_symbol)")
      .is("deleted_at", null)
      .in("trade_type", ["BUY", "SELL", "TRANSFER_IN", "TRANSFER_OUT"])
      .order("id")
      .range(offset, offset + pageSize - 1);
    if (error) throw new Error(`listActiveAssetSymbols: ${error.message}`);
    const rows = (data ?? []) as Row[];
    if (rows.length === 0) break;
    for (const row of rows) {
      const asset = Array.isArray(row.assets) ? row.assets[0] : row.assets;
      const symbol = asset?.yahoo_symbol?.trim();
      if (symbol && symbol !== "^GSPC") assets.set(row.asset_id, symbol);
    }
    offset += rows.length;
  }
  return [...assets].map(([asset_id, symbol]) => ({ asset_id, symbol }));
}

export async function backfillAssetHistory(
  supabase: AssetHistoryWriter,
  asset: ActiveAssetRow,
  options: { range?: string; interval?: string; now?: Date; fetchYahooHistory: FetchYahooHistoryFn },
): Promise<{ inserted: number; skipped: number; message?: string }> {
  const history = await options.fetchYahooHistory(asset.symbol, options.range ?? "2y", options.interval ?? "1d")
    .catch(() => ({ ok: false as const, error: { message: `Yahoo: solicitud fallida para ${asset.symbol}` } }));
  if (!history.ok) return { inserted: 0, skipped: 0, message: history.error.message };
  const today = (options.now ?? new Date()).toISOString().slice(0, 10);
  // La vela del día en curso puede cambiar antes de que Yahoo publique el cierre.
  const completed = history.value.filter((point) => point.observedAt.slice(0, 10) < today);
  if (completed.length === 0) return { inserted: 0, skipped: history.value.length };

  const { data, error } = await supabase.rpc("insert_verified_price_history", {
    p_asset_id: asset.asset_id,
    p_symbol: asset.symbol,
    p_points: completed,
  });
  if (error) return { inserted: 0, skipped: 0, message: error.message };
  const { inserted, rejected } = data as { inserted: number; rejected: number };
  return {
    inserted,
    skipped: history.value.length - inserted,
    ...(rejected > 0 ? { message: `${rejected} cierres sin moneda o conversión verificable` } : {}),
  };
}
