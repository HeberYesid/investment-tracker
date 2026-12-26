"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTransition } from "react";

import { Button } from "@/components/ui/button";
import { DateInput } from "@/components/ui/date-input";
import { getDashboardLabels } from "@/lib/i18n/dashboard";

import { DashboardView, type DashboardViewPayload } from "./dashboard-view";
import { useDashboardData } from "./use-dashboard-data";
import { useDateFilters } from "./use-date-filters";

const labels = getDashboardLabels();
const dateFieldClass = "min-w-0 text-sm font-medium text-text-secondary sm:flex sm:items-center sm:gap-2";
const dateInputClass = "block h-11 w-full min-w-0 rounded-lg border border-border-default bg-surface px-2 text-sm text-text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring dark:scheme-dark";

function DateFilterBar({
  from,
  to,
  onApply,
}: {
  from: string;
  to: string;
  onApply: (from: string, to: string) => void;
}) {
  return (
    <fieldset className="min-w-0" aria-describedby="dashboard-range-scope">
      <legend className="mb-2 text-sm font-semibold text-text-primary xl:float-left xl:mr-4 xl:mb-0 xl:pt-3">{labels.rangeTitle}</legend>
      <div className="flex min-w-0 flex-wrap items-end gap-2">
        <div className="grid min-w-0 basis-full grid-cols-2 gap-2 sm:flex sm:basis-auto">
          <div className={dateFieldClass}>
            <label htmlFor="dashboard-from">{labels.rangeFrom}</label>
            <DateInput
              id="dashboard-from"
              name="from"
              date={from}
              value={from}
              onChange={(e) => onApply(e.target.value, to)}
              wrapperClassName="mt-1 sm:mt-0 sm:w-37"
              className={dateInputClass}
            />
          </div>
          <div className={dateFieldClass}>
            <label htmlFor="dashboard-to">{labels.rangeTo}</label>
            <DateInput
              id="dashboard-to"
              name="to"
              date={to}
              value={to}
              onChange={(e) => onApply(from, e.target.value)}
              wrapperClassName="mt-1 sm:mt-0 sm:w-37"
              className={dateInputClass}
            />
          </div>
        </div>
        {(from || to) && (
          <Button type="button" variant="secondary" onClick={() => onApply("", "")}>
            {labels.rangeClear}
          </Button>
        )}
      </div>
      <p id="dashboard-range-scope" className="clear-both mt-2 text-[.8125rem] text-text-secondary">{labels.rangeScope}</p>
    </fieldset>
  );
}

function DemoBanner() {
  return (
    <section className="app-panel flex flex-wrap items-center justify-between gap-3 bg-accent-soft p-4 sm:px-6" data-testid="demo-banner">
      <div>
        <p className="text-sm font-semibold text-text-primary">{labels.demoBannerTitle}</p>
        <p className="mt-1 text-sm text-text-secondary">{labels.demoBannerDescription}</p>
      </div>
      <Button asChild variant="secondary">
        <Link href="/login">{labels.demoBannerCta}</Link>
      </Button>
    </section>
  );
}

export function DashboardLoadError() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  return (
    <section className="app-panel space-y-3 p-4 sm:p-6" data-testid="dashboard-error">
      <p role="alert" className="font-semibold text-text-primary">{labels.errorLoading}</p>
      <Button variant="secondary" onClick={() => startTransition(() => router.refresh())} disabled={pending}>
        {pending ? labels.loadingDashboard : labels.retry}
      </Button>
    </section>
  );
}

export function DashboardPageClient({
  initialPayload,
  isDemo = false,
  portfolioId,
  from = "",
  to = "",
}: {
  initialPayload: DashboardViewPayload;
  isDemo?: boolean;
  portfolioId?: string;
  from?: string;
  to?: string;
}) {
  const filters = useDateFilters(from, to, initialPayload);
  const query = new URLSearchParams(filters.queryString);
  if (!isDemo && portfolioId) query.set("portfolio_id", portfolioId);
  const { loading, error, payload, reload } = useDashboardData(
    initialPayload, query.toString(), filters.changed, isDemo, !from && !to,
  );

  return (
    <>
      {isDemo && <DemoBanner />}
      <section className="app-panel min-w-0 space-y-4 p-3.5 sm:p-5 lg:p-6" aria-labelledby="valuation-heading">
        <h2 id="valuation-heading" className="sr-only">{labels.valuationTitle}</h2>
        {error && (
          <div className="space-y-3" data-testid="dashboard-error">
            <p role="alert" className="font-semibold text-text-primary">{error}</p>
            <Button variant="secondary" onClick={() => void reload()}>{labels.retry}</Button>
          </div>
        )}
        {loading && (
          <p className="text-sm text-text-secondary" data-testid="dashboard-reloading" role="status">
            {labels.loadingDashboard}
          </p>
        )}
        <div aria-busy={loading}>
          <DashboardView payload={payload} range={<DateFilterBar from={filters.from} to={filters.to} onApply={filters.setFilters} />} />
        </div>
      </section>
    </>
  );
}
