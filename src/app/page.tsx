import { Suspense } from "react";

import { MainNavigation } from "@/components/layout/main-navigation";
import { SyncNowButton } from "@/features/dashboard/sync-now-button";
import { StalePriceSyncTrigger } from "@/features/dashboard/stale-price-sync-trigger";
import { getDashboardLabels } from "@/lib/i18n/dashboard";
import { logger } from "@/lib/logger";
import { evaluateFreshness, getMarketDataFreshness } from "@/lib/market-data/freshness";
import { getPortfolioContext } from "@/lib/supabase/auth";
import { portfolioStrings } from "@/lib/i18n/portfolios";

import { DashboardDataLoader } from "@/features/dashboard/dashboard-data-loader";

const labels = getDashboardLabels();

function DashboardSkeleton() {
  return (
    <div
      className="app-panel space-y-4 p-4 sm:p-6"
      aria-busy="true"
      data-testid="dashboard-skeleton"
    >
      <p role="status" className="text-sm text-text-secondary">{labels.loadingDashboard}</p>
      <div aria-hidden="true" className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        <div className="h-54 rounded-xl bg-surface-muted motion-safe:animate-pulse lg:h-80" />
        <div className="h-44 rounded-xl bg-surface-muted motion-safe:animate-pulse lg:h-80" />
      </div>
    </div>
  );
}

export default async function Home({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const context = await getPortfolioContext();
  let shouldBackgroundSync = false;
  let canSync = false;
  let lastSyncFinishedAt: string | null = null;

  if (context.kind === "active") {
    try {
      const freshness = await getMarketDataFreshness(context.supabase);
      if (freshness) {
        const evaluation = evaluateFreshness(freshness);
        shouldBackgroundSync = evaluation.shouldBackgroundSync;
        lastSyncFinishedAt = freshness.lastSyncFinishedAt;
      }
    } catch (error) {
      logger.error("dashboard", "Failed to fetch market data freshness:", error);
    }

    canSync = context.portfolio.role === "OWNER";
  }

  return (
    <main className="min-h-screen bg-background text-text-primary">
      <MainNavigation />
      <div className="app-frame">
        <header className="app-page-heading">
          <div>
            <h1 className="app-page-title">{labels.pageTitle}</h1>
            <p className="app-page-description">{labels.pageSubtitle}</p>
          </div>
          {context.kind === "active" && <SyncNowButton lastSyncedAt={lastSyncFinishedAt} />}
        </header>

        {context.kind === "active" && (
          <StalePriceSyncTrigger
            shouldSync={shouldBackgroundSync}
            canSync={canSync}
          />
        )}

        {context.kind === "active" || context.kind === "anonymous" ? (
          <Suspense fallback={<DashboardSkeleton />}>
            <DashboardDataLoader context={context} searchParams={searchParams} />
          </Suspense>
        ) : (
          <p role="status" className="app-panel p-4 text-text-secondary">
            {context.kind === "no-membership" ? portfolioStrings.noMembership : portfolioStrings.membershipError}
          </p>
        )}
      </div>
    </main>
  );
}
