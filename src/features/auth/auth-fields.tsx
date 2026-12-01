"use client";

import { useState } from "react";
import { authStrings } from "@/lib/i18n/auth";
import { authLinkClass } from "@/features/auth/auth-styles";

const authInputClass = "mt-2 block min-h-12 w-full rounded-2xl border-0 bg-surface-soft px-4 py-3 text-base text-text-primary ring-1 ring-border-subtle focus:outline-none focus:ring-2 focus:ring-focus-ring";
const authLabelClass = "block text-sm font-semibold text-text-secondary";

export function EmailField({ credential = false, id = "email" }: { credential?: boolean; id?: string }) {
  return (
    <div>
      <label htmlFor={id} className={authLabelClass}>{authStrings.login.emailLabel}</label>
      <input
        id={id}
        name="email"
        type="email"
        autoComplete={credential ? "username" : "email"}
        inputMode="email"
        enterKeyHint={credential ? "next" : "send"}
        spellCheck={false}
        required
        maxLength={254}
        onInvalid={({ currentTarget }) => currentTarget.setCustomValidity(
          currentTarget.validity.valueMissing ? authStrings.fields.emailRequired : authStrings.fields.emailInvalid,
        )}
        onInput={({ currentTarget }) => currentTarget.setCustomValidity("")}
        placeholder={authStrings.login.emailPlaceholder}
        className={authInputClass}
      />
    </div>
  );
}

export function PasswordField({ label, autoComplete }: {
  label: string;
  autoComplete: "current-password" | "new-password";
}) {
  const [visible, setVisible] = useState(false);

  return (
    <div>
      <label htmlFor={autoComplete} className={authLabelClass}>{label}</label>
      <input
        id={autoComplete}
        name="password"
        type={visible ? "text" : "password"}
        autoComplete={autoComplete}
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        enterKeyHint="done"
        required
        onInvalid={({ currentTarget }) => currentTarget.setCustomValidity(authStrings.fields.passwordRequired)}
        onInput={({ currentTarget }) => currentTarget.setCustomValidity("")}
        className={authInputClass}
      />
      <button type="button" className={authLinkClass} aria-controls={autoComplete} onClick={() => setVisible(!visible)}>
        {visible ? authStrings.fields.hidePassword : authStrings.fields.showPassword}
      </button>
    </div>
  );
}

export function AuthFeedback({ error, message }: { error?: string; message?: string }) {
  return (
    <>
      <p role="alert" className={error ? "text-sm font-medium text-rose-600 dark:text-rose-400" : "sr-only"}>{error}</p>
      <p role="status" className={message ? "text-sm text-text-secondary" : "sr-only"}>{message}</p>
    </>
  );
}
