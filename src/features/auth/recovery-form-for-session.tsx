import { cookies } from "next/headers";

import { RecoveryUpdateForm } from "@/features/auth/recovery-update-form";
import { authStrings } from "@/lib/i18n/auth";
import { recoveryPermit } from "@/lib/supabase/recovery-seals";
import { authorizeRecovery } from "@/lib/supabase/recovery-session";
import { createUserSupabaseClient } from "@/lib/supabase/server";

export async function RecoveryFormForVerifiedSession() {
  const store = await cookies();
  const authorization = await authorizeRecovery(
    store.get(recoveryPermit.name)?.value,
    async () => (await createUserSupabaseClient()).auth,
  );
  if (!authorization) {
    return <p role="alert" className="text-sm text-text-secondary">{authStrings.recovery.updateUnavailable}</p>;
  }
  return <RecoveryUpdateForm email={authorization.email} attemptId={authorization.attemptId} />;
}
