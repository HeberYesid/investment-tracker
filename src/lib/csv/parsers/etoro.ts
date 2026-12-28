import { isCivilDate } from "@/lib/calculations/position-ledger";
import { parseEtoroDate } from "../date-parsers";
import { readFile } from "../file-reader";
import { createTrade } from "../parser-helpers";
import type { CsvBrokerParser, CsvParseIssue, CsvParseRow, ParsedCsvTrade, RawCsvRow } from "../types";

type Source = { raw: RawCsvRow; sheet: string; number: number };
type Opening = { ticker: string; time: string; quantity: number; price: number };
type Closing = Opening & { id: string; root: string; event: string; closeId?: string; closeTime: string; closePrice: number; fees: number; source: Source };

const positionId = (row: RawCsvRow) => row["ID de posición"] || row["Position ID"] || "";
const closingId = (row: RawCsvRow) => row["ID de cierre"] || row["Close ID"];
const equivalent = (a: number, b: number) => Math.abs(a - b) <= Math.max(1, Math.abs(a), Math.abs(b)) * 1e-12;

function dateTime(value: string | undefined) {
  const match = value?.match(/^(\d{4}-\d{2}-\d{2}|\d{1,2}\/\d{1,2}\/\d{4})(?:[ T]([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d)(?:\.(\d{1,3}))?)?Z?)?$/);
  if (!match) return null;
  const day = match[1].includes("/") ? parseEtoroDate(match[1]) : match[1];
  if (!day || !isCivilDate(day)) return null;
  return match[2] ? `${day}T${match[2]}:${match[3]}:${match[4] ?? "00"}.${(match[5] ?? "").padEnd(3, "0")}` : day;
}

function matchesTime(a: string, b: string) {
  return a === b || ((a.length === 10 || b.length === 10) && a.slice(0, 10) === b.slice(0, 10));
}

function amount(value?: string) {
  if (!value || !/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(value)) return Number.NaN;
  const result = Number(value.replaceAll(",", ""));
  return Number.isFinite(result) ? result : Number.NaN;
}

function activitySymbol(row: RawCsvRow) {
  const [ticker, currency, extra] = (row.Detalles ?? row.Details ?? "").toUpperCase().split("/");
  return !extra && /^[A-Z0-9._^=-]{1,32}$/.test(ticker) && (!currency || currency === "USD") ? ticker : null;
}

function closingOf(source: Source): Closing | null {
  const { raw } = source;
  const id = positionId(raw);
  const root = raw["ID de posición original"] || raw["Original Position ID"] || id;
  const action = (raw["Acción"] ?? raw.Accion ?? raw.Action ?? "").toUpperCase();
  const direction = (raw["Long / Short"] ?? "").toUpperCase();
  const kind = raw.Tipo ?? raw.Type ?? "";
  const leverage = raw.Apalancamiento || raw.Leverage;
  if (/CFD|SHORT/i.test(kind) || (leverage && !/^(?:X)?1$/i.test(leverage))) return null;
  if (direction ? direction !== "LONG" || /^(SELL|VENTA)(?:\s|$)/.test(action) : !/^(BUY|COMPRA)(?:\s|$)/.test(action)) return null;

  const ticker = action.match(/\(([A-Z0-9._^=-]{1,32})\)$/)?.[1] ??
    action.match(/^(?:BUY|COMPRA) ([A-Z0-9._^=-]{1,32})$/)?.[1] ?? (direction ? "" : kind.toUpperCase());
  const time = dateTime(raw["Fecha de apertura"] ?? raw["Open Date"]);
  const closeTime = dateTime(raw["Fecha de cierre"] ?? raw["Close Date"]);
  const quantity = amount(raw.Unidades || raw.Units || raw["Units / Contracts"]);
  const price = amount(raw["Tasa de apertura (USD)"] || raw["Open Rate (USD)"]);
  const explicitClose = raw["Tasa de cierre (USD)"] || raw["Close Rate (USD)"];
  const closePrice = explicitClose ? amount(explicitClose) : amount(raw["Importe bruto de venta (USD)"] || raw["Gross Sale Proceeds (USD)"]) / quantity;
  const fees = amount(raw["Comisiones de diferencial (USD)"] || raw["Spread Fees (USD)"] || "0") +
    amount(raw["Comisiones nocturnas y dividendos (USD)"] || "0");
  if (!id || !/^[A-Z0-9._^=-]{1,32}$/.test(ticker) || !time || !closeTime ||
      closeTime.slice(0, 10) < time.slice(0, 10) || (closeTime.length > 10 && time.length > 10 && closeTime < time) ||
      ![quantity, price, closePrice].every((value) => Number.isFinite(value) && value > 0) || !Number.isFinite(fees)) return null;
  const closeId = closingId(raw);
  return { id, root, ticker, time, closeId, closeTime, quantity, price, closePrice, fees, source,
    event: JSON.stringify([id, closeId || closeTime]) };
}

