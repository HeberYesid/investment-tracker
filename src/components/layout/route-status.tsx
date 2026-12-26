"use client";

import { usePathname } from "next/navigation";
import { getDashboardLabels } from "@/lib/i18n/dashboard";
import { navigationStrings } from "@/lib/i18n/dictionary";

export function RouteStatus({ path }: { path: string }) {
  const message = path === "/avanzado" ? getDashboardLabels().annualBenchmark.loading
    : path === "/" ? getDashboardLabels().loadingDashboard : navigationStrings.loading;
  return <span role="status">{message}</span>;
}

export function CurrentRouteStatus() {
  return <RouteStatus path={usePathname()} />;
}
