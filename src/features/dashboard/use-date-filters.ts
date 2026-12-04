"use client";

import { useOptimistic, useTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";

export function useDateFilters(from: string, to: string) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [pending, startTransition] = useTransition();
  const [dates, setDates] = useOptimistic({ from, to });

  function setFilters(newFrom: string, newTo: string) {
    const params = new URLSearchParams(searchParams.toString());
    if (newFrom) params.set("from", newFrom);
    else params.delete("from");
    if (newTo) params.set("to", newTo);
    else params.delete("to");
    const query = params.toString();
    startTransition(() => {
      setDates({ from: newFrom, to: newTo });
      router.replace(query ? `/?${query}` : "/", { scroll: false });
    });
  }

  const params = new URLSearchParams();
  if (from) params.set("from", from);
  if (to) params.set("to", to);
  return { ...dates, setFilters, pending, queryString: params.size ? `&${params}` : "" };
}
