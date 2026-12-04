"use client";

import { Moon, Sun } from "lucide-react";

import { getThemeLabels } from "@/lib/i18n/theme";
import {
  nextThemeMode,
  type ThemeMode,
} from "@/lib/theme/constants";
import { useTheme } from "@/lib/theme/theme-provider";

const labels = getThemeLabels();

function labelFor(mode: ThemeMode) {
  if (mode === "light") return labels.toggleToLight;
  if (mode === "dark") return labels.toggleToDark;
  return labels.toggleToSystem;
}

function srLabelFor(mode: ThemeMode) {
  if (mode === "light") return labels.currentLight;
  if (mode === "dark") return labels.currentDark;
  return labels.currentSystem;
}

export function ThemeToggleFab({ inline = false }: { inline?: boolean }) {
  const { mode, cycle } = useTheme();
  const next = nextThemeMode(mode);
  const label = `${labels.control}. ${srLabelFor(mode)}. ${labelFor(next)}.`;

  return (
    <button
      type="button"
      onClick={cycle}
      aria-label={label}
      title={label}
      className={`inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-border-default bg-surface px-2 text-xs font-semibold text-text-primary transition-colors hover:bg-surface-muted motion-reduce:transition-none sm:px-3 sm:text-sm ${inline ? "" : "fixed bottom-[calc(1rem+env(safe-area-inset-bottom))] right-4 z-40 shadow-sm sm:bottom-6 sm:right-6"}`}
      data-testid="theme-toggle-fab"
    >
      <Sun className="size-4 dark:hidden" aria-hidden="true" />
      <Moon className="hidden size-4 dark:block" aria-hidden="true" />
      {labels.control}
    </button>
  );
}
