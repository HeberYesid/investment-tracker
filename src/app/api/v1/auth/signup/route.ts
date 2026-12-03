import { NextResponse, type NextRequest } from "next/server";

import { badRequest, forbidden, serverError } from "@/lib/api/errors";
import { authStrings } from "@/lib/i18n/auth";
import { safeRedirectPath } from "@/lib/supabase/auth-redirect";
import { authOrigin, createResponseAuthClient, isSameAuthOrigin, privateAuthResponse } from "@/lib/supabase/auth-response";
import { credentialsSchema } from "@/lib/validations/auth";

export async function POST(request: NextRequest) {
  if (!isSameAuthOrigin(request)) {
    return privateAuthResponse(forbidden(authStrings.request.invalidOrigin));
  }

  const parsed = credentialsSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return privateAuthResponse(badRequest(authStrings.request.invalidBody));

  const { email, password } = parsed.data;
  const next = safeRedirectPath(parsed.data.next ?? null);
  const callback = new URL("/auth/callback", authOrigin(request));
  callback.searchParams.set("next", next);

  const confirmation = { message: authStrings.signup.confirmation };
  const response = privateAuthResponse(NextResponse.json(confirmation));
  try {
    const auth = createResponseAuthClient(request, response);
    if (auth) {
      const { data, error } = await auth.signUp({ email, password, options: { emailRedirectTo: callback.href } });
      if (!error && data.session) {
        const signedIn = privateAuthResponse(NextResponse.json({ next }));
        // Con sesión inmediata no hay un enlace que canjear. Conservar las
        // eliminaciones de cookies previas, pero no el verificador recién creado.
        for (const cookie of response.cookies.getAll()) {
          if (!cookie.value || !/-code-verifier(?:\.\d+)?$/.test(cookie.name)) {
            signedIn.cookies.set(cookie);
          }
        }
        return signedIn;
      }
      if (!error && data.user) {
        // Auth también responde con un usuario sin identidades cuando el correo ya existe.
        if (data.user.identities?.length === 0) return privateAuthResponse(NextResponse.json(confirmation));
        return response;
      }

      // El cliente SSR escribe el verificador antes de llamar a Auth. En caso de
      // error se descarta esa respuesta para conservar cualquier enlace previo.
      switch (error?.code) {
        case "user_already_exists":
        case "email_exists":
          return privateAuthResponse(NextResponse.json(confirmation));
        case "signup_disabled":
        case "email_provider_disabled":
          return privateAuthResponse(forbidden(authStrings.signup.disabled));
        case "weak_password":
          return privateAuthResponse(badRequest(authStrings.fields.weakPassword));
        case "email_address_invalid":
          return privateAuthResponse(badRequest(authStrings.fields.emailInvalid));
      }
    }
  } catch {
    // No propagar credenciales ni detalles internos del proveedor.
  }
  return privateAuthResponse(serverError(authStrings.signup.error));
}
