"use client";

import { useState } from "react";
import { Loader2, RefreshCw } from "lucide-react";

import { Button } from "@/components/ui/button";
import { getDashboardLabels } from "@/lib/i18n/dashboard";
import { formatRelativeTime } from "@/lib/dashboard/format-last-updated";

const labels = getDashboardLabels();
const IS_PRODUCTION = process.env.NODE_ENV === "production";

type SyncStatus = "idle" | "loading" | "success" | "error";

interface SyncNowButtonProps {
  lastSyncedAt?: string | null;
}

export function SyncNowButton({ lastSyncedAt }: SyncNowButtonProps) {
  const [status, setStatus] = useState<SyncStatus>("idle");
  const [message, setMessage] = useState<string | null>(null);

  if (IS_PRODUCTION) return null;

  async function handleClick() {
    setStatus("loading");
    setMessage(null);
    try {
      const res = await fetch("/api/v1/admin/sync/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind: "PRICES" }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        const errorMessage =
          typeof body?.error === "string"
            ? body.error
            : body?.error?.message ?? labels.syncError;
        throw new Error(errorMessage);
      }
      setStatus("success");
      setMessage(labels.syncQueued);
    } catch (err) {
      setStatus("error");
      setMessage(err instanceof Error ? err.message : labels.syncError);
    }
  }

  const tone =
    status === "success"
      ? "text-gain"
      : status === "error"
        ? "text-loss"
        : "text-text-muted";

  return (
    <div className="flex flex-col items-start gap-1 sm:items-end">
      {lastSyncedAt && (
        <span className="text-xs text-text-muted">
          {labels.lastSync.replace(
            "{date}",
            formatRelativeTime(lastSyncedAt, {
              relativeTimeFallback: labels.relativeTimeFallback,
            }),
          )}
        </span>
      )}
      <Button
        type="button"
        variant="secondary"
        onClick={() => void handleClick()}
        disabled={status === "loading"}
        className="gap-2"
        data-testid="sync-now-button"
      >
        {status === "loading"
          ? <Loader2 className="size-4 motion-safe:animate-spin" aria-hidden="true" />
          : <RefreshCw className="size-4" aria-hidden="true" />}
        {status === "loading" ? labels.syncRunning : labels.syncNow}
      </Button>
      {message && (
        <p className={`text-xs ${tone}`} role="status">
          {message}
        </p>
      )}
    </div>
  );
}
