import { ArrowUpRight, BriefcaseBusiness } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";

import { getCurrentUser, getPortfolioContext } from "@/lib/supabase/auth";
import { navigationStrings } from "@/lib/i18n/dictionary";
import { authStrings } from "@/lib/i18n/auth";

import { AppBrand } from "./app-brand";
import { SignOutButton } from "./sign-out-button";
import { PortfolioSelector } from "./portfolio-selector";
import { NavigationLinks } from "./navigation-links";
import { ThemeToggleFab } from "./theme-toggle-fab";

function AppNav({ className }: { className: string }) {
  return (
    <nav aria-label={navigationStrings.name} className={className}>
      <Suspense fallback={<NavigationLinks fallback />}>
        <NavigationLinks />
      </Suspense>
    </nav>
  );
}

export async function MainNavigation() {
  const user = await getCurrentUser();
  const signedIn = user !== null;
  const context = signedIn ? await getPortfolioContext() : null;

  return (
    <>
      <header className="border-b border-border-subtle bg-surface">
        <div className="app-width flex flex-wrap items-center justify-between gap-x-2 gap-y-1 py-2 lg:min-h-18 lg:gap-x-4">
          <div className="min-w-0 flex-1 lg:flex-none"><AppBrand /></div>
          <AppNav className="hidden lg:block" />
          <div className="flex shrink-0 items-center gap-2">
            <ThemeToggleFab inline />
            {signedIn ? <SignOutButton /> : (
              <Link
                href="/login"
                className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-border-default bg-surface px-2.5 text-xs font-semibold text-text-primary transition-colors hover:bg-surface-soft motion-reduce:transition-none sm:px-3 sm:text-sm"
              >
                {authStrings.nav.signIn}
                <ArrowUpRight className="size-3.5 shrink-0" aria-hidden="true" />
              </Link>
            )}
          </div>
          <AppNav className="w-full lg:hidden" />
        </div>
      </header>
      {context?.kind === "active" && (
        <div className="app-width flex min-w-0 items-center gap-2 pt-4 sm:pt-5">
          <BriefcaseBusiness className="size-4 shrink-0 text-accent" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <PortfolioSelector key={context.portfolio.portfolioId} activeId={context.portfolio.portfolioId} options={context.options} />
          </div>
        </div>
      )}
    </>
  );
}
