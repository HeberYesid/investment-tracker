import { NextResponse, type NextRequest } from "next/server";

import { badRequest, forbidden, serverError, unauthorized } from "@/lib/api/errors";
import { authStrings } from "@/lib/i18n/auth";
import { safeRedirectPath } from "@/lib/supabase/auth-redirect";
import { createResponseAuthClient, isSameAuthOrigin, privateAuthResponse } from "@/lib/supabase/auth-response";
import { credentialsSchema } from "@/lib/validations/auth";

export async function POST(request: NextRequest) {
  if (!isSameAuthOrigin(request)) {
    return privateAuthResponse(forbidden(authStrings.request.invalidOrigin));
  }

  const parsed = credentialsSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return privateAuthResponse(badRequest(authStrings.request.invalidBody));

  const { email, password, next } = parsed.data;
  const response = privateAuthResponse(NextResponse.json({ next: safeRedirectPath(next ?? null) }));
  try {
    const auth = createResponseAuthClient(request, response);
    if (auth) {
      const { data, error } = await auth.signInWithPassword({ email, password });
      if (!error && data.session) return response;
      if (error?.status && error.status < 500 && error.status !== 429) {
        return privateAuthResponse(unauthorized(authStrings.login.invalidCredentials));
      }
    }
  } catch {
    // No incluir datos de credenciales ni detalles de Auth en la respuesta.
  }
  return privateAuthResponse(serverError(authStrings.login.signInError));
}
