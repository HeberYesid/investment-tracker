import { Suspense } from "react";
import { AppBrand } from "@/components/layout/app-brand";
import { ThemeToggleFab } from "@/components/layout/theme-toggle-fab";
import { LoginForm } from "@/features/auth/login-form";
import { authMainClass } from "@/features/auth/auth-styles";
import { authStrings } from "@/lib/i18n/auth";
import { getCurrentUser } from "@/lib/supabase/auth";
import { redirect } from "next/navigation";

export const metadata = {
  title: "Iniciar sesión · Investment Tracker",
};

async function LoginFormForGuest() {
  const user = await getCurrentUser();
  if (user) {
    redirect("/");
  }

  return <LoginForm />;
}

export default function LoginPage() {
  return (
    <>
      <header className="border-b border-border-subtle bg-surface">
        <div className="app-width flex min-h-16 items-center justify-between gap-4 py-2">
          <AppBrand />
          <ThemeToggleFab inline />
        </div>
      </header>
      <main className={authMainClass}>
        <div>
          <h1 className="app-page-title">{authStrings.login.title}</h1>
          <p className="app-page-description">{authStrings.login.subtitle}</p>
        </div>
        <Suspense fallback={null}>
          <LoginFormForGuest />
        </Suspense>
      </main>
    </>
  );
}
