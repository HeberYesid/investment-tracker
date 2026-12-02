import { getServiceClient } from "../_shared/supabase.ts";
import { recordRunFailure, recordRunSuccess } from "../_shared/record-sync-run.ts";
import { invalidateCacheTag } from "../_shared/invalidate-cache.ts";
import { syncAssetPriceHistory } from "./sync.ts";

const UUID = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
const DISPATCH_TOKEN = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{20}(?:-[\da-f]{4}){3}-[\da-f]{12}$/;

export async function handlePriceHistoryRequest(request: Request) {
  if (request.method !== "POST") return Response.json({ error: "method not allowed" }, { status: 405 });
  const token = request.headers.get("x-sync-dispatch-token");
  if (!token || !DISPATCH_TOKEN.test(token)) return Response.json({ error: "unauthorized" }, { status: 401 });

  const body: { runId?: unknown } | null = await request.json().catch(() => null);
  const runId = body?.runId;
  if (typeof runId !== "string" || !UUID.test(runId)) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }

  const supabase = getServiceClient();
  let claimed = false;
  try {
    const now = new Date();
    const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token)));
    const tokenHash = Array.from(hash, (byte) => byte.toString(16).padStart(2, "0")).join("");
    const { data, error } = await supabase.from("market_sync_runs")
      .update({ status: "RUNNING", started_at: now.toISOString(), dispatch_token_hash: null })
      .eq("id", runId).eq("kind", "PRICES_HISTORY").eq("status", "PENDING")
      .eq("dispatch_token_hash", tokenHash).gt("started_at", new Date(now.getTime() - 5 * 60_000).toISOString())
      .select("id").maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) return Response.json({ error: "unauthorized" }, { status: 401 });
    claimed = true;

    const { assetsProcessed, errors } = await syncAssetPriceHistory(supabase, now);
    await recordRunSuccess(supabase, runId, { assetsProcessed });
    await Promise.all([invalidateCacheTag("asset-prices-history"), invalidateCacheTag("market-prices")]);
    return Response.json({ runId, assetsProcessed, errors });
  } catch (error) {
    if (claimed) {
      const message = error instanceof Error ? error.message : String(error);
      await recordRunFailure(supabase, runId, message).catch(() => undefined);
    }
    return Response.json({ error: "historical price sync failed" }, { status: 500 });
  }
}
