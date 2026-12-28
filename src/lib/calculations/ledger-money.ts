import { MONEY_SCALE } from "@/lib/calculations/position-ledger";

export function formatLedgerMoney(value: bigint): string {
  const negative = value < 0n;
  const amount = negative ? -value : value;
  const fraction = (amount % MONEY_SCALE).toString().padStart(24, "0");
  let end = fraction.length;
  while (end && fraction[end - 1] === "0") end--;
  const tail = fraction.slice(0, end);
  return `${negative ? "-" : ""}${amount / MONEY_SCALE}${tail ? `.${tail}` : ""}`;
}
