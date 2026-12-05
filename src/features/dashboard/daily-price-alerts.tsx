import type { DailyPriceMoves } from "@/lib/validations/dashboard";

const percentage = new Intl.NumberFormat("es-CO", { maximumFractionDigits: 2 });
const price = new Intl.NumberFormat("es-CO", { maximumFractionDigits: 8 });
const date = new Intl.DateTimeFormat("es-CO", { timeZone: "America/Bogota", dateStyle: "short", timeStyle: "short" });

export function DailyPriceAlerts({ moves }: { moves: DailyPriceMoves }) {
  if (!moves.tracked) return null;
  return (
    <section className="app-panel space-y-3 p-4 lg:col-span-2" aria-labelledby="daily-price-alerts">
      <h3 id="daily-price-alerts" className="font-semibold">Alertas de precio · ±5 %</h3>
      {moves.alerts.length > 0 ? (
        <ul className="divide-y divide-border-subtle">
          {moves.alerts.map((alert) => (
            <li key={alert.assetId} className="py-2">
              <strong>{alert.ticker} {alert.percent > 0 ? "subió" : "bajó"} un {percentage.format(Math.abs(alert.percent))} %</strong>
              <p className="text-sm">Cierre anterior {price.format(Number(alert.previousClose))} {alert.currency} · Último precio {price.format(Number(alert.price))} {alert.currency}</p>
              <time className="text-sm text-text-secondary" dateTime={alert.observedAt}>{date.format(new Date(alert.observedAt))} (Bogotá)</time>
            </li>
          ))}
        </ul>
      ) : moves.evaluated > 0 && <p>Ningún activo evaluado alcanzó el 5 % frente al cierre anterior.</p>}
      {moves.evaluated < moves.tracked && <p className="text-sm text-text-secondary">Activos pendientes de una cotización reciente con cierre anterior: {moves.tracked - moves.evaluated}.</p>}
    </section>
  );
}
