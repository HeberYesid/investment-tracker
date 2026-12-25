import { readFileSync } from "node:fs";

import { PGlite } from "@electric-sql/pglite";
import { expect, it } from "vitest";

const individual = `
  select asset_id, yahoo_symbol, quote_date::text, price_usd::text
  from public.monthly_cop_prices
  where asset_id = $1 and yahoo_symbol = $2 and quote_date >= $3 and quote_date < $4
  order by quote_date desc limit 1`;
const grouped = "select * from public.read_monthly_cop_closes($1, $2, $3)";
type Pair = { asset_id: string; yahoo_symbol: string };
type Close = Pair & { quote_date: string; price_usd: string };
type Plan = { "Shared Hit Blocks": number; "Shared Read Blocks": number };

async function blocks(db: PGlite, sql: string, args: string[]) {
  const { rows } = await db.query<{ "QUERY PLAN": [{ Plan: Plan }] }>(
    `explain (analyze, buffers, format json) ${sql}`, args,
  );
  const root = rows[0]["QUERY PLAN"][0].Plan;
  return root["Shared Hit Blocks"] + root["Shared Read Blocks"];
}

it("R8 conserva parejas, permisos y bloques compartidos en ambos cortes COP", async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create role service_role bypassrls;
      create table public.assets(id uuid primary key);
      insert into public.assets select md5(i::text)::uuid from generate_series(1, 100) i;
    `);
    for (const file of ["0018_monthly_cop_prices.sql", "0024_monthly_cop_closes.sql"]) {
      await db.exec(readFileSync(`supabase/migrations/${file}`, "utf8"));
    }

    // El día 7 trae otro símbolo del conjunto y el día 8 queda fuera del corte.
    await db.exec(`
      insert into public.monthly_cop_prices
        (asset_id, yahoo_symbol, quote_date, price_cop, trm, trm_valid_from, trm_valid_to)
      select md5(i::text)::uuid, 'COP' || (case when d = 7 then 1 + i % 100 else i end) || '.CL',
        start_date + d, i * 4000 + d, 4000, start_date + d, start_date + d
      from generate_series(1,100) i
      cross join (values ('2026-04-23'::date), ('2026-05-24'::date)) starts(start_date)
      cross join (values (-1), (0), (6), (7), (8)) days(d)
      where d in (-1,7,8) or (i % 5 <> 0 and (d = 0 or i % 3 <> 0));
      analyze public.monthly_cop_prices;
    `);
    const { rows: pairs } = await db.query<Pair>(`
      select md5(i::text)::uuid as asset_id, 'COP'||i||'.CL' as yahoo_symbol
      from generate_series(1,100) i order by i`);
    const windows = [["2026-04-23", "2026-05-01"], ["2026-05-24", "2026-06-01"]];
    await db.exec("set role authenticated");
    for (const size of [10, 40, 100]) {
      const sample = pairs.slice(0, size);
      for (const dates of windows) {
        const args = [JSON.stringify(sample), ...dates];
        const first = await blocks(db, grouped, args);
        const { rows } = await db.query<{ result: { count: number; rows: Close[] } }>(grouped, args);
        const warm = await blocks(db, grouped, args);
        const expected: Close[] = [];
        let baseline = 0;
        for (const pair of sample) {
          const params = [pair.asset_id, pair.yahoo_symbol, ...dates];
          baseline += await blocks(db, individual, params);
          expected.push(...(await db.query<Close>(individual, params)).rows);
        }
        expect(expected).toHaveLength(size * 0.8);
        expect(rows).toEqual([{ result: { count: expected.length, rows: expect.arrayContaining(expected) } }]);
        expect(rows[0].result.rows).toHaveLength(expected.length);
        expect(Math.max(first, warm)).toBeLessThanOrEqual(baseline);
      }
    }

    const args = [JSON.stringify(pairs.slice(0, 1)), ...windows[0]];
    await db.exec("reset role; set role anon");
    await expect(db.query(grouped, args)).rejects.toMatchObject({ code: "42501" });
    await db.exec("reset role; set role service_role");
    expect((await db.query(grouped, args)).rows).toMatchObject([{ result: { count: 1 } }]);
    await db.exec(`
      reset role;
      create policy deny_test on public.monthly_cop_prices as restrictive
        for select to authenticated using (false);
      set role authenticated;
    `);
    expect((await db.query(grouped, args)).rows).toEqual([{ result: { count: 0, rows: [] } }]);
  } finally {
    await db.close();
  }
}, 60_000);
