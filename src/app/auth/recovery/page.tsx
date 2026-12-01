import Link from "next/link";

import { authLinkClass, authMainClass } from "@/features/auth/auth-styles";
import { RecoveryRequestForm } from "@/features/auth/recovery-request-form";
import { authStrings } from "@/lib/i18n/auth";

export const metadata = { title: authStrings.recovery.title };

export default function RecoveryPage() {
  return (
    <main className={authMainClass}>
      <header>
        <h1 className="text-2xl font-bold text-text-primary">{authStrings.recovery.title}</h1>
        <p className="mt-2 text-sm text-text-secondary">{authStrings.recovery.description}</p>
      </header>
      <RecoveryRequestForm />
      <Link href="/login" className={authLinkClass}>{authStrings.error.backToLogin}</Link>
    </main>
  );
}
