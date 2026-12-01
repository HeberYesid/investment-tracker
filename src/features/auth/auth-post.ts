import type { ErrorResponse } from "@/lib/api/errors";
import { safeRedirectPath } from "@/lib/supabase/auth-redirect";

export class AuthPostError extends Error {}

export async function postAuth(path: string, data: Record<string, unknown>, fallback: string) {
  const response = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  if (!response.ok) {
    const body: ErrorResponse | null = await response.json().catch(() => null);
    throw new AuthPostError(body?.error?.message ?? fallback);
  }
  return response.json();
}

export function navigateAfterAuth(next: unknown) {
  window.location.assign(safeRedirectPath(typeof next === "string" ? next : null));
}
