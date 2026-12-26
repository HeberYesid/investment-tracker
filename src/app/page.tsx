import { Suspense } from "react";

import { MainNavigation } from "@/components/layout/main-navigation";
import { SyncNowButton } from "@/features/dashboard/sync-now-button";
import { StalePriceSyncTrigger } from "@/features/dashboard/stale-price-sync-trigger";
import { getDashboardLabels } from "@/lib/i18n/dashboard";
import { logger } from "@/lib/logger";
import { evaluateFreshness, getMarketDataFreshness } from "@/lib/market-data/freshness";
import { getPortfolioContext, type PortfolioContext } from "@/lib/supabase/auth";
import { portfolioStrings } from "@/lib/i18n/portfolios";

import { DashboardDataLoader } from "@/features/dashboard/dashboard-data-loader";

const labels = getDashboardLabels();

async function SyncControls({ context }: {
  context: Extract<PortfolioContext, { kind: "active" }>;
}) {
  let shouldBackgroundSync = false;
  let lastSyncFinishedAt: string | null = null;
  try {
    const freshness = await getMarketDataFreshness(context.supabase);
    if (freshness) {
      shouldBackgroundSync = evaluateFreshness(freshness).shouldBackgroundSync;
      lastSyncFinishedAt = freshness.lastSyncFinishedAt;
    }
  } catch (error) {
    logger.error("dashboard", "Failed to fetch market data freshness:", error);
  }
  return (
    <>
      <SyncNowButton lastSyncedAt={lastSyncFinishedAt} />
      <StalePriceSyncTrigger shouldSync={shouldBackgroundSync} canSync={context.portfolio.role === "OWNER"} />
    </>
  );
}

export default async function Home({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const context = await getPortfolioContext();

  return (
    <main className="min-h-screen bg-background text-text-primary">
      <MainNavigation />
      <div className="app-frame">
        <header className="app-page-heading">
          <div>
            <h1 className="app-page-title">{labels.pageTitle}</h1>
            <p className="app-page-description">{labels.pageSubtitle}</p>
          </div>
          {context.kind === "active" && (
            <Suspense fallback={null}>
              <SyncControls context={context} />
            </Suspense>
          )}
        </header>

        {context.kind === "active" || context.kind === "anonymous" ? (
          <DashboardDataLoader context={context} searchParams={searchParams} />
        ) : (
          <p role="status" className="app-panel p-4 text-text-secondary">
            {context.kind === "no-membership" ? portfolioStrings.noMembership : portfolioStrings.membershipError}
          </p>
        )}
      </div>
    </main>
  );
}
