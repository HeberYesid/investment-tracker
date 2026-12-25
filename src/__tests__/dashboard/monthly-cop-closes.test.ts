import { createClient } from "@supabase/supabase-js";
import { expect, it, vi } from "vitest";

import { loadMonthlyCopClosingPrices } from "@/lib/dashboard/loader";

vi.mock("@/lib/supabase/server", () => ({}));

it.each([false, true])("R8 solicita una vez por corte para 40 parejas (fallo al cerrar: %s)", async (fail) => {
  const pairs = Array.from({ length: 40 }, (_, i) => ({
    asset_id: `30000000-0000-4000-8000-${String(i).padStart(12, "0")}`,
    yahoo_symbol: `COP${i}.CL`,
  }));
  const assets = new Map(pairs.map(({ asset_id, yahoo_symbol }) => [asset_id, yahoo_symbol]));
  const requests: unknown[] = [];
  const client = createClient("http://127.0.0.1:55421", "local-test", {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: async (input, init) => {
      const request = new Request(input, init);
      if (new URL(request.url).pathname !== "/rest/v1/rpc/read_monthly_cop_closes") {
        return Response.json({}, { status: 400 });
      }
      const body = await request.json();
      requests.push(body);
      if (fail && body.p_from === "2026-05-24") return Response.json({ message: "falló el cierre" }, { status: 403 });
      const rows = pairs.map((pair, i) => ({
        ...pair, quote_date: body.p_from, price_usd: fail && i === 0 ? "0" : "2.00000001",
      }));
      return Response.json([{ result: { rows, count: rows.length } }]);
    } },
  });
  const opening = await loadMonthlyCopClosingPrices(client, assets, {
    fromInclusive: "2026-04-23T00:00:00.000Z", toExclusive: "2026-05-01T00:00:00.000Z",
  });
  expect(opening).toEqual(new Map(pairs.slice(fail ? 1 : 0).map(({ asset_id }) => [asset_id, "2.00000001"])));
  const closing = loadMonthlyCopClosingPrices(client, assets, {
    fromInclusive: "2026-05-24T00:00:00.000Z", toExclusive: "2026-06-01T00:00:00.000Z",
  });
  if (fail) await expect(closing).rejects.toThrow("falló el cierre");
  else expect(await closing).toEqual(opening);
  expect(requests).toEqual([
    { p_pairs: pairs, p_from: "2026-04-23", p_until: "2026-05-01" },
    { p_pairs: pairs, p_from: "2026-05-24", p_until: "2026-06-01" },
  ]);
});
