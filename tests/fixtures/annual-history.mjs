const DAY_MS = 86_400_000;
const SERIES_EPOCH = Date.parse("2000-01-01");
const civilDate = /^\d{4}-\d{2}-\d{2}$/;

export function syntheticAnnualHistory(params, instruments) {
  const from = params.get("from");
  const to = params.get("to");
  if (![from, to].every((value) => civilDate.test(value ?? "")) || from > to) throw new Error("Rango sintético inválido");
  const sessions = [];
  const closedDates = [];
  for (let time = Date.parse(from); time <= Date.parse(to); time += DAY_MS) {
    const day = new Date(time);
    const date = day.toISOString().slice(0, 10);
    if ([0, 6].includes(day.getUTCDay())) closedDates.push(date);
    else sessions.push({ date, closeAt: `${date}T21:00:00Z` });
  }
  const indexes = [["^SP500TR", 100], ["XNDX", 200]].map(([symbol, base]) => ({
    symbol, variant: "gross-total-return", currency: "USD",
    points: sessions.map(({ date }) => ({ date, value: String(base + (Date.parse(date) - SERIES_EPOCH) / DAY_MS) })),
  }));
  const assets = params.getAll("asset").flatMap((key) => {
    const value = instruments.get(key);
    if (!value) return [];
    const [symbol, exchange, currency] = key.split(":");
    return [{ symbol, exchange, currency, variant: "close-excluding-dividends", closedDates,
      points: sessions.map((session) => ({ ...session, value, quantityBasisVerified: true })) }];
  });
  return { calendar: { from, to, sessions, closedDates }, series: [...indexes, ...assets] };
}
