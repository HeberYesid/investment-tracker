import { getDashboardLabels } from "@/lib/i18n/dashboard";

export default function Loading() {
  return (
    <p role="status" className="rounded-2xl p-5 text-sm text-text-secondary ring-1 ring-border-subtle">
      {getDashboardLabels().annualBenchmark.loading}
    </p>
  );
}
