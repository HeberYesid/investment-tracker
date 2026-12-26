import { createServerClient } from "@supabase/ssr";
import type { NextRequest, NextResponse } from "next/server";

export function authOrigin(request: Request): string {
  return new URL(process.env.NEXT_PUBLIC_SITE_URL || request.url).origin;
}

export function callbackRequestOrigin(request: NextRequest): string {
  const url = new URL(request.url);
  const canonical = new URL(authOrigin(request));

  // Next normaliza 127.0.0.1 a localhost. Solo recuperar ese host desde la
  // cabecera si coincide exactamente con la configuración y con el puerto real.
  if (canonical.hostname === "127.0.0.1" && url.hostname === "localhost" &&
      url.protocol === canonical.protocol && url.port === canonical.port &&
      request.headers.get("host") === canonical.host) {
    return canonical.origin;
  }
  return url.origin;
}

export function isSameAuthOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  const canonical = new URL(authOrigin(request));
  const localHosts = ["localhost", "127.0.0.1"];
  if (!localHosts.includes(canonical.hostname)) return origin === canonical.origin;

  // Next puede normalizar la IP a localhost. Host conserva el destino del navegador.
  const url = new URL(request.url);
  if (!localHosts.includes(url.hostname) || url.protocol !== canonical.protocol ||
      url.port !== canonical.port) return false;

  const host = request.headers.get("host") ?? url.host;
  return localHosts.some((hostname) => {
    const allowed = new URL(canonical.origin);
    allowed.hostname = hostname;
    return host === allowed.host && origin === allowed.origin;
  });
}

export function privateAuthResponse<T extends NextResponse>(response: T): T {
  response.headers.set("Cache-Control", "private, no-store");
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
}

export function createResponseAuthClient(
  request: NextRequest,
  response: NextResponse,
  { preserveMagicVerifier = false, writeCookies = true } = {},
) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return null;

  const includeCookie = (name: string) =>
    !preserveMagicVerifier || !/-code-verifier(?:\.\d+)?$/.test(name);

  return createServerClient(url, key, {
    cookies: {
      getAll: () => request.cookies.getAll().filter(({ name }) => includeCookie(name)),
      setAll(cookiesToSet, headers) {
        if (!writeCookies) return;
        for (const { name, value, options } of cookiesToSet) {
          if (includeCookie(name)) {
            response.cookies.set(name, value, { ...options, sameSite: "lax" });
          }
        }
        for (const [name, value] of Object.entries(headers ?? {})) {
          response.headers.set(name, value);
        }
        privateAuthResponse(response);
      },
    },
  }).auth;
}
