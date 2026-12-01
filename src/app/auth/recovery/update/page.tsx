import Link from "next/link";
import { Suspense } from "react";

import { authLinkClass, authMainClass } from "@/features/auth/auth-styles";
import { RecoveryFormForVerifiedSession } from "@/features/auth/recovery-form-for-session";
import { authStrings } from "@/lib/i18n/auth";

export const metadata = { title: authStrings.recovery.updateTitle };

export default function RecoveryUpdatePage() {
  return (
    <main className={authMainClass}>
      <h1 className="text-2xl font-bold text-text-primary">{authStrings.recovery.updateTitle}</h1>
      <Suspense fallback={null}>
        <RecoveryFormForVerifiedSession />
      </Suspense>
      <Link href="/auth/recovery" prefetch={false} className={authLinkClass}>{authStrings.recovery.retry}</Link>
    </main>
  );
}
