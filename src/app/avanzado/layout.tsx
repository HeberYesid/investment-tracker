import { Suspense, type ReactNode } from "react";

import { MainNavigation } from "@/components/layout/main-navigation";
import { getDashboardLabels } from "@/lib/i18n/dashboard";

export default function AvanzadoLayout({ children }: { children: ReactNode }) {
  return (
    <main className="min-h-screen bg-background text-text-primary">
      <div className="mx-auto flex min-h-screen w-full max-w-5xl flex-col gap-6 bg-surface px-4 py-5 sm:px-6 lg:px-8">
        <Suspense><MainNavigation /></Suspense>
        <section className="rounded-[2rem] bg-surface p-5 shadow-sm ring-1 ring-border-subtle sm:p-8">
          <h1 className="text-3xl font-bold tracking-tight text-text-primary sm:text-4xl">
            {getDashboardLabels().pageTitleAdvanced}
          </h1>
        </section>
        {children}
      </div>
    </main>
  );
}
