import { CalendarDays } from "lucide-react";
import type { ComponentPropsWithRef } from "react";

import { dateInputStrings, formatNumericCivilDate } from "@/lib/i18n/dates";
import { cn } from "@/lib/utils";

type DateInputProps = Omit<ComponentPropsWithRef<"input">, "type"> & {
  date: string;
  wrapperClassName?: string;
};

export function DateInput({ date, className, wrapperClassName, ...props }: DateInputProps) {
  const formatted = formatNumericCivilDate(date);

  return (
    <span className={cn("group/date relative block min-w-0", wrapperClassName)}>
      {/* Conserva el editor y selector nativos; la fecha en reposo no depende del idioma del navegador. */}
      <input
        {...props}
        type="date"
        lang="es-CO"
        className={cn("relative z-10 opacity-0 group-focus-within/date:opacity-100 forced-colors:opacity-100", className)}
      />
      <span
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute inset-0 flex items-center justify-between gap-1 rounded-lg border border-border-default bg-surface px-2.5 text-sm tabular-nums group-focus-within/date:invisible forced-colors:invisible",
          formatted ? "text-text-primary" : "text-text-muted",
        )}
      >
        <span>{formatted || dateInputStrings.placeholder}</span>
        <CalendarDays className="size-4 shrink-0" />
      </span>
    </span>
  );
}
