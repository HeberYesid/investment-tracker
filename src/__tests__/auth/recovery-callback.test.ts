import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";

import { GET } from "@/app/auth/callback/route";
import { recoveryKey, recoveryVerifier, setRecoveryCookie } from "@/lib/supabase/recovery-seals";

const { exchange, magicExchange, getClaims, setSession, receivedCookies } = vi.hoisted(() => ({
  exchange: vi.fn(), magicExchange: vi.fn(), getClaims: vi.fn(), setSession: vi.fn(), receivedCookies: vi.fn(),
}));

vi.mock("@supabase/supabase-js", () => ({
  createClient: vi.fn((_url, _key, { auth: { storage, storageKey } }) => ({
    auth: {
      getClaims,
      async exchangeCodeForSession(code: string) {
        return exchange(code, await storage.getItem(`${storageKey}-code-verifier`));
      },
    },
  })),
}));

vi.mock("@supabase/ssr", () => ({
  createServerClient: vi.fn((_url, _key, { cookies }) => {
    const write = () => cookies.setAll([
      { name: "sb-test-auth-token", value: "new-session", options: { path: "/" } },
      { name: "sb-test-auth-token-code-verifier", value: "", options: { path: "/", maxAge: 0 } },
    ], { expires: "0" });
    return {
      auth: {
        getClaims,
        async exchangeCodeForSession(code: string) {
          receivedCookies(cookies.getAll());
          await write();
          return magicExchange(code);
        },
        async setSession(tokens: unknown) {
          receivedCookies(cookies.getAll());
          await write();
          return setSession(tokens);
        },
      },
    };
  }),
}));

const origin = "https://app.example.test:8443";
const user = { id: "3075bd86-4a29-499e-98ce-b987526b7b6a", email: "person@example.test" };
const sessionId = "0aa6fa5c-334c-413a-848d-a137b1f1cae2";
const attemptId = "2e05dc2d-0793-4f55-8bfd-364f8722e0f3";
const session = { access_token: "issued", refresh_token: "refresh" };

function callback(query: string, withVerifier = true, requestOrigin = origin, host?: string) {
  const state = new NextResponse();
  setRecoveryCookie(state, origin, recoveryKey()!, recoveryVerifier, { attemptId, verifier: "\"opaque/recovery\"" });
  const sealed = withVerifier ? `; ${recoveryVerifier.name}=${state.cookies.get(recoveryVerifier.name)?.value}` : "";
  return GET(new NextRequest(`${requestOrigin}/auth/callback?${query}`, {
    headers: { cookie: `sb-test-auth-token=prior-session; sb-test-auth-token-code-verifier=magic${sealed}`, ...(host ? { host } : {}) },
  }));
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://test.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "test-key");
  vi.stubEnv("AUTH_RECOVERY_SECRET", "ab".repeat(32));
  getClaims.mockResolvedValue({ data: { claims: { sub: user.id, session_id: sessionId } }, error: null });
  setSession.mockResolvedValue({ data: { user, session }, error: null });
});

afterEach(() => vi.unstubAllEnvs());

it("el permiso se emite solo al canjear con el indicador y verificador de recuperación", async () => {
  const noSession = { data: { session: null, user: null }, error: { message: "invalid" } };
  exchange.mockResolvedValue(noSession);
  magicExchange.mockResolvedValue(noSession);

  for (const [query, hasVerifier] of [
    ["code=magic&flow=recovery", true],
    ["code=recovery&flow=recovery", false],
    ["code=recovery&flow=recovery&flow=magic", true],
    ["code=recovery&next=/auth/recovery/update", true],
  ] as const) {
    const response = await callback(query, hasVerifier);
    expect(new URL(response.headers.get("location")!).pathname).toBe("/auth/error");
    expect(response.cookies.getAll()).toHaveLength(0);
  }
  expect(exchange.mock.calls).toEqual([["magic", "\"opaque/recovery\""]]);
  expect(magicExchange.mock.calls).toEqual([["recovery"]]);
  expect(receivedCookies.mock.lastCall?.[0]).toContainEqual({ name: "sb-test-auth-token-code-verifier", value: "magic" });
  expect(setSession).not.toHaveBeenCalled();

  exchange.mockResolvedValue({ data: { user, session }, error: null });
  const response = await callback("code=recovery&flow=recovery&next=/trades");
  expect(exchange.mock.lastCall).toEqual(["recovery", "\"opaque/recovery\""]);
  expect(setSession).toHaveBeenCalledWith(session);
  expect(receivedCookies.mock.lastCall?.[0]).not.toContainEqual(expect.objectContaining({ name: "sb-test-auth-token-code-verifier" }));
  expect(response.headers.get("location")).toBe(`${origin}/auth/recovery/update`);
  expect(response.headers.get("cache-control")).toContain("no-store");
  expect(response.headers.get("referrer-policy")).toBe("no-referrer");
  expect(response.headers.get("expires")).toBe("0");
  expect(response.cookies.get("sb-test-auth-token")?.value).toBe("new-session");
  expect(response.cookies.has("sb-test-auth-token-code-verifier")).toBe(false);
  expect(response.cookies.get("it-recovery-verifier")?.maxAge).toBe(0);
  expect(response.cookies.get("it-recovery-permit")).toMatchObject({ maxAge: 600, httpOnly: true });
});

it("no publica la sesión cuando la adopción cambia la identidad o la sesión", async () => {
  exchange.mockResolvedValue({ data: { user, session }, error: null });
  setSession.mockResolvedValue({ data: { user, session: { ...session, access_token: "different" } }, error: null });
  getClaims.mockResolvedValueOnce({ data: { claims: { sub: user.id, session_id: sessionId } }, error: null });
  getClaims.mockResolvedValueOnce({ data: { claims: { sub: user.id, session_id: attemptId } }, error: null });
  const response = await callback("code=recovery&flow=recovery");
  expect(new URL(response.headers.get("location")!).pathname).toBe("/auth/error");
  expect(response.cookies.getAll()).toHaveLength(0);
});

it("conserva el origen externo de loopback aunque Next normalice la URL", async () => {
  const local = "http://127.0.0.1:3100";
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", local);
  exchange.mockResolvedValue({ data: { user, session }, error: null });
  const foreign = await callback("code=recovery&flow=recovery", true, "http://localhost:3100", "localhost:3100");
  expect(foreign.headers.get("location")).toContain("/auth/error");
  expect(exchange).not.toHaveBeenCalled();
  const result = await callback("code=recovery&flow=recovery", true, local, "127.0.0.1:3100");
  expect(result.headers.get("location")).toBe(`${local}/auth/recovery/update`);
  expect(result.cookies.has("it-recovery-permit")).toBe(true);
});
