"use client";

import { useEffect, useMemo, useRef, useState, useCallback } from "react";
import { AlertTriangle, Check, CheckCircle, ChevronRight, FileText, Loader2, Upload, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DateInput } from "@/components/ui/date-input";
import { getImportLabels } from "@/lib/i18n/imports";
import { BROKER_SEEDS, type BrokerCode } from "@/lib/reference/brokers";
import { errors } from "@/lib/i18n/errors";
import { EXPECTED_PORTFOLIO_HEADER } from "@/lib/portfolio-context";
import { ImportHistory } from "./import-history";
import { ReferenceChoice, ReferenceSearch } from "@/features/asset-catalog/reference-choice";
import { catalogLabels } from "@/lib/i18n/asset-catalog";
import { CatalogTicker, normalizeCatalogTicker, type AssetDecision, type CandidateGroup } from "@/lib/validations/asset-catalog";

type RowPreview = {
  id: string;
  row_number: number;
  valid: boolean;
  error: string | null;
  parsed: {
    trade_date: string;
    trade_type: string;
    ticker: string;
    source_symbol?: string;
    quantity: number;
    price_original: number;
    currency_original: string;
    commission_original: number;
  } | null;
};

type PreviewResult = {
  import: { id: string; file_name: string };
  rows: RowPreview[];
  summary: { total: number; valid: number; invalid: number };
};

type CommitResult = {
  status: string;
  imported: number;
  errors: string[];
};

type ImportState =
  | { step: "select" }
  | {
      step: "upload";
      brokerCode: BrokerCode;
      fxRate: string;
      purchaseDate: string;
      file: File | null;
    }
  | {
      step: "preview";
      brokerCode: BrokerCode;
      preview: PreviewResult;
    }
  | { step: "done"; brokerCode: BrokerCode; result: CommitResult };

const labels = getImportLabels();

function sourceGroup(row: RowPreview) {
  return row.parsed?.source_symbol ? JSON.stringify([normalizeCatalogTicker(row.parsed.ticker), row.parsed.source_symbol]) : null;
}

function CsvAssetChoices({ rows, onChange }: { rows: RowPreview[]; onChange: (decisions: Record<string, AssetDecision>) => void }) {
  const validRows = useMemo(() => rows.filter((row) => row.valid && row.parsed && CatalogTicker.safeParse(row.parsed.ticker).success), [rows]);
  const groups = useMemo(() => {
    const map = new Map<string, RowPreview[]>();
    for (const row of validRows) {
      const key = sourceGroup(row);
      if (!key) continue;
      const entries = map.get(key) ?? [];
      entries.push(row);
      map.set(key, entries);
    }
    return map;
  }, [validRows]);
  const [candidates, setCandidates] = useState<CandidateGroup[]>([]);
  const candidatesByTicker = useMemo(() => new Map(candidates.map((group) => [group.ticker, group])), [candidates]);
  const [manual, setManual] = useState<Partial<Record<string, AssetDecision | null>>>({});
  const [draft, setDraft] = useState<Record<string, AssetDecision>>({});
  const [confirmed, setConfirmed] = useState<Record<string, AssetDecision>>({});

  function sync(rowsById: typeof manual, byGroup: Record<string, AssetDecision>) {
    const next: Record<string, AssetDecision> = {};
    for (const row of validRows) {
      const group = sourceGroup(row);
      const individual = rowsById[row.id];
      const decision = individual === undefined && group ? byGroup[group] : individual;
      if (decision) next[row.id] = decision;
    }
    onChange(next);
  }

  function choose(rowId: string, decision: AssetDecision | null | undefined) {
    const next = { ...manual };
    if (decision !== undefined) next[rowId] = decision;
    else delete next[rowId];
    setManual(next);
    sync(next, confirmed);
  }

  return <section className="mt-5 space-y-3" aria-label={catalogLabels.csvLegend}>
    <h3 className="font-semibold">{catalogLabels.csvLegend}</h3>
    <p className="text-sm text-text-secondary">{catalogLabels.csvHelp}</p>
    <ReferenceSearch tickers={validRows.map(({ parsed }) => normalizeCatalogTicker(parsed!.ticker))} onLoad={setCandidates} />
    {[...groups].filter(([, groupedRows]) => groupedRows.length > 1).map(([key, [row]]) => <div className="space-y-2" key={key}>
      <ReferenceChoice legend={catalogLabels.csvGroup.replace("{symbol}", row.parsed!.source_symbol!)}
        group={candidatesByTicker.get(normalizeCatalogTicker(row.parsed!.ticker))}
        onChange={(decision) => {
          const next = { ...draft };
          if (decision) next[key] = decision;
          else delete next[key];
          setDraft(next);
          if (confirmed[key]) { const rest = { ...confirmed }; delete rest[key]; setConfirmed(rest); sync(manual, rest); }
        }} />
      <Button type="button" variant="secondary" disabled={!draft[key]} onClick={() => {
        const next = { ...confirmed, [key]: draft[key] };
        setConfirmed(next);
        sync(manual, next);
      }}>{catalogLabels.csvUseGroup}</Button>
    </div>)}
    {validRows.map((row) => {
      const ticker = normalizeCatalogTicker(row.parsed!.ticker);
      const groupDecision = confirmed[sourceGroup(row) ?? ""];
      return <div className="space-y-1" key={row.id}>
        <ReferenceChoice legend={catalogLabels.csvRow.replace("{row}", String(row.row_number)).replace("{ticker}", ticker)}
          emptyLabel={groupDecision ? catalogLabels.csvUseConfirmedGroup : undefined}
          group={candidatesByTicker.get(ticker)} onChange={(decision) => choose(row.id, decision)} />
        {manual[row.id] === undefined && groupDecision && <p role="status" className="text-sm text-text-secondary">{catalogLabels.csvFromGroup}</p>}
        {manual[row.id] === null && <p role="status" className="text-sm text-text-secondary">{catalogLabels.csvIncompleteRow}</p>}
      </div>;
    })}
  </section>;
}

function todayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

const ACCEPTED_EXTENSIONS: Record<BrokerCode, string> = {
  TRII: ".csv",
  ETORO: ".xlsx,.xls",
  XTB: ".xlsx,.xls",
  ETRADING_BANCOLOMBIA: ".xls",
};

const BROKER_MONOGRAMS: Record<BrokerCode, string> = {
  TRII: "TR",
  ETORO: "eT",
  XTB: "XT",
  ETRADING_BANCOLOMBIA: "eB",
};

const inputClass =
  "min-h-11 w-full min-w-0 rounded-lg border border-border-default bg-surface px-3 text-base text-text-primary placeholder:text-text-muted sm:text-sm";

export function ImportPageClient({
  portfolioId,
  readOnly,
}: {
  portfolioId: string;
  readOnly: boolean;
}) {
  if (readOnly) {
    return <ReadOnlyImportView />;
  }
  return <ImportWizard portfolioId={portfolioId} />;
}

function ReadOnlyImportView() {
  return (
    <div className="space-y-6">
      <section
        role="status"
        className="app-panel p-4 sm:p-6"
      >
        <h2 className="text-lg font-semibold text-text-primary">
          {labels.readOnlyTitle}
        </h2>
        <p className="mt-2 text-sm leading-6 text-text-secondary">
          {labels.readOnlyDescription}
        </p>
      </section>
      <ImportHistory />
    </div>
  );
}

