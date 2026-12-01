import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

import { POST } from "@/app/api/v1/auth/signin/route";

const { signIn } = vi.hoisted(() => ({ signIn: vi.fn() }));

vi.mock("@supabase/ssr", () => ({
  createServerClient: vi.fn((_url, _key, { cookies }) => ({
    auth: {
      async signInWithPassword(credentials: unknown) {
        cookies.setAll([{ name: "sb-test-auth-token", value: "session", options: { path: "/" } }], {
          "cache-control": "no-cache",
          expires: "0",
        });
        return signIn(credentials);
      },
    },
  })),
}));

const origin = "https://app.example.test:8443";
const credentials = { email: "tester@example.test", password: " exact password " };

function post(data: unknown, headers: HeadersInit = { origin }) {
  return POST(new NextRequest(`${origin}/api/v1/auth/signin`, {
    method: "POST",
    headers,
    body: JSON.stringify(data),
  }));
}

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", origin);
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://test.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "test-key");
  signIn.mockReset();
});

afterEach(() => vi.unstubAllEnvs());

describe("POST /api/v1/auth/signin", () => {
  it("responde igual ante credenciales inválidas y no crea sesión", async () => {
    for (const code of ["user_not_found", "email_not_confirmed", "invalid_credentials"]) {
      signIn.mockResolvedValue({ data: { session: null }, error: { code, status: 400 } });
      const response = await post(credentials);
      expect(response.status).toBe(401);
      expect(response.headers.get("set-cookie")).toBeNull();
      expect(await response.json()).toEqual({
        error: { code: "UNAUTHORIZED", message: "Correo electrónico o contraseña incorrectos." },
      });
    }
  });

  it("escribe cookies en la respuesta de acceso y rechaza POST de otro origen", async () => {
    for (const headers of [{ origin: "https://app.example.test" }, {}] as HeadersInit[]) {
      expect((await post(credentials, headers)).status).toBe(403);
    }
    expect(signIn).not.toHaveBeenCalled();

    signIn.mockResolvedValue({ data: { session: { access_token: "session" } }, error: null });
    const next = "/trades?filter=%2F%5C";
    const response = await post({ ...credentials, next });
    expect(signIn).toHaveBeenCalledWith(credentials);
    expect(response.headers.get("set-cookie")).toContain("sb-test-auth-token=session");
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(response.headers.get("expires")).toBe("0");
    expect(await response.json()).toEqual({ next });
    expect(response.url).not.toContain(credentials.password);
    for (const unsafe of [undefined, "//example.test", "/%255cexample.test"]) {
      expect(await (await post({ ...credentials, next: unsafe })).json()).toEqual({ next: "/" });
    }
  });
});
