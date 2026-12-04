import { MainNavigation } from "@/components/layout/main-navigation";
import { getImportLabels } from "@/lib/i18n/imports";
import { ImportPageClient } from "@/features/imports/import-page-client";
import { requireCurrentPortfolio } from "@/lib/supabase/auth";

const labels = getImportLabels();

export default async function ImportPage() {
  const portfolio = await requireCurrentPortfolio();
  const readOnly = portfolio.role === "VIEWER";

  return (
    <main className="min-h-screen bg-background text-text-primary">
      <MainNavigation />
      <div className="app-frame">
        <header className="app-page-heading">
          <div>
            <h1 className="app-page-title">{labels.title}</h1>
            <p className="app-page-description">{labels.description}</p>
          </div>
        </header>

        <ImportPageClient
          key={portfolio.portfolioId}
          portfolioId={portfolio.portfolioId}
          readOnly={readOnly}
        />
      </div>
    </main>
  );
}
