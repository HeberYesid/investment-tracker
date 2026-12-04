"use client";

import { LogOut } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { authStrings } from "@/lib/i18n/auth";

export function SignOutButton() {
  const router = useRouter();
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [failed, setFailed] = useState(false);

  async function handleSignOut() {
    setIsSigningOut(true);
    setFailed(false);
    try {
      const response = await fetch("/api/v1/auth/signout", { method: "POST" });
      if (!response.ok) {
        setFailed(true);
        return;
      }
      router.push("/login");
      router.refresh();
    } catch {
      setFailed(true);
    } finally {
      setIsSigningOut(false);
    }
  }

  return (
    <div className="relative">
      <button
        type="button"
        onClick={handleSignOut}
        disabled={isSigningOut}
        className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-border-default bg-surface px-2.5 text-xs font-semibold text-text-primary transition-colors hover:bg-surface-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring disabled:pointer-events-none disabled:opacity-50 motion-reduce:transition-none sm:px-3 sm:text-sm"
      >
        {authStrings.nav.signOut}
        <LogOut className="size-3.5 shrink-0" aria-hidden="true" />
      </button>
      <span role="alert" className={failed ? "absolute right-0 top-full z-10 mt-1 w-40 rounded-lg border border-border-subtle bg-surface p-2 text-xs text-loss shadow-sm" : "sr-only"}>
        {failed ? authStrings.nav.signOutError : null}
      </span>
    </div>
  );
}
