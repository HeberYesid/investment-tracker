import { Suspense } from "react";
import { redirect } from "next/navigation";

import { SignupForm } from "@/features/auth/signup-form";
import { authMainClass } from "@/features/auth/auth-styles";
import { authStrings } from "@/lib/i18n/auth";
import { getCurrentUser } from "@/lib/supabase/auth";

export const metadata = { title: authStrings.signup.title };

async function SignupFormForGuest() {
  if (await getCurrentUser()) redirect("/");
  return <SignupForm />;
}

export default function SignupPage() {
  return (
    <main className={authMainClass}>
      <header>
        <h1 id="signup-title" className="text-2xl font-bold text-text-primary">{authStrings.signup.title}</h1>
        <p className="mt-2 text-sm text-text-secondary">{authStrings.signup.description}</p>
      </header>
      <Suspense fallback={null}>
        <SignupFormForGuest />
      </Suspense>
    </main>
  );
}