function trade(event: Opening, kind: ParsedCsvTrade["trade_type"], identity?: string, commission = 0): ParsedCsvTrade {
  return { ...createTrade({ date: event.time.slice(0, 10), type: kind, ticker: event.ticker,
    quantity: event.quantity, price: event.price, currency: "USD", commission, fxRate: 1 }),
    ...(identity ? { etoro_event_id: identity } : {}) };
}

function issue(source: Source, code: CsvParseIssue["issue"]): CsvParseIssue {
  return { issue: code, raw: { Hoja: source.sheet, Fila: String(source.number), "ID de posición": positionId(source.raw) } };
}

export class EtoroParser implements CsvBrokerParser {
  readonly brokerCode = "ETORO" as const;
  readonly supportedFormats = ["xlsx", "xls"] as const;

  parse(fileName: string, buffer: ArrayBuffer): CsvParseRow[] {
    const { sheets } = readFile(fileName, buffer);
    const activity = sheets.find(({ name }) => /actividad|activity/i.test(name));
    const closed = sheets.find(({ name }) => /posiciones cerradas|closed positions/i.test(name));
    const result: CsvParseRow[] = [];
    const purchases = new Map<string, Opening>();
    const invalidOpenings = new Set<string>();
    const closingActivity: Array<Source & { id: string; closeId?: string; partial: boolean; time: string | null; ticker: string | null; quantity: number }> = [];
    const rootsById = new Map<string, string>();

    for (const raw of closed?.rows ?? []) {
      const id = positionId(raw);
      const root = raw["ID de posición original"] || raw["Original Position ID"];
      if (!id || !root || id === root) continue;
      const previous = rootsById.get(id);
      rootsById.set(id, previous === undefined || previous === root ? root : "");
    }

    for (const [index, raw] of (activity?.rows ?? []).entries()) {
      const type = raw.Tipo ?? raw.Type ?? "";
      const id = positionId(raw);
      const time = dateTime(raw.Fecha ?? raw.Date);
      const ticker = activitySymbol(raw);
      const quantity = amount(raw.Unidades || raw.Units || raw["Units / Contracts"]);
      const source = { raw, sheet: activity!.name, number: index + 2 };
      const partial = /^(cierre parcial|partial close)$/i.test(type);
      if (partial || /^(posici[oó]n cerrada|position closed)$/i.test(type)) {
        closingActivity.push({ ...source, id, closeId: closingId(raw), partial, time, ticker, quantity });
        continue;
      }
      const dividend = /^(dividendo|dividend)$/i.test(type);
      if (!dividend && !/^(posici[oó]n abierta|open position)$/i.test(type)) continue;
      const total = amount(raw.Importe || raw.Amount);
      const units = dividend ? 1 : quantity;
      const price = total / units;
      if (!ticker || !time || !Number.isFinite(price) || price <= 0 || units <= 0 || (!dividend && /CFD|SHORT/i.test(raw["Tipo de activo"] || raw["Asset type"] || ""))) {
        result.push(issue(source, "ETORO_ACTIVITY"));
        if (!dividend && id) invalidOpenings.add(id);
        continue;
      }
      const event = { time, ticker, quantity: units, price };
      if (dividend || !id) {
        result.push(trade(event, dividend ? "DIVIDEND" : "BUY"));
      } else {
        const previous = purchases.get(id);
        if (previous && (!matchesTime(previous.time, time) || previous.ticker !== ticker || !equivalent(previous.quantity, units) || !equivalent(previous.price, price))) {
          invalidOpenings.add(id);
          result.push(issue(source, "ETORO_ACTIVITY"));
        }
        purchases.set(id, previous ?? event);
      }
    }

    const byRoot = new Map<string, Closing[]>();
    const incompleteRoots = new Set<string>();
    for (const [index, raw] of (closed?.rows ?? []).entries()) {
      const source = { raw, sheet: closed!.name, number: index + 2 };
      const event = closingOf(source);
      if (!event || (rootsById.has(event.id) && rootsById.get(event.id) !== event.root) || rootsById.has(event.root)) {
        const id = positionId(raw);
        if (id) incompleteRoots.add(rootsById.get(id) || id);
        result.push(issue(source, "ETORO_CLOSE"));
        continue;
      }
      const group = byRoot.get(event.root) ?? [];
      group.push(event);
      byRoot.set(event.root, group);
    }

    const matchedActivity = new Set<Source>();
    const activityOpenings = [...purchases];
    for (const [root, group] of byRoot) {
      const unique = new Map<string, Closing>();
      const first = group[0];
      const known = purchases.get(root);
      const possibleRemainder = activityOpenings.some(([id, opening]) => id !== root &&
        opening.ticker === first.ticker && matchesTime(opening.time, first.time));
      let consistent = !invalidOpenings.has(root) && (known !== undefined || (group.every(({ id }) => id === root) &&
        !possibleRemainder && !closingActivity.some(({ id, ticker }) => id !== root && ticker === first.ticker)));
      // Si fecha y hora coinciden, solo un ID explícito permite distinguir los cierres.
      consistent &&= !group.some((event) => !event.closeId && group.some((other) =>
        other !== event && other.id === event.id && matchesTime(event.closeTime, other.closeTime)));
      for (const event of group) {
        const previous = unique.get(event.event);
        if (previous && (previous.closeTime !== event.closeTime || !equivalent(previous.quantity, event.quantity) ||
            !equivalent(previous.closePrice, event.closePrice) || !equivalent(previous.fees, event.fees))) consistent = false;
        unique.set(event.event, previous ?? event);
      }
      const events = [...unique.values()].sort((a, b) => a.closeTime.localeCompare(b.closeTime));
      const sold = events.reduce((sum, event) => sum + event.quantity, 0);
      const activityMatches = closingActivity.filter(({ id }) => group.some((event) => event.id === id));
      const confirmedTotal = activityMatches.some(({ partial }) => !partial) && activityMatches.every(({ partial }) => !partial);
      const opening = known ?? { ...first, quantity: sold };
      consistent &&= (known !== undefined || (confirmedTotal && events.length === 1 && !incompleteRoots.has(root))) &&
        (sold < opening.quantity || equivalent(sold, opening.quantity));
      consistent &&= group.every((event) => event.ticker === opening.ticker && matchesTime(event.time, opening.time) && equivalent(event.price, opening.price));
      const verifiedRemainders = new Set<string>();
      let soldBefore = 0;
      for (const [index, event] of events.entries()) {
        const aliasOpening = event.id === root ? undefined : purchases.get(event.id);
        if (aliasOpening && !verifiedRemainders.has(event.id)) {
          const previous = events[index - 1];
          consistent &&= !incompleteRoots.has(root) && !invalidOpenings.has(event.id) && soldBefore > 0 && previous !== undefined &&
            !matchesTime(event.closeTime, previous.closeTime) && aliasOpening.ticker === opening.ticker &&
            matchesTime(aliasOpening.time, opening.time) && equivalent(aliasOpening.price, opening.price) &&
            equivalent(aliasOpening.quantity, opening.quantity - soldBefore);
          verifiedRemainders.add(event.id);
        }
        soldBefore += event.quantity;
      }
      const finalClose = events[events.length - 1];
      const positionExhausted = equivalent(sold, opening.quantity);
      const ambiguousFinalClose = positionExhausted && events.some((event) => event !== finalClose && matchesTime(event.closeTime, finalClose.closeTime));
      for (const item of activityMatches) {
        const matches = events.filter((event) => item.id === event.id && item.time && matchesTime(item.time, event.closeTime) &&
          (!item.closeId || item.closeId === event.closeId) &&
          item.ticker === event.ticker && (!Number.isFinite(item.quantity) || equivalent(item.quantity, event.quantity)));
        if (matches.length !== 1) {
          consistent = false;
          continue;
        }
        const [match] = matches;
        const expectedPartial = !positionExhausted || match !== finalClose;
        if (item.partial !== expectedPartial ||
            (ambiguousFinalClose && matchesTime(match.closeTime, finalClose.closeTime))) consistent = false;
      }
      if (!consistent) {
        result.push(...group.map(({ source }) => issue(source, "ETORO_CLOSE")));
        continue;
      }
      for (const item of activityMatches) matchedActivity.add(item);
      purchases.delete(root);
      for (const id of verifiedRemainders) purchases.delete(id);
      result.push(trade(opening, "BUY", JSON.stringify(["open", root])));
      for (const event of events) result.push(trade({ ...event, time: event.closeTime, price: event.closePrice }, "SELL", event.event, event.fees));
    }

    for (const [id, opening] of purchases) {
      if (!invalidOpenings.has(id)) result.push(trade(opening, "BUY", JSON.stringify(["open", id])));
    }
    for (const item of closingActivity) if (!matchedActivity.has(item)) result.push(issue(item, "ETORO_CLOSE"));
    return result;
  }
}
