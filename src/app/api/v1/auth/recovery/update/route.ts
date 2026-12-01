import { NextResponse, type NextRequest } from "next/server";

import { badRequest, forbidden, serverError } from "@/lib/api/errors";
import { authStrings } from "@/lib/i18n/auth";
import { authOrigin, createResponseAuthClient, isSameAuthOrigin, privateAuthResponse } from "@/lib/supabase/auth-response";
import { clearRecoveryCookie, recoveryPermit } from "@/lib/supabase/recovery-seals";
import { authorizeRecovery } from "@/lib/supabase/recovery-session";
import { recoveryUpdateSchema } from "@/lib/validations/auth";

export async function POST(request: NextRequest) {
  if (!isSameAuthOrigin(request)) {
    return privateAuthResponse(forbidden(authStrings.request.invalidOrigin));
  }

  const parsed = recoveryUpdateSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return privateAuthResponse(badRequest(authStrings.request.invalidBody));

  const { password, attemptId } = parsed.data;
  const response = privateAuthResponse(NextResponse.json({ next: "/" }));
  const authorization = await authorizeRecovery(
    request.cookies.get(recoveryPermit.name)?.value,
    async () => createResponseAuthClient(request, response, { writeCookies: false }),
    attemptId,
  );
  if (!authorization) return privateAuthResponse(forbidden(authStrings.recovery.updateUnavailable));

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const apikey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !apikey) return privateAuthResponse(serverError(authStrings.recovery.updateError));

  try {
    // Fijar el JWT verificado: updateUser() volvería a resolver la sesión del cliente.
    const result = await fetch(new URL("/auth/v1/user", url).href, {
      method: "PUT",
      headers: {
        apikey,
        Authorization: `Bearer ${authorization.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ password }),
      cache: "no-store",
      redirect: "error",
    });
    if (result.ok) {
      clearRecoveryCookie(response, authOrigin(request), recoveryPermit.name);
      return response;
    }
    const body = await result.json().catch(() => null);
    if (body?.error_code === "weak_password" || body?.code === "weak_password") {
      return privateAuthResponse(badRequest(authStrings.recovery.weakPassword));
    }
    if (body?.error_code === "same_password" || body?.code === "same_password") {
      return privateAuthResponse(badRequest(authStrings.recovery.samePassword));
    }
    if (result.status === 401 || result.status === 403) {
      return privateAuthResponse(forbidden(authStrings.recovery.updateUnavailable));
    }
  } catch {
    // La autorización se conserva si Auth no confirma la escritura.
  }
  return privateAuthResponse(serverError(authStrings.recovery.updateError));
}
