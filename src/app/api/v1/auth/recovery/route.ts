import { randomUUID } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";

import { badRequest, forbidden, serverError } from "@/lib/api/errors";
import { authStrings } from "@/lib/i18n/auth";
import { authOrigin, isSameAuthOrigin, privateAuthResponse } from "@/lib/supabase/auth-response";
import { createRecoveryClient } from "@/lib/supabase/recovery-client";
import { recoveryKey, recoveryVerifier, setRecoveryCookie } from "@/lib/supabase/recovery-seals";
import { recoveryRequestSchema } from "@/lib/validations/auth";

export async function POST(request: NextRequest) {
  if (!isSameAuthOrigin(request)) {
    return privateAuthResponse(forbidden(authStrings.request.invalidOrigin));
  }

  const parsed = recoveryRequestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return privateAuthResponse(badRequest(authStrings.request.invalidBody));

  const key = recoveryKey();
  const client = key && createRecoveryClient();
  if (!key || !client) return privateAuthResponse(serverError(authStrings.recovery.unavailable));

  const origin = authOrigin(request);
  const redirectTo = new URL("/auth/callback?flow=recovery", origin).href;
  await client.auth.resetPasswordForEmail(parsed.data.email, { redirectTo }).catch(() => undefined);

  // El SDK escribe el verificador antes de contactar a Auth y puede borrarlo tras un error.
  const verifier = client.capturedVerifier();
  if (!verifier) return privateAuthResponse(serverError(authStrings.recovery.unavailable));

  const response = privateAuthResponse(NextResponse.json({ message: authStrings.recovery.sent }));
  setRecoveryCookie(response, origin, key, recoveryVerifier, { attemptId: randomUUID(), verifier });
  return response;
}
