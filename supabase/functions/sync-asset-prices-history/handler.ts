import { getServiceClient } from "../_shared/supabase.ts";
import { recordRunFailure, recordRunSuccess } from "../_shared/record-sync-run.ts";
import { invalidateCacheTag } from "../_shared/invalidate-cache.ts";
import { syncAssetPriceHistory } from "./sync.ts";

export async function handlePriceHistoryRequest(request: Request) {
  if (request.method !== "POST") return Response.json({ error: "method not allowed" }, { status: 405 });
  const body = await request.json().catch(() => null);
  if (body?.event !== "history-ready" || Object.keys(body).length !== 1) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }

  // Treat the entire HTTP request as public. Only the database can authorize
  // work, choose a run and consume its pending state.
  const supabase = getServiceClient();
  let runId: string | undefined;
  try {
    const { data, error } = await supabase.rpc("claim_price_history_run");
    if (error) throw new Error(error.message);
    if (!data) return new Response(null, { status: 204 });
    if (typeof data !== "string") throw new Error("Invalid run identifier");
    runId = data;

    const { assetsProcessed, errors } = await syncAssetPriceHistory(supabase, new Date());
    await recordRunSuccess(supabase, runId, {
      assetsProcessed,
      error: errors.length ? JSON.stringify(errors) : undefined,
    });
    await Promise.all([invalidateCacheTag("asset-prices-history"), invalidateCacheTag("market-prices")]);
    return new Response(null, { status: 204 });
  } catch (error) {
    if (runId) {
      const message = error instanceof Error ? error.message : String(error);
      await recordRunFailure(supabase, runId, message).catch(() => undefined);
    }
    return Response.json({ error: "historical price sync failed" }, { status: 500 });
  }
}
