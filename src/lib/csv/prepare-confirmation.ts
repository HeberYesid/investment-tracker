import { z } from "zod";
import { planCsvAssetReferences } from "@/lib/asset-catalog/csv-references";
import { errors } from "@/lib/i18n/errors";
import { getImportLabels } from "@/lib/i18n/imports";
import type { AssetDecision } from "@/lib/validations/asset-catalog";
import { TradeQuantityInput, normalizeTradeUsdValues } from "@/lib/validations/trades";

const StoredTrade = TradeQuantityInput.safeExtend({
  ticker: z.string(),
  price_original: z.number(),
  commission_original: z.number(),
  fx_rate_to_usd: z.number(),
});

export function prepareCsvConfirmation(
  rows: { id: string; parsed_data_json: unknown }[],
  decisions: ReadonlyMap<string, AssetDecision>,
) {
  const references: { id: string; ticker: string }[] = [];
  const prepared = rows.map(({ id, parsed_data_json }) => {
    const trade = StoredTrade.safeParse(parsed_data_json);
    if (!trade.success) {
      const issues = trade.error.issues;
      const error = issues.find(({ path }) => path[0] === "quantity")?.message
        ?? getImportLabels().invalidStoredTradePair;
      return { id, error };
    }
    const { price_usd, commission_usd, total_invested_usd } = normalizeTradeUsdValues(trade.data);
    if (![price_usd, commission_usd, total_invested_usd].every(Number.isFinite)) {
      return { id, error: getImportLabels().invalidStoredTradeValues };
    }
    references.push({ id, ticker: trade.data.ticker });
    return { id, ready: true };
  });
  const { batches, unresolved } = planCsvAssetReferences(references, decisions);
  const unresolvedIds = new Set(unresolved);
  const candidates = prepared.map((candidate) => unresolvedIds.has(candidate.id)
    ? { id: candidate.id, error: errors.assetReferenceChoice }
    : candidate);
  return { candidates, batches };
}
