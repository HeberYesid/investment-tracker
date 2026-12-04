import { ChartNoAxesCombined } from "lucide-react";
import Link from "next/link";

import { navigationStrings } from "@/lib/i18n/dictionary";

export function AppBrand() {
  return (
    <Link href="/" className="inline-flex min-h-11 w-fit max-w-full items-center gap-2 rounded-lg text-sm font-bold tracking-tight text-text-primary sm:gap-2.5 sm:text-base">
      <span className="grid size-8 shrink-0 place-items-center rounded-[.625rem] bg-action-primary text-action-primary-fg">
        <ChartNoAxesCombined className="size-4" aria-hidden="true" />
      </span>
      <span className="wrap-anywhere leading-tight">{navigationStrings.brand}</span>
    </Link>
  );
}
