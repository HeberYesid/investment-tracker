import { redirect } from "next/navigation";

import { MainNavigation } from "@/components/layout/main-navigation";
import { getPortfolioContext } from "@/lib/supabase/auth";
import { listMembers, MembershipOperationError } from "@/lib/api/portfolio-members";
import { getMemberLabels } from "@/lib/i18n/members";

import { MembersManagementClient } from "@/features/settings/members-management-client";
import { type Member } from "@/features/settings/members-types";

const labels = getMemberLabels();

export default async function MembersPage() {
  const context = await getPortfolioContext();
  if (context.kind === "anonymous") redirect("/login");
  if (context.kind !== "active" || context.portfolio.role !== "OWNER") redirect("/");
  const { user, supabase, portfolio } = context;

  let initialMembers: Member[] | null = null;
  try {
    initialMembers = await listMembers(supabase, portfolio.portfolioId);
  } catch (error) {
    if (error instanceof MembershipOperationError && error.code === "42501") redirect("/");
  }

  return (
    <main className="min-h-screen bg-background text-text-primary">
      <MainNavigation />
      <div className="app-frame">
        <header className="app-page-heading">
          <div>
            <h1 className="app-page-title">{labels.pageTitle}</h1>
            <p className="app-page-description">{labels.pageDescription}</p>
          </div>
        </header>

        {initialMembers ? (
          <MembersManagementClient key={portfolio.portfolioId} portfolioId={portfolio.portfolioId} initialMembers={initialMembers} currentUserId={user.id} />
        ) : <p role="alert">{labels.errorLoadMembers}</p>}
      </div>
    </main>
  );
}
