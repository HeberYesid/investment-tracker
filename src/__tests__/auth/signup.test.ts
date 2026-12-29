import { createHash } from "node:crypto";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { POST } from "@/app/api/v1/auth/signup/route";
import { GET as confirmSignup } from "@/app/auth/callback/route";

const origin = "https://app.example.test";
const supabase = "https://test.supabase.co";
const credentials = { email: "new@example.test", password: " exact password " };
const destination = "/trades?filter=active";
const user = { id: "c536f5f5-799e-43fc-9af8-4fc561b7e21d", email: credentials.email };
const session = { user, access_token: "access", refresh_token: "refresh", expires_in: 3600 };
const authFetch = vi.fn<typeof fetch>();

function post(data: unknown, headers: HeadersInit = { origin }) {
  return POST(new NextRequest(`${origin}/api/v1/auth/signup`, {
    method: "POST",
    headers,
    body: JSON.stringify(data),
  }));
}

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", origin);
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", supabase);
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "test-key");
  vi.stubGlobal("fetch", authFetch);
  authFetch.mockReset();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("POST /api/v1/auth/signup", () => {
  it.each([
    ["localhost:3000", "http://localhost:3000", 200],
    ["127.0.0.1:3000", "http://127.0.0.1:3000", 200],
    ["127.0.0.1:3000", "http://localhost:3000", 403],
    ["localhost:3000", "http://127.0.0.1:3000", 403],
    ["localhost:3000", "http://localhost:3001", 403],
    ["localhost:3000", "https://localhost:3000", 403],
  ] as const)("valida el registro local en %s desde %s", async (host, origin, status) => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "http://127.0.0.1:3000");
    authFetch.mockResolvedValueOnce(Response.json(session));
    const response = await POST(new NextRequest(`http://${host}/api/v1/auth/signup`, {
      method: "POST",
      headers: { host, origin },
      body: JSON.stringify(credentials),
    }));
    expect(response.status).toBe(status);
    if (status === 200) expect(response.cookies.get("sb-test-auth-token")?.value).toBeTruthy();
    else expect(authFetch).not.toHaveBeenCalled();
  });

  it("deja el verificador sin iniciar sesión hasta canjear el código de confirmación", async () => {
    authFetch.mockResolvedValueOnce(Response.json(user));
    const response = await post({ ...credentials, email: ` ${credentials.email} `, next: destination });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ message: expect.stringContaining("Ábrelo en este mismo navegador") });
    expect(response.headers.get("cache-control")).toContain("no-store");
    const pendingCookies = response.cookies.getAll();
    expect(response.cookies.get("sb-test-auth-token-code-verifier")?.value).toBeTruthy();
    expect(pendingCookies.every(({ name }) =>
      name.startsWith("sb-test-auth-token-") && name.endsWith("-code-verifier")
    )).toBe(true);
    const [[url, init]] = authFetch.mock.calls;
    const endpoint = new URL(String(url));
    expect(endpoint.origin + endpoint.pathname).toBe(`${supabase}/auth/v1/signup`);
    expect(endpoint.searchParams.get("redirect_to")).toBe(`${origin}/auth/callback?next=%2Ftrades%3Ffilter%3Dactive`);
    expect(String(url)).not.toContain(credentials.password);
    expect(init?.method).toBe("POST");
    const signupBody = JSON.parse(String(init?.body));
    expect(signupBody).toMatchObject({
      ...credentials, code_challenge_method: "s256", code_challenge: expect.any(String),
    });

    authFetch.mockResolvedValueOnce(Response.json(session));
    const callback = new URL(endpoint.searchParams.get("redirect_to")!);
    callback.searchParams.set("code", "signup-confirmation-code");
    const confirmed = await confirmSignup(new NextRequest(callback, {
      headers: { cookie: pendingCookies.map(({ name, value }) => `${name}=${value}`).join("; ") },
    }));

    expect(confirmed.headers.get("location")).toBe(`${origin}${destination}`);
    expect(confirmed.cookies.get("sb-test-auth-token")?.value).toBeTruthy();
    const [tokenUrl, tokenInit] = authFetch.mock.calls[1];
    expect(tokenUrl).toBe(`${supabase}/auth/v1/token?grant_type=pkce`);
    const { auth_code, code_verifier } = JSON.parse(String(tokenInit?.body));
    expect(auth_code).toBe("signup-confirmation-code");
    expect(createHash("sha256").update(code_verifier).digest("base64url")).toBe(signupBody.code_challenge);
  });

  it("establece la sesión si Auth no exige confirmación y descarta un destino externo", async () => {
    authFetch.mockResolvedValueOnce(Response.json(session));
    const response = await post({ ...credentials, next: "//example.test/" });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ next: "/" });
    expect(response.cookies.get("sb-test-auth-token")?.value).toBeTruthy();
    expect(response.cookies.getAll().some(({ name, value }) => name.endsWith("-code-verifier") && value)).toBe(false);
  });

  it("rechaza otro origen y datos inválidos sin solicitar el alta", async () => {
    for (const headers of [new Headers({ origin: "https://other.example.test" }), new Headers()]) {
      expect((await post(credentials, headers)).status).toBe(403);
    }
    expect((await post({ ...credentials, password: "" })).status).toBe(400);
    expect((await post({ ...credentials, email: "sin-correo" })).status).toBe(400);
    expect(authFetch).not.toHaveBeenCalled();
  });

  it.each([
    ["weak_password", 400, "La contraseña no cumple los requisitos de seguridad"],
    ["signup_disabled", 403, "El registro no está habilitado"],
    ["unexpected_failure", 500, "No pudimos crear la cuenta"],
  ])("traduce el error %s y no publica cookies", async (errorCode, status, message) => {
    authFetch.mockResolvedValueOnce(Response.json({ error_code: errorCode, msg: "provider detail" }, { status: 422 }));
    const response = await post(credentials);

    expect(response.status).toBe(status);
    expect(response.cookies.getAll()).toEqual([]);
    expect(await response.json()).toMatchObject({ error: { message: expect.stringContaining(message) } });
  });

  it("muestra la confirmación neutra si el proveedor rechaza un correo ya registrado", async () => {
    authFetch.mockResolvedValueOnce(Response.json(user));
    authFetch.mockResolvedValueOnce(Response.json({ error_code: "user_already_exists" }, { status: 422 }));
    const pending = await post(credentials);
    const duplicate = await post(credentials);

    expect(duplicate.status).toBe(pending.status);
    expect(await duplicate.json()).toEqual(await pending.json());
    expect(duplicate.cookies.getAll()).toEqual([]);
  });

  it("conserva el verificador previo si el proveedor devuelve un usuario ofuscado", async () => {
    authFetch.mockResolvedValueOnce(Response.json({ ...user, identities: [] }));
    const response = await post(credentials, { origin, cookie: "sb-test-auth-token-code-verifier=previous" });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ message: expect.stringContaining("Ábrelo en este mismo navegador") });
    expect(response.cookies.getAll()).toEqual([]);
  });
});
