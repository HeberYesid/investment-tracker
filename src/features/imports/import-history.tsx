"use client";

import { useState, useEffect, useCallback } from "react";
import { Loader2, FileText, CheckCircle, XCircle, AlertTriangle } from "lucide-react";

import { getImportLabels } from "@/lib/i18n/imports";
import { errors } from "@/lib/i18n/errors";

type ImportRecord = {
  id: string;
  broker_id: string;
  file_name: string;
  status: "PREVIEWED" | "COMMITTED" | "FAILED";
  total_rows: number;
  valid_rows: number;
  invalid_rows: number;
  created_at: string;
  brokers?: { name: string; code: string };
};

const labels = getImportLabels();

export function ImportHistory() {
  const [imports, setImports] = useState<ImportRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchHistory = useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      const res = await fetch("/api/v1/imports/history");
      if (!res.ok) throw new Error("Error al cargar historial");
      const data = await res.json();
      setImports(data.data ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : errors.unknown);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchHistory();
  }, [fetchHistory]);

  const statusIcon = (status: string) => {
    switch (status) {
      case "COMMITTED":
        return <CheckCircle className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />;
      case "FAILED":
        return <XCircle className="h-4 w-4 text-red-600 dark:text-red-400" />;
      default:
        return <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400" />;
    }
  };

  const statusLabel = (status: string) => {
    switch (status) {
      case "COMMITTED":
        return labels.committed;
      case "FAILED":
        return labels.failed;
      default:
        return labels.previewed;
    }
  };

  return (
    <section className="app-panel p-4 sm:p-6">
      <h2 id="import-history-heading" className="app-panel-title">
        {labels.history}
      </h2>

      {loading && (
        <p role="status" className="mt-4 flex min-h-18 items-center gap-3 rounded-xl bg-surface-soft p-4 text-sm text-text-secondary">
          <Loader2 aria-hidden="true" className="size-5 shrink-0 text-accent motion-safe:animate-spin" />
          {labels.historyLoading}
        </p>
      )}

      {!loading && error && (
        <div role="alert" className="mt-3 flex items-center gap-2 rounded-xl bg-red-50 p-3 text-sm text-loss dark:bg-red-950/40">
          <AlertTriangle className="h-4 w-4" />
          <p>{error}</p>
        </div>
      )}

      {!loading && !error && imports.length === 0 && (
        <div className="mt-4 flex items-center gap-3 rounded-xl bg-surface-soft p-4">
          <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-surface-muted text-text-muted"><FileText className="size-5" aria-hidden="true" /></span>
          <div>
            <p className="text-sm font-semibold text-text-primary">{labels.noHistory}</p>
            <p className="mt-0.5 text-sm text-text-muted">{labels.noHistoryDescription}</p>
          </div>
        </div>
      )}

      {!loading && imports.length > 0 && (
        <div role="region" aria-labelledby="import-history-heading" tabIndex={0} className="mt-4 overflow-x-auto rounded-lg">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border-subtle text-left text-xs font-semibold uppercase tracking-wider text-text-muted">
                <th className="pb-2 pr-2">{labels.fileName}</th>
                <th className="pb-2 pr-2">{labels.selectBroker}</th>
                <th className="pb-2 pr-2">{labels.statusLabel}</th>
                <th className="pb-2 pr-2 text-right">{labels.importedCount}</th>
                <th className="pb-2 text-right">{labels.importDate}</th>
              </tr>
            </thead>
            <tbody>
              {imports.map((imp) => (
                <tr key={imp.id} className="border-b border-border-subtle">
                  <td className="py-2 pr-2 font-medium text-text-primary">
                    {imp.file_name}
                  </td>
                  <td className="py-2 pr-2 text-text-secondary">
                    {imp.brokers?.name ?? imp.broker_id}
                  </td>
                  <td className="py-2 pr-2">
                    <span className="inline-flex items-center gap-1.5">
                      {statusIcon(imp.status)}
                      <span className="text-xs">{statusLabel(imp.status)}</span>
                    </span>
                  </td>
                  <td className="py-2 pr-2 text-right font-mono">
                    {imp.valid_rows}/{imp.total_rows}
                  </td>
                  <td className="py-2 text-right text-xs text-text-muted">
                    {new Date(imp.created_at).toLocaleDateString("es-CO")}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
