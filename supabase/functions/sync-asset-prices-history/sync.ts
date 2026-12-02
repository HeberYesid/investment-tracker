import type { ServiceClient } from "../_shared/supabase.ts";
import { fetchHistoricalTrm } from "../_shared/historical-trm.ts";
import { fetchYahooAdjustedHistory, toLegacyHistory } from "../_shared/yahoo.ts";
import { backfillAssetHistory, listActiveAssetSymbols } from "./legacy-history.ts";
import { backfillMonthlyCopPrices, getMonthlyWindows, listMonthlyCopAssets } from "./monthly-cop.ts";

export async function syncAssetPriceHistory(supabase: ServiceClient, now = new Date()) {
  const windows = getMonthlyWindows(now);
  const processed = new Set<string>();
  const errors: Array<{ assetId: string | null; symbol: string | null; message: string }> = [];
  const addError = (assetId: string | null, symbol: string | null, error: unknown) => {
    errors.push({ assetId, symbol, message: error instanceof Error ? error.message : String(error) });
  };

  const [assets, copAssets] = await Promise.all([
    listActiveAssetSymbols(supabase),
    listMonthlyCopAssets(supabase, windows[1].through).catch((error: unknown) => {
      addError(null, null, error);
      return [];
    }),
  ]);
  const reusableSymbols = new Set(copAssets.map(({ yahoo_symbol }) => yahoo_symbol));
  const historyBySymbol = new Map<string, ReturnType<typeof fetchYahooAdjustedHistory>>();
  function fetchHistory(symbol: string) {
    const cached = historyBySymbol.get(symbol);
    if (cached) return cached;
    const pending = fetchYahooAdjustedHistory(symbol);
    if (reusableSymbols.has(symbol)) historyBySymbol.set(symbol, pending);
    return pending;
  }

  for (const asset of assets) {
    const symbol = asset.yahoo_symbol ?? asset.ticker;
    try {
      const result = await backfillAssetHistory(supabase, asset, {
        now,
        fetchYahooHistory: async () => toLegacyHistory(await fetchHistory(symbol)),
      });
      if (result.message) addError(asset.asset_id, symbol, result.message);
      if (result.inserted > 0) processed.add(asset.asset_id);
    } catch (error) {
      addError(asset.asset_id, symbol, error);
    }
  }

  if (copAssets.length) {
    const rates = await fetchHistoricalTrm(windows).catch((error: unknown) => {
      addError(null, null, error);
      return null;
    });
    if (rates) {
      for (const asset of copAssets) {
        const symbol = asset.yahoo_symbol;
        try {
          const result = await backfillMonthlyCopPrices(supabase, asset, windows, rates, await fetchHistory(symbol));
          if (result.message) addError(asset.asset_id, symbol, result.message);
          if (result.inserted > 0) processed.add(asset.asset_id);
        } catch (error) {
          addError(asset.asset_id, symbol, error);
        }
      }
    }
  }

  return { assetsProcessed: processed.size, errors };
}
