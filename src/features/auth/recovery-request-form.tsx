"use client";

import { useState, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import { AuthFeedback, EmailField } from "@/features/auth/auth-fields";
import { AuthPostError, postAuth } from "@/features/auth/auth-post";
import { authCardClass } from "@/features/auth/auth-styles";
import { authStrings } from "@/lib/i18n/auth";

const recoveryPath = "/api/v1/auth/recovery";

export function RecoveryRequestForm() {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  const [message, setMessage] = useState<string>();

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const data = new FormData(event.currentTarget);
    setPending(true);
    setError(undefined);
    setMessage(undefined);
    try {
      const result = await postAuth(recoveryPath, { email: data.get("email") }, authStrings.recovery.unavailable);
      setMessage(result.message);
    } catch (failure) {
      setError(failure instanceof AuthPostError ? failure.message : authStrings.recovery.unavailable);
    } finally {
      setPending(false);
    }
  }

  return (
    <form action={recoveryPath} method="post" onSubmit={handleSubmit} className={`${authCardClass} space-y-4`}>
      <EmailField />
      <Button type="submit" className="min-h-12 w-full aria-disabled:opacity-50" aria-disabled={pending}>
        {pending ? authStrings.recovery.sending : authStrings.recovery.send}
      </Button>
      <AuthFeedback error={error} message={message} />
    </form>
  );
}
