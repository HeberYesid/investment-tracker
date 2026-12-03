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

const signupPath = "/api/v1/auth/signup";

export function SignupForm() {
  const destinations = useSearchParams().getAll("next");
  const next = safeRedirectPath(destinations.length === 1 ? destinations[0] : null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  const [message, setMessage] = useState<string>();

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    setPending(true);
    setError(undefined);
    setMessage(undefined);
    try {
      const result = await postAuth(signupPath, {
        email: data.get("email"), password: data.get("password"), next,
      }, authStrings.signup.error);
      if (typeof result.next === "string") {
        navigateAfterAuth(result.next);
      } else {
        form.reset();
        setMessage(result.message);
      }
    } catch (failure) {
      setError(failure instanceof AuthPostError ? failure.message : authStrings.signup.error);
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <form action={signupPath} method="post" onSubmit={handleSubmit} aria-labelledby="signup-title" className={`${authCardClass} space-y-4`}>
        <EmailField credential id="signup-email" />
        <PasswordField label={authStrings.login.passwordLabel} autoComplete="new-password" />
        <Button type="submit" className="min-h-12 w-full aria-disabled:opacity-50" aria-disabled={pending}>
          {pending ? authStrings.signup.submitting : authStrings.signup.submit}
        </Button>
        <AuthFeedback error={error} message={message} />
      </form>
      <Link href={{ pathname: "/login", query: next === "/" ? undefined : { next } }} className={`${authLinkClass} self-start`}>
        {authStrings.error.backToLogin}
      </Link>
    </>
  );
}
