import Link from "next/link";
import { authCardClass, authLinkClass, authMainClass } from "@/features/auth/auth-styles";
import { authStrings } from "@/lib/i18n/auth";

type SearchParams = { reason?: string };

export const metadata = {
  title: "Error de inicio de sesión · Investment Tracker",
};

export default async function AuthErrorPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const { reason } = await searchParams;
  const message =
    reason === "expired" || reason === "invalid" || reason === "missing_code"
      ? authStrings.error.expired
      : authStrings.error.generic;

  return (
    <main className={authMainClass}>
      <div className={authCardClass}>
        <h1 className="text-xl font-bold text-text-primary">
          {authStrings.error.title}
        </h1>
        <p className="mt-3 text-sm text-text-secondary">{message}</p>
        <div className="mt-2 flex flex-col items-start">
          <Link href="/auth/recovery" className={authLinkClass}>{authStrings.recovery.retry}</Link>
          <Link href="/login" className={authLinkClass}>{authStrings.error.backToLogin}</Link>
        </div>
      </div>
    </main>
  );
}
