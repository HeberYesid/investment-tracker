import { afterEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/middleware";
import { checkRateLimit, checkSyncStatusRateLimit, rateLimitHeaders } from "@/lib/rate-limit";

const session = vi.hoisted(() => vi.fn());
vi.mock("@supabase/ssr", () => ({ createServerClient: session }));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
  session.mockReset();
});

function request(path: string, method = "GET") {
  return new NextRequest("https://example.test" + path, { method });
}

it("without Supabase settings only public routes and the cache POST reach handlers", async () => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
  for (const path of ["/", "/login", "/auth/callback", "/api/v1/auth/signin"]) {
    expect((await updateSession(request(path))).status).toBe(200);
  }
  const admin = "/api/v1/admin/cache/invalidate";
  expect((await updateSession(request(admin, "POST"))).status).toBe(200);
  expect((await updateSession(request(admin))).status).toBe(401);
  expect((await updateSession(request("/private"))).headers.get("location")).toBe("https://example.test/login");
  expect(session).not.toHaveBeenCalled();
});

it("expired sessions return JSON to the API and preserve the destination for login", async () => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://db.test");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "test");
  session.mockReturnValue({ auth: { getUser: async () => ({ data: { user: null } }) } });
  const api = await updateSession(request("/api/v1/trades"));
  expect(api.status).toBe(401);
  expect(await api.json()).toMatchObject({ error: { code: "UNAUTHORIZED" } });
  const redirect = await updateSession(request("/private?page=2"));
  expect(redirect.status).toBe(307);
  const login = new URL(redirect.headers.get("location")!);
  expect(login.pathname).toBe("/login");
  expect(login.searchParams.get("next")).toBe("/private?page=2");
  expect((await updateSession(request("/login"))).status).toBe(200);
});

it("refreshes cookies on both sides and enforces sameSite=lax", async () => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://db.test");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "test");
  const req = request("/private");
  req.cookies.set("session", "old");
  session.mockImplementation((_url, _key, { cookies }) => ({
    auth: {
      async getUser() {
        expect(cookies.getAll()).toContainEqual({ name: "session", value: "old" });
        cookies.setAll([{ name: "session", value: "new", options: { httpOnly: true, sameSite: "none" } }]);
        return { data: { user: { id: "owner" } } };
      },
    },
  }));
  const res = await updateSession(req);
  expect(res.status).toBe(200);
  expect(req.cookies.get("session")?.value).toBe("new");
  expect(res.cookies.get("session")).toMatchObject({ value: "new", httpOnly: true, sameSite: "lax" });
});

it("enforces the first forwarded address quota and expires entries independently", () => {
  vi.useFakeTimers();
  const time = Date.now() + 100000;
  vi.setSystemTime(time);
  const forwarded = new Request("https://example.test", { headers: { "x-forwarded-for": "192.0.2.1, 192.0.2.2" } });
  const direct = new Request("https://example.test", { headers: { "x-real-ip": "192.0.2.1" } });
  for (let i = 1; i <= 60; i++) expect(checkRateLimit(forwarded)).toMatchObject({ allowed: true, remaining: 60 - i });
  const blocked = checkRateLimit(direct);
  expect(blocked.allowed).toBe(false);
  expect(rateLimitHeaders(blocked)).toEqual({
    "X-RateLimit-Limit": "60", "X-RateLimit-Remaining": "0",
    "X-RateLimit-Reset": String(Math.ceil((time + 60000) / 1000)),
  });
  vi.advanceTimersByTime(20000);
  const other = request("/");
  expect(checkRateLimit(other).remaining).toBe(59);
  vi.advanceTimersByTime(40001);
  expect(checkRateLimit(direct).remaining).toBe(59);
  expect(checkRateLimit(other).remaining).toBe(58);
});

it("keeps rolling sync windows per user and frees exactly one slot at cutoff", () => {
  for (let i = 0; i < 60; i++) expect(checkSyncStatusRateLimit("a", 100000 + i)).toBe(true);
  expect(checkSyncStatusRateLimit("a", 159999)).toBe(false);
  expect(checkSyncStatusRateLimit("b", 159999)).toBe(true);
  expect(checkSyncStatusRateLimit("a", 160000)).toBe(true);
  expect(checkSyncStatusRateLimit("a", 160000)).toBe(false);
  expect(checkSyncStatusRateLimit("a", 220001)).toBe(true);
});
