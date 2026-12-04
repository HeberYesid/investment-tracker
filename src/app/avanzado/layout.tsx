import { Suspense, type ReactNode } from "react";

import { MainNavigation } from "@/components/layout/main-navigation";
import { getDashboardLabels } from "@/lib/i18n/dashboard";
import { navigationStrings } from "@/lib/i18n/dictionary";

export default function AvanzadoLayout({ children }: { children: ReactNode }) {
  return (
    <main className="min-h-screen bg-background text-text-primary">
      <Suspense><MainNavigation /></Suspense>
      <div className="app-frame">
        <header className="app-page-heading">
          <div>
            <h1 className="app-page-title">{getDashboardLabels().pageTitleAdvanced}</h1>
            <p className="app-page-description">{navigationStrings.advancedDescription}</p>
          </div>
        </header>
        {children}
      </div>
    </main>
  );
}
