import { NextResponse, type NextRequest } from "next/server";

import { safeRedirectPath } from "@/lib/supabase/auth-redirect";
import { authOrigin, callbackRequestOrigin, createResponseAuthClient, privateAuthResponse } from "@/lib/supabase/auth-response";
import { createRecoveryClient } from "@/lib/supabase/recovery-client";
import { clearRecoveryCookie, openRecoveryCookie, recoveryKey, recoveryPermit, recoveryVerifier, setRecoveryCookie } from "@/lib/supabase/recovery-seals";
import { getVerifiedSessionClaims } from "@/lib/supabase/recovery-session";

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const origin = callbackRequestOrigin(request);
  const [code, ...extraCodes] = searchParams.getAll("code");
  const [flow, ...extraFlows] = searchParams.getAll("flow");
  const failure = (reason: "missing_code" | "expired" | "invalid") =>
    privateAuthResponse(NextResponse.redirect(new URL(`/auth/error?reason=${reason}`, origin)));

  if (extraFlows.length || (flow !== undefined && flow !== "recovery") || extraCodes.length) {
    return failure("invalid");
  }
  if (!code) return failure("missing_code");

  try {
    if (flow === "recovery") {
      if (origin !== authOrigin(request)) return failure("invalid");
      return await finishRecovery(request, origin, code) ?? failure("invalid");
    }
    const destinations = searchParams.getAll("next");
    const next = safeRedirectPath(destinations.length === 1 ? destinations[0] : null);
    const response = privateAuthResponse(NextResponse.redirect(`${origin}${next}`));
    const auth = createResponseAuthClient(request, response);
    if (!auth) return failure("missing_code");
    const { error } = await auth.exchangeCodeForSession(code);
    if (!error) return response;
    return failure(error.message.toLowerCase().includes("expired") ? "expired" : "invalid");
  } catch {
    return failure("invalid");
  }
}

async function finishRecovery(request: NextRequest, origin: string, code: string) {
  const key = recoveryKey();
  if (!key) return null;
  const attempt = openRecoveryCookie(key, recoveryVerifier, request.cookies.get(recoveryVerifier.name)?.value);
  if (!attempt) return null;
  const client = createRecoveryClient(attempt.verifier);
  if (!client) return null;

  const { data, error } = await client.auth.exchangeCodeForSession(code);
  if (error || !data.session || !data.user) return null;
  const { access_token, refresh_token } = data.session;
  const issued = await getVerifiedSessionClaims(client.auth, access_token);
  if (!issued || issued.sub !== data.user.id) return null;

  const response = privateAuthResponse(NextResponse.redirect(new URL("/auth/recovery/update", origin)));
  const auth = createResponseAuthClient(request, response, { preserveMagicVerifier: true });
  if (!auth) return null;
  const adopted = await auth.setSession({ access_token, refresh_token });
  if (adopted.error || !adopted.data.session || adopted.data.user?.id !== issued.sub) return null;
  const claims = await getVerifiedSessionClaims(auth, adopted.data.session.access_token);
  if (!claims || issued.sub !== claims.sub || issued.sessionId !== claims.sessionId) return null;

  setRecoveryCookie(response, origin, key, recoveryPermit, { ...issued, attemptId: attempt.attemptId });
  clearRecoveryCookie(response, origin, recoveryVerifier.name);
  return response;
}
