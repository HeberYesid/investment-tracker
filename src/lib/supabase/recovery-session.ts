import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

import { openRecoveryCookie, recoveryKey, recoveryPermit } from "@/lib/supabase/recovery-seals";

const sessionClaims = z.object({ sub: z.uuid(), session_id: z.uuid() });

export async function getVerifiedSessionClaims(auth: SupabaseClient["auth"], token: string) {
  const { data, error } = await auth.getClaims(token);
  if (error) return null;
  const parsed = sessionClaims.safeParse(data?.claims);
  return parsed.success ? { sub: parsed.data.sub, sessionId: parsed.data.session_id } : null;
}

export async function authorizeRecovery(
  sealed: string | undefined,
  getAuth: () => Promise<SupabaseClient["auth"] | null>,
  attemptId?: string,
) {
  const key = recoveryKey();
  if (!key) return null;
  const permit = openRecoveryCookie(key, recoveryPermit, sealed);
  if (!permit || (attemptId !== undefined && attemptId !== permit.attemptId)) return null;

  try {
    const auth = await getAuth();
    if (!auth) return null;
    const { data, error } = await auth.getSession();
    const token = data.session?.access_token;
    if (error || !token) return null;

    const claims = await getVerifiedSessionClaims(auth, token);
    if (!claims || claims.sub !== permit.sub || claims.sessionId !== permit.sessionId) return null;

    const result = await auth.getUser(token);
    const user = result.data.user;
    if (result.error || user?.id !== permit.sub || !user.email || permit.expiresAt <= Date.now()) return null;

    return { token, email: user.email, attemptId: permit.attemptId };
  } catch {
    return null;
  }
}
