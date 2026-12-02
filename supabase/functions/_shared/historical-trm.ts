const TRM_BASE_URL = "https://www.datos.gov.co";
const ROW_LIMIT = 64;
const CIVIL_DATE = /^\d{4}-\d{2}-\d{2}(?:T00:00:00(?:\.\d+)?)?$/;

export type PriceWindow = { from: string; through: string };
type TrmPeriod = { from: string; through: string; rate: string | null };

function civilDate(value: unknown): string | null {
  if (typeof value !== "string" || !CIVIL_DATE.test(value)) return null;
  const date = value.slice(0, 10);
  const parsed = new Date(`${date}T00:00:00Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().startsWith(date) ? date : null;
}

function positiveRate(value: unknown): string | null {
  if (typeof value !== "string" || !/^\d+(?:\.\d+)?$/.test(value) || !/[1-9]/.test(value)) return null;
  return value.replace(/^0+(?=\d)/, "").replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, "");
}

export async function fetchHistoricalTrm(windows: readonly PriceWindow[]): Promise<TrmPeriod[]> {
  const url = new URL("/resource/32sa-8pi3.json", Deno.env.get("MARKET_DATA_TRM_BASE_URL") ?? TRM_BASE_URL);
  url.searchParams.set("$select", "valor,vigenciadesde,vigenciahasta");
  url.searchParams.set("$where", windows.map(({ from, through }) =>
    `(vigenciahasta >= '${from}T00:00:00.000' AND vigenciadesde <= '${through}T00:00:00.000')`
  ).join(" OR "));
  url.searchParams.set("$limit", String(ROW_LIMIT));
  const response = await fetch(url, { signal: AbortSignal.timeout(10_000), headers: { Accept: "application/json" } });
  if (!response.ok) throw new Error(`TRM histórica: HTTP ${response.status}`);
  const rows: unknown = await response.json();
  if (!Array.isArray(rows) || rows.length >= ROW_LIMIT) throw new Error("TRM histórica: respuesta incompleta o inválida");
  return rows.flatMap((row) => {
    const from = civilDate(row?.vigenciadesde);
    const through = civilDate(row?.vigenciahasta);
    if (!from || !through || from > through) return [];
    return [{ from, through, rate: positiveRate(row?.valor) }];
  });
}

export function findHistoricalTrm(periods: readonly TrmPeriod[], date: string) {
  const eligible = periods.filter(({ from, through }) => from <= date && date <= through);
  const [first] = eligible;
  if (!first?.rate || eligible.some(({ from, through, rate }) =>
    rate !== first.rate || from !== first.from || through !== first.through
  )) return null;
  return { ...first, rate: first.rate };
}