function ImportWizard({ portfolioId }: { portfolioId: string }) {
  const [state, setState] = useState<ImportState>({ step: "select" });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [assetReferences, setAssetReferences] = useState<Record<string, AssetDecision>>({});
  const headingRef = useRef<HTMLHeadingElement>(null);
  const previousStep = useRef(state.step);

  useEffect(() => {
    if (state.step !== previousStep.current) {
      previousStep.current = state.step;
      headingRef.current?.focus();
    }
  }, [state.step]);

  const handleBrokerSelect = useCallback((brokerCode: BrokerCode) => {
    setState({
      step: "upload",
      brokerCode,
      fxRate: "",
      purchaseDate: todayIso(),
      file: null,
    });
    setError(null);
  }, []);

  const handleFileChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0] ?? null;
      if (state.step === "upload") {
        setState({ ...state, file });
      }
    },
    [state],
  );

  const handlePreview = useCallback(async () => {
    if (state.step !== "upload" || !state.file) return;

    setLoading(true);
    setError(null);

    try {
      const formData = new FormData();
      formData.append("file", state.file);
      formData.append("broker_code", state.brokerCode);

      const fxRateNum = Number.parseFloat(state.fxRate);
      if (!Number.isNaN(fxRateNum) && fxRateNum > 0) {
        formData.append("fx_rate_to_usd", String(fxRateNum));
      }

      if (state.brokerCode === "ETRADING_BANCOLOMBIA") {
        formData.append("purchase_date", state.purchaseDate);
      }

      const res = await fetch("/api/v1/imports/csv/preview", {
        method: "POST",
        headers: { [EXPECTED_PORTFOLIO_HEADER]: portfolioId },
        body: formData,
      });

      if (!res.ok) {
        const err = await res.json();
        const details = Array.isArray(err.details)
          ? err.details
              .map(
                (d: { message?: string; path?: (string | number)[] }) =>
                  `${d.path?.join(".") ?? "?"}: ${d.message ?? "inválido"}`,
              )
              .join("; ")
          : "";
        throw new Error(details || (typeof err.error === "string" ? err.error : err.error?.message) || "Error al analizar el archivo");
      }

      const preview: PreviewResult = await res.json();
      setAssetReferences({});
      setState({
        step: "preview",
        brokerCode: state.brokerCode,
        preview,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : errors.unknown);
    } finally {
      setLoading(false);
    }
  }, [portfolioId, state]);

  const handleCommit = useCallback(async () => {
    if (state.step !== "preview") return;

    setLoading(true);
    setError(null);

    try {
      const res = await fetch("/api/v1/imports/csv/commit", {
        method: "POST",
        headers: { "Content-Type": "application/json", [EXPECTED_PORTFOLIO_HEADER]: portfolioId },
        body: JSON.stringify({
          import_id: state.preview.import.id,
          asset_references: assetReferences,
        }),
      });

      if (!res.ok) {
        const err = await res.json();
        const details = Array.isArray(err.details)
          ? err.details
              .map(
                (d: { message?: string; path?: (string | number)[] }) =>
                  `${d.path?.join(".") ?? "?"}: ${d.message ?? "inválido"}`,
              )
              .join("; ")
          : "";
        throw new Error(
          details || (typeof err.error === "string" ? err.error : err.error?.message) || "Error al confirmar la importación",
        );
      }

      const result: CommitResult = await res.json();
      setState({
        step: "done",
        brokerCode: state.brokerCode,
        result,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : errors.unknown);
    } finally {
      setLoading(false);
    }
  }, [assetReferences, portfolioId, state]);

  const handleReset = useCallback(() => {
    setState({ step: "select" });
    setError(null);
  }, []);

  const broker =
    state.step !== "select"
      ? BROKER_SEEDS.find((b) => b.code === state.brokerCode)
      : null;
  const isCop = broker?.defaultCurrency === "COP";
  const isEtrading =
    state.step !== "select" &&
    state.brokerCode === "ETRADING_BANCOLOMBIA";
  let previewHelp: string | undefined;
  if (state.step === "upload") {
    if (!state.file) {
      previewHelp = isEtrading ? labels.previewRequirementsEtrading
        : isCop ? labels.previewRequirementsCop : labels.previewFileRequired;
    } else if (isCop && !(Number(state.fxRate) > 0)) {
      previewHelp = labels.previewMissingFx;
    }
  }
  const currentStep = { select: 0, upload: 1, preview: 2, done: 3 }[state.step];

  return (
    <div className="space-y-6">
      <ol aria-label={labels.stepsLabel} className="grid grid-cols-4 gap-1 rounded-xl border border-border-subtle bg-surface p-1.5 sm:gap-2">
        {labels.steps.map((step, index) => (
          <li key={step} aria-current={index === currentStep ? "step" : undefined}
            className="flex min-w-0 flex-col items-center justify-center gap-1 rounded-lg px-1 py-2 text-center text-xs font-semibold text-text-muted aria-[current]:bg-accent-soft aria-[current]:text-accent sm:flex-row sm:gap-2 sm:text-sm">
            <span aria-hidden="true" className="grid size-6 shrink-0 place-items-center rounded-md bg-surface-muted tabular-nums">
              {index < currentStep ? <Check className="size-4 text-gain" /> : index + 1}
            </span>
            <span>{step}</span>
            {index < currentStep && <span className="sr-only">{labels.stepComplete}</span>}
          </li>
        ))}
      </ol>

      {/* Error banner */}
      {error && (
        <div role="alert" className="flex items-start gap-2 rounded-xl bg-red-50 p-4 text-sm text-loss ring-1 ring-red-200 dark:bg-red-950/40 dark:ring-red-800">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <p>{error}</p>
        </div>
      )}

      {/* Step 1: Select broker */}
      {state.step === "select" && (
        <section className="app-panel p-4 sm:p-6">
          <h2 ref={headingRef} tabIndex={-1} className="app-panel-title">
            {labels.selectBroker}
          </h2>
          <p className="mt-2 text-sm text-text-secondary">
            {labels.selectBrokerHelp}
          </p>
          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            {BROKER_SEEDS.map((b) => (
              <button
                key={b.code}
                type="button"
                onClick={() => handleBrokerSelect(b.code)}
                className="flex min-w-0 items-center gap-3 rounded-xl border border-border-default bg-surface-soft p-3.5 text-left transition-colors hover:border-accent hover:bg-accent-soft motion-reduce:transition-none sm:p-4"
              >
                <div aria-hidden="true" className="grid size-11 shrink-0 place-items-center rounded-lg bg-accent-soft text-xs font-bold text-accent">
                  {BROKER_MONOGRAMS[b.code]}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="wrap-anywhere font-semibold text-text-primary">{b.name}</p>
                  <p className="mt-1 text-xs text-text-muted">
                    {b.defaultCurrency} · {ACCEPTED_EXTENSIONS[b.code].split(",").join(", ")}
                  </p>
                </div>
                <ChevronRight className="size-4 shrink-0 text-accent" aria-hidden="true" />
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Step 2: Upload */}
      {state.step === "upload" && broker && (
        <section className="app-panel p-4 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0 flex-1 basis-52">
              <h2 ref={headingRef} tabIndex={-1} className="app-panel-title">
                {labels.uploadFile} — {broker.name}
              </h2>
              <p className="mt-1 text-sm text-text-secondary">
                {labels.brokerInstructions[broker.code]}
              </p>
              <p className="mt-1 text-xs text-text-muted">
                {labels.fileFormat}: {ACCEPTED_EXTENSIONS[broker.code]}
              </p>
            </div>
            <Button variant="secondary" size="sm" onClick={handleReset}>
              {labels.back}
            </Button>
          </div>

          <div className="mt-5 grid gap-4 sm:max-w-3xl sm:grid-cols-2 sm:items-start">
            <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-dashed border-border-default bg-surface-soft p-4 transition-colors hover:border-accent hover:bg-accent-soft has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-focus-ring motion-reduce:transition-none">
              <span className="grid size-11 place-items-center rounded-lg bg-accent-soft text-accent"><Upload className="size-5" aria-hidden="true" /></span>
              <div className="min-w-0">
                <p className="wrap-anywhere text-sm font-semibold text-text-primary">
                  {state.file ? state.file.name : labels.dragDrop}
                </p>
                {state.file && (
                  <p className="mt-1 text-xs text-text-muted">
                    {(state.file.size / 1024).toFixed(1)} KB
                  </p>
                )}
              </div>
              <input
                type="file"
                aria-label={labels.dragDrop}
                accept={ACCEPTED_EXTENSIONS[broker.code]}
                onChange={handleFileChange}
                className="sr-only"
              />
            </label>
          {isCop && (
            <div className="space-y-1.5">
              <label
                htmlFor="fx_rate"
                className="block text-sm font-medium text-text-secondary"
              >
                {labels.fxRate}
              </label>
              <input
                id="fx_rate"
                aria-describedby="fx-rate-help"
                type="number"
                step="any"
                placeholder={labels.fxRatePlaceholder}
                value={state.fxRate}
                onChange={(e) =>
                  setState({ ...state, fxRate: e.target.value })
                }
                className={inputClass}
              />
              <p id="fx-rate-help" className="text-sm text-text-secondary">
                {isEtrading ? labels.fxRateHelpEtrading : labels.fxRateHelpTrii}
              </p>
            </div>
          )}

          {isEtrading && (
            <div className="space-y-1.5 sm:col-start-2">
              <label
                htmlFor="purchase_date"
                className="block text-sm font-medium text-text-secondary"
              >
                {labels.purchaseDate}
              </label>
              <DateInput
                id="purchase_date"
                date={state.purchaseDate}
                value={state.purchaseDate}
                onChange={(e) =>
                  setState({ ...state, purchaseDate: e.target.value })
                }
                className={inputClass}
              />
              <p className="text-xs text-text-muted">{labels.purchaseDateHelp}</p>
            </div>
          )}
          </div>

          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-border-subtle pt-4">
            {previewHelp && <p id="import-preview-help" className="text-sm text-text-secondary">{previewHelp}</p>}
            <Button
              onClick={handlePreview}
              disabled={!state.file || loading}
              aria-describedby={previewHelp ? "import-preview-help" : undefined}
              className="w-full disabled:border-border-subtle disabled:bg-surface-muted disabled:text-text-muted disabled:opacity-100 sm:ml-auto sm:w-auto"
            >
              {loading ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  {labels.previewing}
                </>
              ) : (
                <>
                  <FileText className="mr-2 h-4 w-4" />
                  {labels.preview}
                </>
              )}
            </Button>
          </div>
        </section>
      )}

      {/* Step 3: Preview */}
      {state.step === "preview" && (
        <section className="app-panel p-4 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 ref={headingRef} tabIndex={-1} id="import-preview-heading" className="app-panel-title">
                {labels.preview}
              </h2>
              <p className="mt-1 text-sm text-text-secondary">
                {labels.previewDescription}
              </p>
            </div>
            <Button variant="secondary" size="sm" onClick={handleReset}>
              {labels.cancel}
            </Button>
          </div>

          {/* Summary */}
          <div className="mt-4 flex gap-4 rounded-2xl bg-surface-soft p-4">
            <div className="text-center">
              <p className="text-2xl font-bold text-text-primary">
                {state.preview.summary.total}
              </p>
              <p className="text-xs text-text-muted">{labels.totalRows}</p>
            </div>
            <div className="text-center">
              <p className="text-2xl font-bold text-emerald-600 dark:text-emerald-400">
                {state.preview.summary.valid}
              </p>
              <p className="text-xs text-text-muted">{labels.validRows}</p>
            </div>
            <div className="text-center">
              <p className="text-2xl font-bold text-red-600 dark:text-red-400">
                {state.preview.summary.invalid}
              </p>
              <p className="text-xs text-text-muted">{labels.invalidRows}</p>
            </div>
          </div>

          {/* Rows table */}
          <div role="region" aria-labelledby="import-preview-heading" tabIndex={0} className="mt-4 overflow-x-auto rounded-lg">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border-subtle text-left text-xs font-semibold uppercase tracking-wider text-text-muted">
                  <th className="pb-2 pr-2">{labels.row}</th>
                  <th className="pb-2 pr-2">{labels.status}</th>
                  <th className="pb-2 pr-2">{labels.ticker}</th>
                  <th className="pb-2 pr-2">{labels.type}</th>
                  <th className="pb-2 pr-2 text-right">{labels.quantity}</th>
                  <th className="pb-2 pr-2 text-right">{labels.price}</th>
                  <th className="pb-2 pr-2 text-right">{labels.commission}</th>
                  <th className="pb-2 pr-2">{labels.currency}</th>
                  <th className="pb-2">{labels.errors}</th>
                </tr>
              </thead>
              <tbody>
                {state.preview.rows.map((row) => (
                  <tr
                    key={row.row_number}
                    className={`border-b border-border-subtle ${
                      row.valid ? "" : "bg-red-50/50 dark:bg-red-950/20"
                    }`}
                  >
                    <td className="py-2 pr-2 font-mono text-xs">
                      {row.row_number}
                    </td>
                    <td className="py-2 pr-2">
                      {row.valid ? (
                        <CheckCircle className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                      ) : (
                        <XCircle className="h-4 w-4 text-red-600 dark:text-red-400" />
                      )}
                    </td>
                    <td className="py-2 pr-2 font-medium">
                      {row.parsed?.ticker ?? "—"}
                    </td>
                    <td className="py-2 pr-2">
                      {row.parsed?.trade_type ?? "—"}
                    </td>
                    <td className="py-2 pr-2 text-right font-mono">
                      {row.parsed?.quantity ?? "—"}
                    </td>
                    <td className="py-2 pr-2 text-right font-mono">
                      {row.parsed?.price_original != null
                        ? row.parsed.price_original.toFixed(2)
                        : "—"}
                    </td>
                    <td className="py-2 pr-2 text-right font-mono">
                      {row.parsed?.commission_original != null
                        ? row.parsed.commission_original.toFixed(2)
                        : "—"}
                    </td>
                    <td className="py-2 pr-2">
                      {row.parsed?.currency_original ?? "—"}
                    </td>
                    <td className="py-2 max-w-[200px] truncate text-xs text-red-600 dark:text-red-400">
                      {row.error ?? labels.noErrors}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Commit button */}
          {state.preview.summary.valid > 0 && (
            <div className="mt-5 space-y-3">
              <CsvAssetChoices rows={state.preview.rows} onChange={setAssetReferences} />
              <Button
                onClick={handleCommit}
                disabled={loading}
                className="flex-1"
              >
                {loading ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    {labels.confirming}
                  </>
                ) : (
                  labels.confirmImport
                )}
              </Button>
            </div>
          )}
        </section>
      )}

      {/* Step 4: Done */}
      {state.step === "done" && (
        <section className="app-panel p-4 sm:p-6">
          <div className="text-center">
            {state.result.status === "COMMITTED" ? (
              <>
                <CheckCircle className="mx-auto h-12 w-12 text-emerald-600 dark:text-emerald-400" />
                <h2 ref={headingRef} tabIndex={-1} className="app-panel-title mt-4">
                  {labels.importSuccess}
                </h2>
                <p className="mt-2 text-sm text-text-secondary">
                  {labels.importSuccessDescription}
                </p>
                <p className="mt-1 text-3xl font-bold text-emerald-600 dark:text-emerald-400">
                  {state.result.imported}
                </p>
                <p className="text-xs text-text-muted">
                  operaciones importadas
                </p>
              </>
            ) : (
              <>
                <XCircle className="mx-auto h-12 w-12 text-red-600 dark:text-red-400" />
                <h2 ref={headingRef} tabIndex={-1} className="app-panel-title mt-4">
                  {labels.importFailed}
                </h2>
                <p className="mt-2 text-sm text-text-secondary">
                  {labels.importFailedDescription}
                </p>
              </>
            )}

            {state.result.errors.length > 0 && (
              <div className="mt-4 rounded-2xl bg-red-50 p-4 text-left text-sm text-red-700 dark:bg-red-950/40 dark:text-red-300">
                <p className="font-medium">Errores:</p>
                <ul className="mt-2 list-inside list-disc space-y-1">
                  {state.result.errors.map((err, i) => (
                    <li key={i}>{err}</li>
                  ))}
                </ul>
              </div>
            )}

            <div className="mt-6">
              <Button onClick={handleReset}>{labels.back}</Button>
            </div>
          </div>
        </section>
      )}

      {/* Import history (always visible at bottom) */}
      <ImportHistory />
    </div>
  );
}
