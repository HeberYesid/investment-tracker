"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import { AuthFeedback, EmailField, PasswordField } from "@/features/auth/auth-fields";
import { AuthPostError, navigateAfterAuth, postAuth } from "@/features/auth/auth-post";
import { authCardClass, authLinkClass } from "@/features/auth/auth-styles";
import { authStrings } from "@/lib/i18n/auth";
import { safeRedirectPath } from "@/lib/supabase/auth-redirect";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { emailSchema } from "@/lib/validations/auth";

const signInPath = "/api/v1/auth/signin";

export function LoginForm() {
  const destinations = useSearchParams().getAll("next");
  const next = safeRedirectPath(destinations.length === 1 ? destinations[0] : null);
  const [pending, setPending] = useState<"password" | "magic" | null>(null);
  const [error, setError] = useState<string>();
  const [magicSent, setMagicSent] = useState(false);

  async function handleSignIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const data = new FormData(event.currentTarget);
    setPending("password");
    setError(undefined);
    setMagicSent(false);
    try {
      const result = await postAuth(signInPath, {
        email: data.get("email"), password: data.get("password"), next,
      }, authStrings.login.signInError);
      navigateAfterAuth(result.next);
    } catch (failure) {
      setError(failure instanceof AuthPostError ? failure.message : authStrings.login.signInError);
    } finally {
      setPending(null);
    }
  }

  async function handleMagicLink(form: HTMLFormElement) {
    if (pending) return;
    const parsed = emailSchema.safeParse(new FormData(form).get("email"));
    setMagicSent(false);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? authStrings.login.genericError);
      form.querySelector("input")?.focus();
      return;
    }
    setError(undefined);
    setPending("magic");
    try {
      const supabase = createBrowserSupabaseClient();
      const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || window.location.origin;
      const callback = new URL("/auth/callback", siteUrl);
      callback.searchParams.set("next", next);
      const { error } = await supabase.auth.signInWithOtp({
        email: parsed.data,
        options: { emailRedirectTo: callback.href },
      });
      if (error && (!error.status || error.status === 429 || error.status >= 500)) {
        setError(authStrings.login.genericError);
      } else {
        setMagicSent(true);
      }
    } catch {
      setError(authStrings.login.genericError);
    } finally {
      setPending(null);
    }
  }

  return (
    <form action={signInPath} method="post" onSubmit={handleSignIn} className={`${authCardClass} space-y-4`}>
      <EmailField credential />
      <PasswordField label={authStrings.login.passwordLabel} autoComplete="current-password" />
      <Button type="submit" className="min-h-12 w-full aria-disabled:opacity-50" aria-disabled={pending !== null}>
        {pending === "password" ? authStrings.login.signingIn : authStrings.login.passwordSubmit}
      </Button>
      <Button
        type="button"
        variant="secondary"
        className="min-h-12 w-full aria-disabled:opacity-50"
        aria-disabled={pending !== null}
        onClick={(event) => {
          if (event.currentTarget.form) void handleMagicLink(event.currentTarget.form);
        }}
      >
        {pending === "magic" ? authStrings.login.submitting : authStrings.login.submit}
      </Button>
      <div className="flex flex-wrap gap-x-6">
        <Link href="/auth/recovery" className={authLinkClass}>{authStrings.recovery.link}</Link>
        <Link href={{ pathname: "/auth/signup", query: next === "/" ? undefined : { next } }} className={authLinkClass}>
          {authStrings.signup.submit}
        </Link>
      </div>
      {magicSent && <h2 className="font-semibold text-text-primary">{authStrings.login.successTitle}</h2>}
      <AuthFeedback error={error} message={magicSent ? authStrings.login.successBody : undefined} />
    </form>
  );
}
