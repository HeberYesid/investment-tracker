import type { ReactNode } from "react";

import { ThemeToggleFab } from "@/components/layout/theme-toggle-fab";

export default function AuthLayout({ children }: { children: ReactNode }) {
  return <>{children}<ThemeToggleFab /></>;
}
