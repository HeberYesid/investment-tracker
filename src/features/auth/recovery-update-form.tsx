"use client";

import { useState, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import { AuthFeedback, PasswordField } from "@/features/auth/auth-fields";
import { AuthPostError, navigateAfterAuth, postAuth } from "@/features/auth/auth-post";
import { authCardClass } from "@/features/auth/auth-styles";
import { authStrings } from "@/lib/i18n/auth";

const updatePath = "/api/v1/auth/recovery/update";

export function RecoveryUpdateForm({ attemptId, email }: { attemptId: string; email: string }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const data = new FormData(event.currentTarget);
    setPending(true);
    setError(undefined);
    try {
      const result = await postAuth(updatePath, {
        password: data.get("password"), attemptId: data.get("attemptId"),
      }, authStrings.recovery.updateError);
      navigateAfterAuth(result.next);
    } catch (failure) {
      setError(failure instanceof AuthPostError ? failure.message : authStrings.recovery.updateError);
    } finally {
      setPending(false);
    }
  }

  return (
    <form action={updatePath} method="post" onSubmit={handleSubmit} className={`${authCardClass} space-y-4`}>
      <p className="break-all text-sm text-text-secondary">
        {authStrings.recovery.verifiedAccount} <strong className="text-text-primary">{email}</strong>
      </p>
      <input type="hidden" name="attemptId" value={attemptId} />
      <input type="hidden" name="username" autoComplete="username" value={email} />
      <PasswordField label={authStrings.recovery.newPassword} autoComplete="new-password" />
      <Button type="submit" className="min-h-12 w-full aria-disabled:opacity-50" aria-disabled={pending}>
        {pending ? authStrings.recovery.saving : authStrings.recovery.save}
      </Button>
      <AuthFeedback error={error} />
    </form>
  );
}
