import { getDashboardLabels } from "@/lib/i18n/dashboard";

const options = {
  style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2,
} as const;
const usd = new Intl.NumberFormat("es-CO", options);
const amount = new Intl.NumberFormat("es-CO", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const signedUsd = new Intl.NumberFormat("es-CO", { ...options, signDisplay: "exceptZero" });
const usdCode = new Intl.NumberFormat("es-CO", { ...options, currencyDisplay: "code" });
const signedUsdCode = new Intl.NumberFormat("es-CO", { ...options, currencyDisplay: "code", signDisplay: "exceptZero" });

export function formatCurrentUsd(value: string | null, signed = false) {
  // El contrato actual solo admite decimales canónicos.
  return value === null ? getDashboardLabels().metricUnavailable : (signed ? signedUsd : usd).format(value as `${number}`);
}

export function formatCurrentUsdAmount(value: string | null) {
  return value === null ? getDashboardLabels().metricUnavailable : amount.format(value as `${number}`);
}

export function formatUsdWithCode(value: string | null, signed = false) {
  return value === null ? getDashboardLabels().metricUnavailable : (signed ? signedUsdCode : usdCode).format(value as `${number}`);
}
