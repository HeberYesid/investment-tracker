import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";

import { POST } from "@/app/api/v1/auth/recovery/update/route";
import { RecoveryFormForVerifiedSession } from "@/features/auth/recovery-form-for-session";
import { recoveryKey, recoveryPermit, recoveryVerifier, setRecoveryCookie } from "@/lib/supabase/recovery-seals";

const { session, claims, user, cookies } = vi.hoisted(() => ({
  session: vi.fn(), claims: vi.fn(), user: vi.fn(), cookies: vi.fn(),
}));
vi.mock("next/headers", () => ({ cookies }));
vi.mock("@supabase/ssr", () => ({
  createServerClient: vi.fn(() => ({ auth: { getSession: session, getClaims: claims, getUser: user } })),
}));

const origin = "https://app.example.test";
const sub = "3075bd86-4a29-499e-98ce-b987526b7b6a";
const sessionId = "0aa6fa5c-334c-413a-848d-a137b1f1cae2";
const attemptId = "2e05dc2d-0793-4f55-8bfd-364f8722e0f3";
const otherId = "2e05dc2d-0793-4f55-8bfd-364f8722e0f4";
const jwt = "jwt-from-current-session";
const password = " nuevo-valor exacto ";
const authFetch = vi.fn<typeof fetch>();

function seal(data = { sub, sessionId, attemptId }) {
  const response = new NextResponse();
  setRecoveryCookie(response, origin, recoveryKey()!, recoveryPermit, data);
  return response.cookies.get(recoveryPermit.name)!.value;
}

function post(permit: string | undefined, formAttempt = attemptId, requestOrigin = origin) {
  return POST(new NextRequest(`${origin}/api/v1/auth/recovery/update`, {
    method: "POST",
    headers: { origin: requestOrigin, ...(permit ? { cookie: `${recoveryPermit.name}=${permit}` } : {}) },
    body: JSON.stringify({ password, attemptId: formAttempt }),
  }));
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", origin);
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://test.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "test-key");
  vi.stubEnv("AUTH_RECOVERY_SECRET", "ab".repeat(32));
  vi.stubGlobal("fetch", authFetch);
  session.mockResolvedValue({ data: { session: { access_token: jwt } }, error: null });
  claims.mockResolvedValue({ data: { claims: { sub, session_id: sessionId } }, error: null });
  user.mockResolvedValue({ data: { user: { id: sub, email: "confirmed@example.test" } }, error: null });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it("la vista pide a Auth el usuario del mismo JWT antes de mostrar el formulario", async () => {
  const set = vi.fn();
  const permit = seal();
  cookies.mockResolvedValue({ get: () => ({ value: permit }), getAll: () => [], set });
  user.mockRejectedValueOnce(new Error("transient"));
  user.mockResolvedValueOnce({ data: { user: null }, error: { code: "session_not_found" } });
  user.mockResolvedValueOnce({ data: { user: { id: otherId } }, error: null });

  for (let index = 0; index < 3; index++) {
    const view = render(await RecoveryFormForVerifiedSession());
    expect(screen.getByRole("alert")).toHaveTextContent("Vuelve a abrir esta página o solicita otro enlace.");
    expect(screen.queryByLabelText("Nueva contraseña")).not.toBeInTheDocument();
    view.unmount();
  }
  render(await RecoveryFormForVerifiedSession());
  expect(screen.getByLabelText("Nueva contraseña")).toBeVisible();
  expect(screen.getByText("confirmed@example.test")).toBeVisible();
  expect(claims.mock.calls).toEqual(Array.from({ length: 4 }, () => [jwt]));
  expect(user.mock.calls).toEqual(claims.mock.calls);
  expect(set).not.toHaveBeenCalled();
});

it("rechaza autorización fabricada, vencida, ausente o de otra sesión o intento", async () => {
  vi.useFakeTimers();
  const old = seal();
  vi.setSystemTime(Date.now() + 600_001);
  const wrongPurpose = new NextResponse();
  setRecoveryCookie(wrongPurpose, origin, recoveryKey()!, recoveryVerifier, { attemptId, verifier: "opaque" });
  const wrongSeal = wrongPurpose.cookies.get(recoveryVerifier.name)!.value;
  for (const permit of [undefined, "fabricada", wrongSeal, old, seal({ sub: otherId, sessionId, attemptId }), seal({ sub, sessionId: otherId, attemptId })]) {
    const response = await post(permit);
    expect(response.status).toBe(403);
    expect(response.headers.get("set-cookie")).toBeNull();
  }
  expect((await post(seal(), otherId)).status).toBe(403);
  expect((await post(seal(), attemptId, "https://other.example.test")).status).toBe(403);
  user.mockResolvedValueOnce({ data: { user: null }, error: { code: "session_not_found" } });
  expect((await post(seal())).status).toBe(403);
  expect(authFetch).not.toHaveBeenCalled();
});

it("actualiza solo con el JWT verificado en el POST", async () => {
  const permit = seal();
  user.mockImplementation(async () => {
    session.mockResolvedValue({ data: { session: { access_token: "changed-cookie" } }, error: null });
    return { data: { user: { id: sub, email: "confirmed@example.test" } }, error: null };
  });
  authFetch.mockResolvedValueOnce(Response.json({}, { status: 200 }));
  const response = await post(permit);
  expect(session).toHaveBeenCalledTimes(1);
  expect(claims).toHaveBeenCalledWith(jwt);
  expect(user).toHaveBeenCalledWith(jwt);
  expect(authFetch).toHaveBeenCalledWith("https://test.supabase.co/auth/v1/user", expect.objectContaining({
    method: "PUT", headers: expect.objectContaining({ Authorization: `Bearer ${jwt}`, apikey: "test-key" }),
    body: JSON.stringify({ password }),
  }));
  expect(response.headers.get("cache-control")).toContain("no-store");
  expect(response.cookies.getAll()).toMatchObject([{ name: recoveryPermit.name, maxAge: 0 }]);
  expect(await response.json()).toEqual({ next: "/" });

  authFetch.mockResolvedValueOnce(Response.json({ error_code: "weak_password" }, { status: 422 }));
  const rejected = await post(permit);
  expect(rejected.status).toBe(400);
  expect(rejected.headers.get("set-cookie")).toBeNull();
});
