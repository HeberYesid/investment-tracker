import { describe, it, expect, vi, afterEach } from "vitest";
import { NextRequest, NextResponse } from "next/server";
import { checkRateLimit } from "@/lib/rate-limit";
import { updateSession } from "@/lib/supabase/middleware";

vi.mock("@/lib/supabase/middleware", () => ({
  updateSession: vi.fn(async (req: NextRequest) => {
    const response = NextResponse.next({ request: req });
    response.cookies.set("sb-test-auth-token", "refreshed");
    response.cookies.delete("sb-test-auth-token-code-verifier");
    return response;
  }),
}));

vi.mock("@/lib/rate-limit", () => ({
  checkRateLimit: vi.fn(() => ({ allowed: true, remaining: 100, reset: 0 })),
  rateLimitHeaders: vi.fn(() => ({})),
}));

vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://test.supabase.co");
vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "test-key");

const { proxy } = await import("@/proxy");

afterEach(() => {
  vi.clearAllMocks();
});

function buildRequest(pathname: string, search?: string): NextRequest {
  return new NextRequest(new URL(`https://test.example.com${pathname}${search ?? ""}`));
}

describe("proxy code redirect", () => {
  it("redirects /?code=... to /auth/callback", async () => {
    const request = buildRequest("/", "?code=abc-123");

    const response = await proxy(request);

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe(
      "https://test.example.com/auth/callback?code=abc-123",
    );
  });

  it("does not redirect /api/* with code param", async () => {
    const request = buildRequest("/api/v1/trades", "?code=abc-123");

    const response = await proxy(request);

    expect(response.status).toBe(200);
  });

  it("does not redirect / without code", async () => {
    const request = buildRequest("/");

    const response = await proxy(request);

    expect(response.status).toBe(200);
  });

  it("does not redirect /trades with code param", async () => {
    const request = buildRequest("/trades", "?code=abc-123");

    const response = await proxy(request);

    expect(response.status).toBe(200);
  });
});

it.each([
  ["GET", "/auth/callback?flow=recovery&code=example"],
  ["POST", "/api/v1/auth/signup"],
  ["POST", "/api/v1/auth/recovery/update"],
])("deja %s %s a su handler sin publicar cookies previas", async (method, path) => {
  const response = await proxy(new NextRequest(`https://test.example.com${path}`, { method }));
  expect(updateSession).not.toHaveBeenCalled();
  expect(response.headers.get("set-cookie")).toBeNull();
  if (method === "POST") expect(checkRateLimit).toHaveBeenCalledOnce();
});

it("rechaza el alta al superar el límite antes de tocar la sesión", async () => {
  vi.mocked(checkRateLimit).mockReturnValueOnce({ allowed: false, remaining: 0, reset: 0 });
  const response = await proxy(new NextRequest("https://test.example.com/api/v1/auth/signup", { method: "POST" }));
  expect(response.status).toBe(429);
  expect(updateSession).not.toHaveBeenCalled();
});
