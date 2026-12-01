import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

import { POST } from "@/app/api/v1/auth/recovery/route";

const origin = "https://app.example.test:8443";
const email = "synthetic@example.test";
const authFetch = vi.fn<typeof fetch>();

function post(requestOrigin = origin) {
  return POST(new NextRequest(`${origin}/api/v1/auth/recovery`, {
    method: "POST",
    headers: { origin: requestOrigin, cookie: "sb-test-auth-token-code-verifier=ordinary" },
    body: JSON.stringify({ email }),
  }));
}

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", origin);
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://test.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "test-key");
  vi.stubEnv("AUTH_RECOVERY_SECRET", "ab".repeat(32));
  vi.stubGlobal("fetch", authFetch);
  authFetch.mockReset();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it("la solicitud es indistinguible y no habilita cambios", async () => {
  const expectedMessage = "Si la cuenta existe, recibirás un enlace. Ábrelo en este mismo navegador.";
  const cookieValues = new Set<string>();
  const cookieShapes = new Set<string>();
  for (const [status, code] of [[200, ""], [404, "user_not_found"], [429, "over_email_send_rate_limit"], [500, "unexpected_failure"]] as const) {
    authFetch.mockResolvedValueOnce(Response.json(status === 200 ? {} : { error_code: code }, { status }));
    const response = await post();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ message: expectedMessage });
    expect(response.headers.get("cache-control")).toContain("no-store");
    const [cookie] = response.cookies.getAll();
    expect(response.cookies.getAll()).toHaveLength(1);
    expect(cookie).toMatchObject({ name: "it-recovery-verifier", httpOnly: true, sameSite: "lax", secure: true, maxAge: 3600 });
    cookieValues.add(cookie.value);
    const header = response.headers.get("set-cookie") ?? "";
    cookieShapes.add(header.replace(cookie.value, `<${cookie.value.length}>`).replace(/Expires=[^;]+; /, ""));

    const [url, options] = authFetch.mock.lastCall ?? [];
    expect(String(url)).toBe(`https://test.supabase.co/auth/v1/recover?redirect_to=${encodeURIComponent(`${origin}/auth/callback?flow=recovery`)}`);
    expect(JSON.parse(String(options?.body))).toMatchObject({ email, code_challenge_method: "s256" });
    expect(cookie.value).not.toContain("ordinary");
  }
  expect(cookieValues.size).toBe(4);
  expect(cookieShapes.size).toBe(1);
});

it("rechaza POST ajeno y deja la recuperación cerrada sin clave", async () => {
  expect((await post("https://other.example.test")).status).toBe(403);
  vi.stubEnv("AUTH_RECOVERY_SECRET", "");
  const unavailable = await post();
  expect(unavailable.status).toBe(500);
  expect(unavailable.headers.get("set-cookie")).toBeNull();
  expect(authFetch).not.toHaveBeenCalled();
});
