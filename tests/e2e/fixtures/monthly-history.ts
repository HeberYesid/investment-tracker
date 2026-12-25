import { handlePriceHistoryRequest } from "../../../supabase/functions/sync-asset-prices-history/handler.ts";

const [origin, opening, closing] = Deno.args;
const upstream = globalThis.fetch;
if (Deno.env.get("SUPABASE_URL") !== origin || !/^http:\/\/127\.0\.0\.1:\d+$/.test(origin)) {
  throw new Error("La sincronización de prueba requiere Supabase en loopback.");
}

globalThis.fetch = (async (input, init) => {
  const request = new Request(input, init);
  const url = new URL(request.url);
  if (url.origin === origin) return upstream(request, { redirect: "error" });
  if (url.hostname === "yahoo.test" && url.pathname.startsWith("/v8/finance/chart/")) {
    const symbol = decodeURIComponent(url.pathname.split("/").at(-1)!);
    if (symbol !== "ECOPETROL.CL") return Response.json({}, { status: 404 });
    return Response.json({ chart: { result: [{
      meta: { symbol, currency: "COP" },
      timestamp: [opening, closing].map((day) => Date.parse(`${day}T14:30:00Z`) / 1000),
      indicators: { quote: [{ close: [4100, 6100] }], adjclose: [{ adjclose: [4000, 6000] }] },
    }] } });
  }
  if (url.hostname === "trm.test" && url.pathname === "/resource/32sa-8pi3.json") {
    return Response.json([opening, closing].map((date, index) => ({
      valor: index === 0 ? "4000" : "3000", vigenciadesde: date, vigenciahasta: date,
    })));
  }
  throw new Error("Destino inesperado en la sincronización aislada.");
}) satisfies typeof fetch;

const { runId, signal } = await new Response(Deno.stdin.readable).json();
const request = (body: unknown) => new Request("http://localhost/functions/v1/sync-asset-prices-history", {
  method: "POST",
  body: JSON.stringify(body),
});
for (const denied of [request({ runId }), request({ ...signal, runId })]) {
  if ((await handlePriceHistoryRequest(denied)).status !== 401) throw new Error("Se aceptó un despacho no autorizado.");
}
const responses = await Promise.all([handlePriceHistoryRequest(request(signal)), handlePriceHistoryRequest(request(signal))]);
if (responses.some((response) => response.status !== 204 || response.body !== null)) {
  throw new Error("El aviso histórico debe responder sin datos.");
}
console.log(JSON.stringify({ runId }));
