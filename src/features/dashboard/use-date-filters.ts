"use client";

import { useEffect, useState } from "react";

import { EvolutionQuery } from "@/lib/validations/dashboard";

export function useDateFilters(from: string, to: string, source: object) {
  const [selection, setSelection] = useState({ from, to, source });
  if (selection.source !== source) setSelection({ from, to, source });

  useEffect(() => {
    function restore() {
      const params = new URLSearchParams(window.location.search);
      setSelection({
        from: EvolutionQuery.shape.from.safeParse(params.getAll("from").at(-1)).data ?? "",
        to: EvolutionQuery.shape.to.safeParse(params.getAll("to").at(-1)).data ?? "",
        source,
      });
    }
    window.addEventListener("popstate", restore);
    return () => window.removeEventListener("popstate", restore);
  }, [source]);

  function setFilters(newFrom: string, newTo: string) {
    const url = new URL(window.location.href);
    if (newFrom) url.searchParams.set("from", newFrom);
    else url.searchParams.delete("from");
    if (newTo) url.searchParams.set("to", newTo);
    else url.searchParams.delete("to");
    window.history.replaceState(null, "", url);
    setSelection({ from: newFrom, to: newTo, source });
  }

  const params = new URLSearchParams();
  if (selection.from) params.set("from", selection.from);
  if (selection.to) params.set("to", selection.to);
  return {
    from: selection.from, to: selection.to, setFilters, queryString: params.toString(),
    changed: selection.from !== from || selection.to !== to,
  };
}
