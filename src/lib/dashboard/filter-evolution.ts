import type { EvolutionResponse } from "@/lib/validations/dashboard";

/** Only slice the original, unfiltered monthly series. A new partial close needs fresh valuation. */
export function filterEvolution(series: EvolutionResponse | null, query: string): EvolutionResponse | null {
  if (series?.granularity !== "monthly" || !series.cuts?.length) return null;
  const params = new URLSearchParams(query);
  const from = params.get("from") ?? series.from;
  const to = params.get("to") ?? series.to;
  if (from < series.from || to > series.to || from > to) return null;
  if (to !== series.to && to.slice(0, 7) === series.to.slice(0, 7)) return null;

  const inRange = ({ date }: { date: string }) => date >= from && date <= to;
  const cuts = series.cuts.filter(inRange);
  return {
    ...series, from, to, cuts, points: series.points.filter(inRange),
    isEstimated: cuts.some(({ quality }) => quality === "estimated"),
  };
}
