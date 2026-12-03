"use client";

import { useTransition } from "react";

import { Button } from "@/components/ui/button";
import { getDashboardLabels } from "@/lib/i18n/dashboard";

const labels = getDashboardLabels();

export default function AvanzadoError({ retry }: { retry: () => void }) {
  const [pending, startTransition] = useTransition();
  return (
    <section className="space-y-3 rounded-2xl bg-surface p-6 text-center shadow-sm ring-1 ring-red-200 dark:ring-red-800">
      <p role="alert" className="text-sm font-semibold text-red-700 dark:text-red-400">{labels.annualBenchmark.error}</p>
      <Button variant="secondary" size="sm" disabled={pending} onClick={() => startTransition(retry)}>{labels.retry}</Button>
      <p role="status" className={pending ? "text-sm text-text-secondary" : "sr-only"}>
        {pending ? labels.annualBenchmark.loading : ""}
      </p>
    </section>
  );
}
