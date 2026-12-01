import { NextResponse, type NextRequest } from "next/server";
import { serverError } from "@/lib/api/errors";
import { authStrings } from "@/lib/i18n/auth";
import { authOrigin, createResponseAuthClient, privateAuthResponse } from "@/lib/supabase/auth-response";
import { clearRecoveryCookie, recoveryPermit, recoveryVerifier } from "@/lib/supabase/recovery-seals";

export async function POST(request: NextRequest) {
  const response = privateAuthResponse(NextResponse.json({ ok: true }));
  const auth = createResponseAuthClient(request, response);
  if (auth) {
    const { error } = await auth.signOut();
    if (error) return privateAuthResponse(serverError(authStrings.nav.signOutError));
  }

  const origin = authOrigin(request);
  clearRecoveryCookie(response, origin, recoveryPermit.name);
  clearRecoveryCookie(response, origin, recoveryVerifier.name);
  return response;
}
