import { readFileSync } from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { describe, expect, it } from "vitest";

const migrationsDir = path.join(process.cwd(), "supabase", "migrations");

const foundationPath = path.join(migrationsDir, "0001_foundation.sql");
const fixFxPath = path.join(migrationsDir, "0002_fix_fx_rate_cop.sql");
const authPath = path.join(migrationsDir, "0003_auth_and_permissions.sql");
const marketDataPath = path.join(migrationsDir, "0004_market_data_sync.sql");
const syncSettingsPath = path.join(migrationsDir, "0005_sync_settings.sql");
const tradesLiveIndexPath = path.join(
  migrationsDir,
  "0006_trades_live_index.sql",
);
const performanceIndexesPath = path.join(
  migrationsDir,
  "0007_performance_indexes.sql",
);
const compositeIndexesPath = path.join(
  migrationsDir,
  "0008_composite_indexes.sql",
);
const roleAwareRlsPath = path.join(
  migrationsDir,
  "0009_role_aware_trades_imports_rls.sql",
);
const assetPriceHistoryPath = path.join(
  migrationsDir,
  "0010_asset_price_history.sql",
);
const syncExtensionsPath = path.join(
  migrationsDir,
  "0011_sync_extensions_and_freshness.sql",
);

const publicTables = [
  "profiles",
  "portfolios",
  "portfolio_members",
  "brokers",
  "assets",
  "trades",
  "csv_imports",
  "csv_import_rows",
  "market_prices",
  "fx_rates",
  "portfolio_snapshots",
  "alerts",
  "alert_events",
  "audit_events",
];

async function applyMigrations(db: PGlite, beforeProvenance?: () => Promise<unknown>) {
  await db.exec(`
    create schema if not exists auth;
    create schema if not exists extensions;
    create schema if not exists cron;
    create schema if not exists net;
    create role anon;
    create role authenticated;
    create role service_role bypassrls;
    create table auth.users (
      id uuid primary key,
      email text
    );
    create function auth.uid()
    returns uuid
    language sql
    stable
    as $$
      select null::uuid;
    $$;
    -- Stubs for pg_cron / pg_net so 0004 can apply cleanly. In real
    -- Supabase these come from the enabled extensions and behave
    -- differently; the migration's DO block detects their absence.
    create table if not exists cron.job (
      jobid bigserial primary key,
      jobname text
    );
    create table net.http_request_queue (id bigserial, headers jsonb, body jsonb);
    grant usage on schema net to public;
    grant select on net.http_request_queue to public;
    create or replace function cron.schedule(
      p_name text, p_schedule text, p_command text
    ) returns bigint
    language sql
    as $$
      insert into cron.job (jobname) values (p_name) returning jobid;
    $$;
    create or replace function cron.unschedule(
      p_name text
    ) returns boolean
    language sql
    as $$
      delete from cron.job where jobname = p_name;
      select true;
    $$;
    create or replace function net.http_post(
      url text, headers jsonb, body jsonb
    ) returns bigint
    language sql
    as $$
      insert into net.http_request_queue(headers, body) values ($2, $3) returning id;
    $$;
  `);

  const foundationSql = readFileSync(foundationPath, "utf8");
  const pgliteCompatibleFoundation = foundationSql.replace(
    "create extension if not exists pgcrypto with schema extensions;",
    "",
  );
  await db.exec(pgliteCompatibleFoundation);
  await db.exec("grant all on public.market_prices, public.fx_rates to service_role; grant select on public.assets to service_role;");

  if (await fileExists(fixFxPath)) {
    await db.exec(readFileSync(fixFxPath, "utf8"));
  }

  if (await fileExists(authPath)) {
    await db.exec(readFileSync(authPath, "utf8"));
  }

  if (await fileExists(marketDataPath)) {
    await db.exec(readFileSync(marketDataPath, "utf8"));
  }

  if (await fileExists(syncSettingsPath)) {
    await db.exec(readFileSync(syncSettingsPath, "utf8"));
  }

  if (await fileExists(tradesLiveIndexPath)) {
    await db.exec(readFileSync(tradesLiveIndexPath, "utf8"));
  }

  if (await fileExists(performanceIndexesPath)) {
    await db.exec(readFileSync(performanceIndexesPath, "utf8"));
  }

  if (await fileExists(compositeIndexesPath)) {
    // 0008's last index uses `now()` in its predicate, which PGlite
    // refuses with "functions in index predicate must be marked
    // IMMUTABLE" (real Postgres accepts it because `now()` is stable in
    // the right context, but PGlite is stricter). Strip just that
    // statement for the test run; the rest of the file applies as-is.
    const compositeSql = readFileSync(compositeIndexesPath, "utf8");
    const withoutNowPredicate = compositeSql.replace(
      /create index if not exists market_prices_delayed_until_idx[\s\S]*?;/i,
      "",
    );
    await db.exec(withoutNowPredicate);
  }

  if (await fileExists(roleAwareRlsPath)) {
    await db.exec(readFileSync(roleAwareRlsPath, "utf8"));
  }

  if (await fileExists(assetPriceHistoryPath)) {
    await db.exec(readFileSync(assetPriceHistoryPath, "utf8"));
  }

  if (await fileExists(syncExtensionsPath)) {
    await db.exec(readFileSync(syncExtensionsPath, "utf8"));
  }

  await db.exec(readFileSync(path.join(migrationsDir, "0016_market_sync_failed_assets.sql"), "utf8"));
  await db.exec(readFileSync(path.join(migrationsDir, "0017_verified_price_history.sql"), "utf8"));
  await db.exec(readFileSync(path.join(migrationsDir, "0018_monthly_cop_prices.sql"), "utf8"));
  await db.exec(readFileSync(path.join(migrationsDir, "0019_authorize_price_history_dispatch.sql"), "utf8"));
  for (const migration of ["0020_atomic_csv_imports.sql", "0021_complete_dashboard_reads.sql", "0022_price_history_provenance.sql", "0023_daily_price_alerts.sql", "0024_monthly_cop_closes.sql", "0025_claim_price_history_run.sql"]) {
    if (migration.startsWith("0022")) await beforeProvenance?.();
    await db.exec(readFileSync(path.join(migrationsDir, migration), "utf8"));
  }
}

const itWithDb = it
  .extend("template", { scope: "file" }, async ({}, { onCleanup }) => {
    const db = new PGlite();
    onCleanup(() => db.close());
    await applyMigrations(db);
    // Capture the writable schema once, before restricting the shared session.
    const data = await db.dumpDataDir("none");
    await db.exec("set default_transaction_read_only = on;");
    return { data, readOnly: { query: db.query.bind(db) } };
  })
  .extend("readOnlyDb", { scope: "file" }, async ({ template }) => template.readOnly)
  .extend("isolatedDb", async ({ template }, { onCleanup }) => {
    const db = new PGlite({ loadDataDir: template.data });
    onCleanup(() => db.close());
    await db.waitReady;
    return db;
  });

async function fileExists(filePath: string) {
  try {
    const { statSync } = await import("node:fs");
    statSync(filePath);
    return true;
  } catch {
    return false;
  }
}

itWithDb("la base compartida rechaza escrituras", { timeout: 30_000 }, async ({ readOnlyDb: db }) => {
  await expect(
    db.query("delete from public.market_sync_runs where false;"),
  ).rejects.toMatchObject({ code: "25006" });
});

// Both runs must start clean even when the previous session ended as anon.
itWithDb.for([1, 2])("isolates rows, sequences, grants and session state (%i)", async (_, { isolatedDb: db }) => {
  const { rows } = await db.query(`
    select current_user = session_user as original_role,
           current_setting('test.marker', true) as marker,
           has_table_privilege('anon', 'net.http_request_queue', 'select') as granted,
           exists (select from net.http_request_queue) as populated
  `);
  expect(rows).toEqual([{ original_role: true, marker: null, granted: true, populated: false }]);
  const inserted = await db.query("insert into net.http_request_queue default values returning id::int");
  expect(inserted.rows).toEqual([{ id: 1 }]);
  await db.exec(`
    revoke select on net.http_request_queue from public;
    set test.marker = 'changed';
    set role anon;
  `);
});

itWithDb("devuelve el precio y cierre en COP de la misma observaci髇 disponible", async ({ isolatedDb: db }) => {
  const asset = "00000000-0000-4000-8000-000000000023";
  await db.query("insert into public.assets (id, ticker, asset_type, currency) values ($1, 'MOVE', 'STOCK', 'COP')", [asset]);
  await db.query(`insert into public.market_prices
    (asset_id, price, price_usd, previous_close, currency, source, observed_at, delayed_until) values
    ($1, 10500, 2.7, 10000, 'COP', 'YAHOO', now() - interval '1 hour', null),
    ($1, 15000, 4.0, 9000, 'COP', 'YAHOO', now(), now() + interval '1 hour')`, [asset]);
  const { rows } = await db.query("select public.read_dashboard_latest_prices(array[$1]::uuid[]) as result", [asset]);
  expect(rows).toMatchObject([{ result: { count: 1, rows: [{ currency: "COP", price: "10500.00000000", previous_close: "10000.00000000" }] } }]);
});

itWithDb("solo permite al servicio guardar cierres COP verificables y deduplica reintentos", async ({ isolatedDb: db }) => {
  const asset = "00000000-0000-4000-8000-000000000021";
  await db.query("insert into public.assets (id, ticker, asset_type, currency) values ($1, 'COPTEST', 'STOCK', 'COP')", [asset]);
  const insert = `insert into public.monthly_cop_prices
    (asset_id, yahoo_symbol, quote_date, price_cop, trm, trm_valid_from, trm_valid_to)
    values ($1, 'COPTEST.CL', $2, $3, $4, '2026-10-30', '2026-11-01')`;
  await db.exec("set role service_role");
  await db.query(`${insert} on conflict (asset_id, yahoo_symbol, quote_date) do nothing`, [asset, "2026-10-30", "4000.0000199999999", "4000"]);
  await db.query(`${insert} on conflict (asset_id, yahoo_symbol, quote_date) do nothing`, [asset, "2026-10-30", "6000", "3000"]);
  await db.query(insert, [asset, "2026-11-01", "0.5", "4000"]);
  for (const [date, price, trm] of [
    ["2026-10-29", "4000", "3000"], ["2026-11-02", "4000", "3000"],
    ["2026-10-31", "0", "3000"], ["2026-10-31", "4000", "-1"],
    ["2026-10-31", "NaN", "3000"], ["2026-10-31", "4000", "Infinity"],
  ]) {
    await expect(db.query(insert, [asset, date, price, trm])).rejects.toMatchObject({ code: "23514" });
  }
  await db.exec("reset role; set role authenticated");
  const { rows } = await db.query("select price_usd::text from public.monthly_cop_prices order by quote_date");
  expect(rows).toEqual([{ price_usd: "1.00000000" }, { price_usd: "0.00012500" }]);
  await expect(db.query(insert, [asset, "2026-10-31", "4000", "3000"])).rejects.toMatchObject({ code: "42501" });
  await expect(db.exec("update public.monthly_cop_prices set price_cop = 1")).rejects.toMatchObject({ code: "42501" });
  await expect(db.exec("delete from public.monthly_cop_prices")).rejects.toMatchObject({ code: "42501" });
  await db.exec("reset role; set role anon");
  await expect(db.exec("select * from public.monthly_cop_prices")).rejects.toMatchObject({ code: "42501" });
  await db.exec("reset role");
  expect((await db.query("select relrowsecurity from pg_class where oid = 'public.monthly_cop_prices'::regclass")).rows)
    .toEqual([{ relrowsecurity: true }]);
});

describe("foundation migration", () => {
  const foundationSql = readFileSync(foundationPath, "utf8").toLowerCase();

  itWithDb("bd_admite_fee_cero_sin_reescribir_legado", { timeout: 30_000 }, async ({ isolatedDb: db }) => {
    await db.exec(`
      with fixture_portfolio as (
        insert into public.portfolios (name) values ('Prueba de cantidad') returning id
      ), fixture_asset as (
        insert into public.assets (ticker, asset_type) values ('QTYTEST', 'STOCK') returning id
      )
      insert into public.trades (
        portfolio_id, broker_id, asset_id, trade_date, trade_type, quantity,
        price_original, currency_original, price_usd, total_invested_usd, source
      )
      select p.id, b.id, a.id, v.trade_date, v.trade_type, v.quantity, 0, 'USD', 0, 0, 'MANUAL'
      from fixture_portfolio p cross join fixture_asset a cross join public.brokers b
      cross join (values (date '2026-01-01', 'FEE', 1), (date '2026-01-02', 'FEE', 0),
                         (date '2026-01-03', 'BUY', 0.00000001)) as v(trade_date, trade_type, quantity)
      where b.code = 'ETORO';
    `);
    const liveTrades = await db.query<{ id: string; trade_type: string; quantity: string }>(`
      select id, trade_type, quantity::text from public.trades
      where deleted_at is null order by trade_date
    `);
    expect(liveTrades.rows).toEqual([
      { id: expect.any(String), trade_type: "FEE", quantity: "1.00000000" },
      { id: expect.any(String), trade_type: "FEE", quantity: "0.00000000" },
      { id: expect.any(String), trade_type: "BUY", quantity: "0.00000001" },
    ]);
    const legacy = liveTrades.rows[0];
    const deleted = await db.query(`
      update public.trades set deleted_at = now() where id = $1 and deleted_at is null
      returning id, trade_type, quantity::text, deleted_at is not null as deleted
    `, [legacy.id]);
    expect(deleted.rows).toEqual([{ ...legacy, deleted: true }]);
  });

  it("enables row level security on every public table", () => {
    for (const tableName of publicTables) {
      expect(foundationSql).toContain(
        `alter table public.${tableName} enable row level security;`,
      );
    }
  });

  it("seeds the supported brokers", () => {
    expect(foundationSql).toContain("etoro");
    expect(foundationSql).toContain("xtb");
    expect(foundationSql).toContain("trii");
    expect(foundationSql).toContain("etrading_bancolombia");
  });

  it("declares the Supabase UUID extension", () => {
    expect(foundationSql).toContain(
      "create extension if not exists pgcrypto with schema extensions;",
    );
  });

  itWithDb("applies the schema DDL and creates the expected public schema", { timeout: 30_000 }, async ({ readOnlyDb: db }) => {
    const tables = await db.query<{ table_name: string }>(`
      select table_name
      from information_schema.tables
      where table_schema = 'public'
      order by table_name;
    `);
    const tableNames = tables.rows.map((row) => row.table_name);

    for (const tableName of publicTables) {
      expect(tableNames).toContain(tableName);
    }

    const rlsTables = await db.query<{ relname: string }>(`
      select relname
      from pg_class
      join pg_namespace on pg_namespace.oid = pg_class.relnamespace
      where pg_namespace.nspname = 'public'
        and relkind = 'r'
        and relrowsecurity = true
      order by relname;
    `);
    const rlsTableNames = rlsTables.rows.map((row) => row.relname);

    for (const tableName of publicTables) {
      expect(rlsTableNames).toContain(tableName);
    }

    const brokers = await db.query<{ code: string }>(`
      select code from public.brokers order by code;
    `);

    expect(brokers.rows.map((row) => row.code)).toEqual([
      "ETORO",
      "ETRADING_BANCOLOMBIA",
      "TRII",
      "XTB",
    ]);
  });
});

describe("sincronizaci贸n de cierres verificados", () => {
  it("actualiza desde 0017 sin servir ni perder un cierre COP convertido con FX de otro d铆a", { timeout: 30_000 }, async ({ onTestFinished }) => {
    const db = new PGlite();
    onTestFinished(() => db.close());
    const asset = "a1000000-0000-0000-0000-000000000003";
    const timestamp = "2025-01-20T15:00:00Z";
    const write = `select public.insert_verified_price_history('${asset}', 'COPLEGACY.CL',
      '[{"observedAt":"${timestamp}","price":40000,"currency":"COP"}]') as result`;
    const latest = `select price_usd::int as usd from public.get_latest_market_prices(array['${asset}']::uuid[])`;
    await applyMigrations(db, async () => {
      await db.exec(`insert into public.assets (id, ticker, yahoo_symbol, currency, asset_type)
        values ('${asset}', 'COPLEGACY', 'COPLEGACY.CL', 'COP', 'STOCK');
        insert into public.fx_rates (from_currency, to_currency, rate, source, observed_at)
        values ('COP','USD',0.0003,'TEST','2025-01-19T08:00:00Z');`);
      await db.query(write);
      expect((await db.query(latest)).rows).toEqual([{ usd: 12 }]);
    });

    expect((await db.query(latest)).rows).toEqual([]);
    await db.exec(`insert into public.fx_rates (from_currency, to_currency, rate, source, observed_at)
      values ('COP','USD',0.00025,'TEST','2025-01-20T08:00:00Z');`);
    await db.query(`select public.save_verified_price_history('${asset}', 'PRICE_HISTORY', 'COP', 'COPLEGACY.CL',
      '[{"observedAt":"${timestamp}","price":40000}]')`);
    const history = `select public.read_dashboard_price_history(array['${asset}']::uuid[], '2025-01-20', '2025-01-21')->'rows' as rows`;
    expect((await db.query(history)).rows).toMatchObject([{ rows: [{ price_usd: "10.00000000" }] }]);
    expect((await db.query(write)).rows).toEqual([{ result: { inserted: 1, rejected: 0 } }]);
    expect((await db.query(write)).rows).toEqual([{ result: { inserted: 0, rejected: 0 } }]);
    expect((await db.query(history)).rows).toMatchObject([{ rows: [{ price_usd: "10.00000000" }] }]);
    expect((await db.query(latest)).rows).toEqual([{ usd: 10 }]);
    expect((await db.query(`select price_usd::int as usd, history_fx_rate_id is not null as has_fx
      from public.market_prices where asset_id = '${asset}' and source = 'PRICE_HISTORY_VERIFIED' order by has_fx`)).rows)
      .toEqual([{ usd: 12, has_fx: false }, { usd: 10, has_fx: true }]);
  });

  itWithDb("una vela provisional no ocupa el d铆a reservado para el cierre definitivo", { timeout: 30_000 }, async ({ isolatedDb: db }) => {
    const { rows: [asset] } = await db.query<{ id: string }>(`
      insert into public.assets (ticker, yahoo_symbol, currency, asset_type)
      values ('FINALTEST', 'FINALTEST', 'USD', 'STOCK') returning id
    `);
    const write = (observation: string, price: number) => db.query(`select public.insert_verified_price_history($1,
      'FINALTEST', jsonb_build_array(jsonb_build_object('observedAt', ${observation}, 'price', $2::int, 'currency', 'USD'))) as result`,
      [asset.id, price]);
    expect((await write("date_trunc('day', now(), 'UTC')", 8)).rows).toEqual([{ result: { inserted: 0, rejected: 1 } }]);
    expect((await write("date_trunc('day', now(), 'UTC') - interval '2 days'", 12)).rows).toEqual([{ result: { inserted: 1, rejected: 0 } }]);
    expect((await db.query("select price_usd::int from public.market_prices where asset_id = $1", [asset.id])).rows).toEqual([{ price_usd: 12 }]);
  });
  itWithDb("guarda USD confirmado y protege las lecturas de cotizaciones legadas", { timeout: 30_000 }, async ({ isolatedDb: db }) => {
    await db.exec(`
      insert into public.assets (id, ticker, yahoo_symbol, currency, asset_type) values
        ('a1000000-0000-0000-0000-000000000001', 'COPTEST', 'COPTEST.CL', 'COP', 'STOCK'),
        ('a1000000-0000-0000-0000-000000000002', 'USDTEST', 'USDTEST', 'USD', 'STOCK');
      insert into public.market_prices (asset_id, price, currency, price_usd, source, observed_at) values
        ('a1000000-0000-0000-0000-000000000001', 40000, 'COP', 10, 'YAHOO', '2025-01-19 20:00Z'),
        ('a1000000-0000-0000-0000-000000000001', 40000, 'USD', 40000, 'PRICE_HISTORY', '2025-01-20 20:00Z'),
        ('a1000000-0000-0000-0000-000000000002', 99, 'USD', 99, 'PRICE_HISTORY', '2025-01-20 20:00Z'),
        ('a1000000-0000-0000-0000-000000000002', 11, 'USD', 11, 'PRICE_HISTORY', '2025-01-19 20:00Z');
    `);
    const write = await db.query(`select public.insert_verified_price_history(
      'a1000000-0000-0000-0000-000000000002', 'USDTEST',
      '[{"observedAt":"2025-01-20T15:00:00Z","price":12,"currency":"USD"}]'::jsonb) as result`);
    expect(write.rows).toEqual([{ result: { inserted: 1, rejected: 0 } }]);
    for (const role of ["anon", "authenticated", "service_role"]) {
      await db.exec(`set role ${role};`);
      if (role !== "service_role") {
        expect((await db.query(`select has_function_privilege(current_user,
          'public.insert_verified_price_history(uuid,text,jsonb)', 'EXECUTE') as allowed`)).rows).toEqual([{ allowed: false }]);
      }
      expect((await db.query(`select price_usd::int from public.eligible_market_prices
        where asset_id::text like 'a100%' order by price_usd`)).rows).toEqual([
        { price_usd: 10 }, { price_usd: 12 },
      ]);
      expect((await db.query(`select price_usd::int from public.get_latest_market_prices(array[
        'a1000000-0000-0000-0000-000000000001'::uuid, 'a1000000-0000-0000-0000-000000000002'::uuid])
        order by price_usd`)).rows).toEqual([{ price_usd: 10 }, { price_usd: 12 }]);
      await db.exec("reset role");
    }
  });
  itWithDb("convierte COP con una tasa elegible y preserva las filas legadas", { timeout: 30_000 }, async ({ isolatedDb: db }) => {
    const { rows: [asset] } = await db.query<{ id: string }>(`
      insert into public.assets (ticker, yahoo_symbol, currency, asset_type)
      values ('TESTCOP', 'TESTCOP.CL', 'COP', 'STOCK') returning id
    `);
    await db.query(`insert into public.market_prices (asset_id, price, currency, price_usd, source, observed_at)
      values ($1, 40000, 'USD', 40000, 'PRICE_HISTORY', '2025-01-20 15:00Z')`, [asset.id]);
    await db.exec(`insert into public.fx_rates (from_currency, to_currency, rate, source, observed_at) values
      ('COP', 'USD', 0.00025, 'TEST', '2025-01-13 18:00Z'),
      ('USD', 'COP', 4000, 'TEST', '2025-01-20 08:00Z'),
      ('COP', 'USD', 0.0003, 'TEST', '2025-01-20 16:00Z')`);
    const points = JSON.stringify([
      { observedAt: "2024-12-31T15:00:00Z", price: 40_000, currency: "COP" },
      { observedAt: "2025-01-12T15:00:00Z", price: 40_000, currency: "COP" },
      { observedAt: "2025-01-20T15:00:00Z", price: 40_000, currency: "COP" },
      { observedAt: "2025-01-29T15:00:00Z", price: 40_000, currency: "COP" },
      { observedAt: "2025-01-21T15:00:00Z", price: 10, currency: "USD" },
    ]);
    const write = () => db.query<{ result: { inserted: number; rejected: number } }>(
      `select public.insert_verified_price_history($1, 'TESTCOP.CL', $2::jsonb) as result`, [asset.id, points],
    );
    expect((await write()).rows).toEqual([{ result: { inserted: 1, rejected: 4 } }]);
    expect((await write()).rows).toEqual([{ result: { inserted: 0, rejected: 4 } }]);
    expect((await db.query(`select source, currency, price::int, price_usd::int
      from public.market_prices where asset_id = $1 order by source`, [asset.id])).rows).toEqual([
      { source: "PRICE_HISTORY", currency: "USD", price: 40_000, price_usd: 40_000 },
      { source: "PRICE_HISTORY_VERIFIED", currency: "COP", price: 40_000, price_usd: 10 },
    ]);
  });
});

describe("0003 auth and permissions migration", () => {
  const authSql = readFileSync(authPath, "utf8");

  it("declares the handle_new_user trigger function", () => {
    expect(authSql).toMatch(
      /create or replace function public\.handle_new_user\(\)/i,
    );
    expect(authSql).toContain("security definer");
  });

  it("declares the membership helper functions", () => {
    expect(authSql).toMatch(
      /create or replace function public\.current_user_is_member/i,
    );
    expect(authSql).toMatch(
      /create or replace function public\.current_user_has_role/i,
    );
  });

  it("wires the trigger on auth.users", () => {
    expect(authSql).toContain("on_auth_user_created");
    expect(authSql).toMatch(/after insert on auth\.users/i);
  });

  it("drops legacy owner-style policies from 0001", () => {
    expect(authSql).toContain(
      `drop policy if exists "owners can manage trades" on public.trades;`,
    );
    expect(authSql).toContain(
      `drop policy if exists "owners can manage csv imports" on public.csv_imports;`,
    );
  });

  it("recreates policies that reference the new helper functions", () => {
    expect(authSql).toContain("current_user_is_member");
    expect(authSql).toContain("current_user_has_role");
    expect(authSql).toContain("members can read trades");
    expect(authSql).toContain("owners can insert trades");
  });

  itWithDb("applies cleanly to a PGlite database with stubbed auth", async ({ readOnlyDb: db }) => {
    const functions = await db.query<{ proname: string }>(`
      select proname
      from pg_proc
      join pg_namespace on pg_namespace.oid = pg_proc.pronamespace
      where pg_namespace.nspname = 'public'
        and proname in ('handle_new_user', 'current_user_is_member', 'current_user_has_role')
      order by proname;
    `);
    expect(functions.rows.map((row) => row.proname)).toEqual([
      "current_user_has_role",
      "current_user_is_member",
      "handle_new_user",
    ]);

    const triggers = await db.query<{ tgname: string }>(`
      select tgname
      from pg_trigger
      where tgname = 'on_auth_user_created';
    `);
    expect(triggers.rows).toHaveLength(1);
  });
});

describe("0004 market data sync migration", () => {
  const marketDataSql = readFileSync(marketDataPath, "utf8");

  it("seeds the S&P 500 benchmark asset with both ticker and yahoo_symbol", () => {
    expect(marketDataSql).toContain("'^GSPC'");
    expect(marketDataSql).toMatch(/on conflict \(ticker, exchange\)/i);
  });

  it("creates the market_sync_runs table with the expected columns", () => {
    expect(marketDataSql).toContain("create table if not exists public.market_sync_runs");
    expect(marketDataSql).toContain("kind text not null check (kind in ('PRICES', 'FX'))");
    expect(marketDataSql).toContain("status text not null default 'PENDING'");
    expect(marketDataSql).toContain("assets_processed integer");
  });

  it("enables RLS on market_sync_runs with no policies", () => {
    expect(marketDataSql).toContain(
      "alter table public.market_sync_runs enable row level security;",
    );
  });

  it("declares enqueue_sync_run as security definer and grants it to service_role", () => {
    expect(marketDataSql).toMatch(
      /create or replace function public\.enqueue_sync_run\(/i,
    );
    expect(marketDataSql).toContain("security definer");
    expect(marketDataSql).toContain(
      "grant execute on function public.enqueue_sync_run(text) to service_role;",
    );
  });

  it("guards the cron schedule block behind an extension check", () => {
    expect(marketDataSql).toContain("pg_proc");
    expect(marketDataSql).toContain("cron.schedule");
    expect(marketDataSql).toContain("pg_namespace");
  });

  it("schedules both sync jobs by name", () => {
    expect(marketDataSql).toContain("'sync-prices-30m'");
    expect(marketDataSql).toContain("'sync-fx-rates-daily'");
  });

  it("calls enqueue_sync_run from the cron schedules", () => {
    expect(marketDataSql).toMatch(/enqueue_sync_run\('PRICES'\)/i);
    expect(marketDataSql).toMatch(/enqueue_sync_run\('FX'\)/i);
  });

  itWithDb("applies cleanly to a PGlite database with stubbed auth", async ({ readOnlyDb: db }) => {
    const benchmark = await db.query<{ ticker: string; yahoo_symbol: string | null }>(`
      select ticker, yahoo_symbol
      from public.assets
      where ticker = '^GSPC';
    `);
    expect(benchmark.rows).toHaveLength(1);
    expect(benchmark.rows[0].yahoo_symbol).toBe("^GSPC");

    const runs = await db.query<{ table_name: string }>(`
      select table_name
      from information_schema.tables
      where table_schema = 'public'
        and table_name = 'market_sync_runs';
    `);
    expect(runs.rows).toHaveLength(1);

    const enqueue = await db.query<{ proname: string }>(`
      select proname
      from pg_proc
      join pg_namespace on pg_namespace.oid = pg_proc.pronamespace
      where pg_namespace.nspname = 'public'
        and proname = 'enqueue_sync_run';
    `);
    expect(enqueue.rows).toHaveLength(1);

    const scheduled = await db.query<{ jobname: string }>(`
      select jobname from cron.job order by jobname;
    `);
    expect(scheduled.rows.map((r) => r.jobname)).toEqual([
      "sync-asset-prices-history-daily",
      "sync-fx-rates-daily",
      "sync-prices-30m",
    ]);
  });
});

describe("0005 sync settings migration", () => {
  const syncSettingsSql = readFileSync(syncSettingsPath, "utf8");

  it("creates the sync_settings table with key/value columns", () => {
    expect(syncSettingsSql).toContain("create table if not exists public.sync_settings");
    expect(syncSettingsSql).toContain("key text primary key");
    expect(syncSettingsSql).toContain("value text not null");
  });

  it("enables row level security on sync_settings with no policies", () => {
    expect(syncSettingsSql).toContain(
      "alter table public.sync_settings enable row level security;",
    );
  });

  it("redeclares enqueue_sync_run as security definer and grants it to service_role", () => {
    expect(syncSettingsSql).toMatch(
      /create or replace function public\.enqueue_sync_run\(/i,
    );
    expect(syncSettingsSql).toContain("security definer");
    expect(syncSettingsSql).toContain(
      "grant execute on function public.enqueue_sync_run(text) to service_role;",
    );
  });

  it("reads EDGE_FUNCTION_BASE and SUPABASE_ANON_KEY from sync_settings", () => {
    expect(syncSettingsSql).toContain("public.sync_settings");
    expect(syncSettingsSql).toContain("'EDGE_FUNCTION_BASE'");
    expect(syncSettingsSql).toContain("'SUPABASE_ANON_KEY'");
    expect(syncSettingsSql).toContain("'Authorization'");
    expect(syncSettingsSql).not.toContain("current_setting('app.edge_function_base'");
  });

  itWithDb("applies cleanly to a PGlite database with stubbed auth", async ({ readOnlyDb: db }) => {
    const settings = await db.query<{ table_name: string }>(`
      select table_name
      from information_schema.tables
      where table_schema = 'public'
        and table_name = 'sync_settings';
    `);
    expect(settings.rows).toHaveLength(1);

    const rls = await db.query<{ relname: string }>(`
      select relname
      from pg_class
      join pg_namespace on pg_namespace.oid = pg_class.relnamespace
      where pg_namespace.nspname = 'public'
        and relkind = 'r'
        and relrowsecurity = true
        and relname = 'sync_settings';
    `);
    expect(rls.rows).toHaveLength(1);

    const enqueue = await db.query<{ proname: string }>(`
      select proname
      from pg_proc
      join pg_namespace on pg_namespace.oid = pg_proc.pronamespace
      where pg_namespace.nspname = 'public'
        and proname = 'enqueue_sync_run';
    `);
    expect(enqueue.rows).toHaveLength(1);
  });

  itWithDb("raises a clear error when EDGE_FUNCTION_BASE is missing", async ({ isolatedDb: db }) => {
    await expect(
      db.query(`select public.enqueue_sync_run('PRICES');`),
    ).rejects.toThrow("EDGE_FUNCTION_BASE");
  });

  itWithDb("raises a clear error when SUPABASE_ANON_KEY is missing", async ({ isolatedDb: db }) => {
    await db.exec(`
      insert into public.sync_settings (key, value)
      values ('EDGE_FUNCTION_BASE', 'https://example.supabase.co');
    `);

    await expect(
      db.query(`select public.enqueue_sync_run('PRICES');`),
    ).rejects.toThrow("SUPABASE_ANON_KEY");
  });

  itWithDb("returns a run id when both EDGE_FUNCTION_BASE and SUPABASE_ANON_KEY are configured", async ({ isolatedDb: db }) => {
    await db.exec(`
      insert into public.sync_settings (key, value) values
        ('EDGE_FUNCTION_BASE', 'https://example.supabase.co'),
        ('SUPABASE_ANON_KEY', 'sb_publishable_fixture');
    `);

    const result = await db.query<{ run_id: string }>(`
      select public.enqueue_sync_run('PRICES') as run_id;
    `);

    expect(result.rows).toHaveLength(1);
    expect(result.rows[0].run_id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    );
  });
});

itWithDb("conserva las fuentes hist贸ricas y admite STOOQ sin una migraci贸n nueva", async ({ isolatedDb: db }) => {
  await db.exec(`
    insert into public.assets (id, ticker, asset_type, currency)
    values ('44444444-4444-4444-4444-444444444444', 'AAPL', 'STOCK', 'USD');

    insert into public.market_prices (asset_id, price, currency, price_usd, source, observed_at)
    select '44444444-4444-4444-4444-444444444444', 100, 'USD', 100, source,
      timestamptz '2026-06-17 00:00:00+00' + position * interval '1 hour'
    from unnest(array['YAHOO', 'BENCHMARK', 'PRICE_HISTORY', 'BENCHMARK_HISTORY', 'STOOQ'])
      with ordinality as sources(source, position);
  `);
  const result = await db.query<{ source: string }>(`
    select source from public.market_prices
    where asset_id = '44444444-4444-4444-4444-444444444444'
    order by observed_at;
  `);
  expect(result.rows.map(({ source }) => source)).toEqual([
    "YAHOO", "BENCHMARK", "PRICE_HISTORY", "BENCHMARK_HISTORY", "STOOQ",
  ]);
});

itWithDb("expone la fuente de la 煤ltima cotizaci贸n sin exponer los diagn贸sticos privados", async ({ isolatedDb: db }) => {
  await db.exec(`
    insert into public.assets (id, ticker, asset_type, currency)
      values ('44444444-4444-4444-4444-444444444444', 'AAPL', 'STOCK', 'USD');
    insert into public.market_prices (asset_id, price, currency, price_usd, source, observed_at)
      values ('44444444-4444-4444-4444-444444444444', 100, 'USD', 100, 'STOOQ', '2026-06-17T00:00:00Z');
    insert into public.market_sync_runs (kind, status, failed_assets)
      values ('PRICES', 'SUCCESS', '{"private-asset":"RATE_LIMITED"}');
    set role authenticated;
  `);
  const result = await db.query<{ source: string }>(`select source from public.get_latest_market_prices(array['44444444-4444-4444-4444-444444444444']::uuid[])`);
  expect(result.rows).toEqual([{ source: "STOOQ" }]);
  try {
    const runs = await db.query("select failed_assets from public.market_sync_runs");
    expect(runs.rows).toEqual([]);
  } catch (error) {
    expect(error).toMatchObject({ code: "42501" });
  }
});

describe("0007 performance indexes migration", () => {
  const performanceSql = readFileSync(performanceIndexesPath, "utf8");

  it("declares indexes on filtered trade columns", () => {
    expect(performanceSql).toContain(
      "create index if not exists trades_broker_id_idx",
    );
    expect(performanceSql).toContain(
      "create index if not exists trades_trade_type_idx",
    );
    expect(performanceSql).toContain(
      "create index if not exists trades_currency_original_idx",
    );
    expect(performanceSql).toContain(
      "create index if not exists csv_import_rows_import_id_status_idx",
    );
  });

  it("declares get_latest_market_prices with DISTINCT ON", () => {
    expect(performanceSql).toMatch(
      /create or replace function public\.get_latest_market_prices/i,
    );
    expect(performanceSql).toContain("distinct on");
    expect(performanceSql).toContain("language sql");
  });

  itWithDb("applies cleanly to a PGlite database with stubbed auth", async ({ readOnlyDb: db }) => {
    const fn = await db.query<{ proname: string }>(`
      select proname
      from pg_proc
      join pg_namespace on pg_namespace.oid = pg_proc.pronamespace
      where pg_namespace.nspname = 'public'
        and proname = 'get_latest_market_prices';
    `);
    expect(fn.rows).toHaveLength(1);
  });

  itWithDb("returns the latest non-delayed price per asset", async ({ isolatedDb: db }) => {
    await db.exec(`
      insert into public.assets (id, ticker, asset_type, currency)
      values
        ('11111111-1111-1111-1111-111111111111', 'AAA', 'STOCK', 'USD'),
        ('22222222-2222-2222-2222-222222222222', 'BBB', 'STOCK', 'USD');

      insert into public.market_prices (asset_id, price, currency, price_usd, source, observed_at)
      values
        ('11111111-1111-1111-1111-111111111111', 10, 'USD', 10, 'TEST', '2024-01-01T00:00:00Z'),
        ('11111111-1111-1111-1111-111111111111', 12, 'USD', 12, 'TEST', '2024-02-01T00:00:00Z'),
        ('22222222-2222-2222-2222-222222222222', 20, 'USD', 20, 'TEST', '2024-01-15T00:00:00Z');
    `);

    const result = await db.query<{
      asset_id: string;
      price_usd: string;
    }>(`
      select asset_id, price_usd
      from public.get_latest_market_prices(
        array['11111111-1111-1111-1111-111111111111', '22222222-2222-2222-2222-222222222222']::uuid[]
      )
      order by asset_id;
    `);

    expect(result.rows).toHaveLength(2);
    expect(result.rows[0].asset_id).toBe(
      "11111111-1111-1111-1111-111111111111",
    );
    expect(Number(result.rows[0].price_usd)).toBe(12);
    expect(result.rows[1].asset_id).toBe(
      "22222222-2222-2222-2222-222222222222",
    );
    expect(Number(result.rows[1].price_usd)).toBe(20);
  });

  itWithDb("excludes delayed prices", { timeout: 30_000 }, async ({ isolatedDb: db }) => {
    await db.exec(`
      insert into public.assets (id, ticker, asset_type, currency)
      values ('33333333-3333-3333-3333-333333333333', 'CCC', 'STOCK', 'USD');

      insert into public.market_prices (asset_id, price, currency, price_usd, source, observed_at, delayed_until)
      values
        ('33333333-3333-3333-3333-333333333333', 30, 'USD', 30, 'TEST', '2024-03-01T00:00:00Z', now() + interval '1 hour'),
        ('33333333-3333-3333-3333-333333333333', 28, 'USD', 28, 'TEST', '2024-02-01T00:00:00Z', null);
    `);

    const result = await db.query<{ price_usd: string }>(`
      select price_usd
      from public.get_latest_market_prices(
        array['33333333-3333-3333-3333-333333333333']::uuid[]
      );
    `);

    expect(result.rows).toHaveLength(1);
    expect(Number(result.rows[0].price_usd)).toBe(28);
  });

  itWithDb("returns no rows for an empty asset list", async ({ readOnlyDb: db }) => {
    const result = await db.query(`
      select * from public.get_latest_market_prices(array[]::uuid[]);
    `);

    expect(result.rows).toHaveLength(0);
  });
});

describe("0009 role-aware trades and imports RLS migration", () => {
  const rlsSql = readFileSync(roleAwareRlsPath, "utf8");

  it("drops every OWNER-only write policy it intends to replace", () => {
    expect(rlsSql).toContain(
      `drop policy if exists "owners can insert trades" on public.trades;`,
    );
    expect(rlsSql).toContain(
      `drop policy if exists "owners can update trades" on public.trades;`,
    );
    expect(rlsSql).toContain(
      `drop policy if exists "owners can delete trades" on public.trades;`,
    );
    expect(rlsSql).toContain(
      `drop policy if exists "owners can insert csv imports" on public.csv_imports;`,
    );
    expect(rlsSql).toContain(
      `drop policy if exists "owners can update csv imports" on public.csv_imports;`,
    );
    expect(rlsSql).toContain(
      `drop policy if exists "owners can delete csv imports" on public.csv_imports;`,
    );
    expect(rlsSql).toContain(
      `drop policy if exists "owners can insert csv import rows" on public.csv_import_rows;`,
    );
    expect(rlsSql).toContain(
      `drop policy if exists "owners can update csv import rows" on public.csv_import_rows;`,
    );
    expect(rlsSql).toContain(
      `drop policy if exists "owners can delete csv import rows" on public.csv_import_rows;`,
    );
    expect(rlsSql).toContain(
      `drop policy if exists "owners can insert alerts" on public.alerts;`,
    );
    expect(rlsSql).toContain(
      `drop policy if exists "owners can insert audit events" on public.audit_events;`,
    );
  });

  it("recreates the loosened policies with the OWNER/EDITOR predicate", () => {
    expect(rlsSql).toContain(
      `create policy "owners and editors can insert trades"`,
    );
    expect(rlsSql).toContain(
      `create policy "owners and editors can update trades"`,
    );
    expect(rlsSql).toContain(
      `create policy "owners and editors can delete trades"`,
    );
    expect(rlsSql).toContain(
      `create policy "owners and editors can insert csv imports"`,
    );
    expect(rlsSql).toContain(
      `create policy "owners and editors can insert csv import rows"`,
    );
    expect(rlsSql).toContain(
      `create policy "owners and editors can insert alerts"`,
    );
    expect(rlsSql).toContain(
      `create policy "owners and editors can insert audit events"`,
    );
    // Sanity: the broader role set appears in the new policy bodies.
    expect(rlsSql).toMatch(
      /current_user_has_role\([^)]*, 'OWNER'\)\s+or\s+public\.current_user_has_role\([^)]*, 'EDITOR'\)/,
    );
  });

  it("keeps portfolio_members as OWNER-only", () => {
    // The migration does NOT touch the portfolio_members policies
    // ("owners can read/insert/update/delete portfolio members" stay
    // OWNER-only from 0003).
    expect(rlsSql).not.toContain("portfolio members");
  });

  it("declares the three new helper functions as SECURITY DEFINER", () => {
    expect(rlsSql).toMatch(
      /create or replace function public\.find_user_by_email\(p_email text\)/i,
    );
    expect(rlsSql).toMatch(
      /create or replace function public\.count_portfolio_owners\(p_portfolio_id uuid\)/i,
    );
    expect(rlsSql).toMatch(
      /create or replace function public\.current_user_role\(p_portfolio_id uuid\)/i,
    );

    expect(rlsSql).toContain("security definer");
    expect(rlsSql).toContain("set search_path = public");
    expect(rlsSql).toContain(
      "grant execute on function public.find_user_by_email(text) to authenticated;",
    );
    expect(rlsSql).toContain(
      "grant execute on function public.count_portfolio_owners(uuid) to authenticated;",
    );
    expect(rlsSql).toContain(
      "grant execute on function public.current_user_role(uuid) to authenticated;",
    );
  });

  it("does not grant select on auth.users to authenticated", () => {
    expect(rlsSql).not.toMatch(/grant\s+select\s+on\s+auth\.users/i);
    expect(rlsSql).not.toMatch(/grant\s+select.*on\s+table\s+auth\.users/i);
  });

  itWithDb("applies cleanly to a PGlite database with stubbed auth", async ({ readOnlyDb: db }) => {
    const functions = await db.query<{ proname: string }>(`
      select proname
      from pg_proc
      join pg_namespace on pg_namespace.oid = pg_proc.pronamespace
      where pg_namespace.nspname = 'public'
        and proname in (
          'find_user_by_email',
          'count_portfolio_owners',
          'current_user_role'
        )
      order by proname;
    `);
    expect(functions.rows.map((row) => row.proname)).toEqual([
      "count_portfolio_owners",
      "current_user_role",
      "find_user_by_email",
    ]);
  });
});

describe("0010 asset price history migration", () => {
  const assetPriceHistorySql = readFileSync(assetPriceHistoryPath, "utf8");

  it("drops and re-adds the market_sync_runs.kind CHECK with PRICES_HISTORY", () => {
    expect(assetPriceHistorySql).toMatch(
      /alter table public\.market_sync_runs[\s\S]*?drop constraint if exists market_sync_runs_kind_check/i,
    );
    expect(assetPriceHistorySql).toMatch(
      /check \(kind in \('PRICES', 'FX', 'PRICES_HISTORY'\)\)/i,
    );
  });

  it("replaces enqueue_sync_run with a PRICES_HISTORY branch", () => {
    expect(assetPriceHistorySql).toMatch(
      /create or replace function public\.enqueue_sync_run\(/i,
    );
    expect(assetPriceHistorySql).toContain("'PRICES_HISTORY'");
    expect(assetPriceHistorySql).toContain(
      "/functions/v1/sync-asset-prices-history",
    );
    expect(assetPriceHistorySql).toContain(
      "/functions/v1/sync-prices",
    );
    expect(assetPriceHistorySql).toContain(
      "/functions/v1/sync-fx-rates",
    );
  });

  it("schedules sync-asset-prices-history-daily at 30 0 * * *", () => {
    expect(assetPriceHistorySql).toContain(
      "'sync-asset-prices-history-daily'",
    );
    expect(assetPriceHistorySql).toContain("'30 0 * * *'");
  });

  it("guards the cron schedule block behind a pg_cron extension check", () => {
    expect(assetPriceHistorySql).toContain("pg_proc");
    expect(assetPriceHistorySql).toContain("cron.schedule");
    expect(assetPriceHistorySql).toContain("pg_namespace");
  });

  itWithDb("applies cleanly to a PGlite database with stubbed auth", async ({ readOnlyDb: db }) => {
    const kindCheck = await db.query<{ conname: string; consrc: string }>(`
      select conname, pg_get_constraintdef(oid) as consrc
      from pg_constraint
      where conrelid = 'public.market_sync_runs'::regclass
        and contype = 'c'
        and conname = 'market_sync_runs_kind_check';
    `);
    expect(kindCheck.rows).toHaveLength(1);
    expect(kindCheck.rows[0].consrc).toContain("PRICES_HISTORY");

    const scheduled = await db.query<{ jobname: string }>(`
      select jobname from cron.job order by jobname;
    `);
    expect(scheduled.rows.map((r) => r.jobname)).toContain(
      "sync-asset-prices-history-daily",
    );
  });

  itWithDb("accepts a PRICES_HISTORY run via enqueue_sync_run when settings exist", async ({ isolatedDb: db }) => {
    await db.exec(`
      insert into public.sync_settings (key, value) values
        ('EDGE_FUNCTION_BASE', 'https://example.supabase.co'),
        ('SUPABASE_ANON_KEY', 'sb_publishable_fixture');
    `);

    const result = await db.query<{ run_id: string; kind: string }>(`
      select public.enqueue_sync_run('PRICES_HISTORY') as run_id;
    `);

    expect(result.rows).toHaveLength(1);
    expect(result.rows[0].run_id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    );

    const runs = await db.query<{ kind: string }>(`
      select kind from public.market_sync_runs
      where id = '${result.rows[0].run_id}';
    `);
    expect(runs.rows).toHaveLength(1);
    expect(runs.rows[0].kind).toBe("PRICES_HISTORY");
  });

  itWithDb("avisa sin exponer el trabajo y solo el servicio puede reclamarlo una vez", async ({ isolatedDb: db }) => {
    await db.exec(`
      insert into public.sync_settings (key, value) values
        ('EDGE_FUNCTION_BASE', 'http://127.0.0.1'), ('SUPABASE_ANON_KEY', 'sb_publishable_test');
    `);
    const enqueue = "select public.enqueue_sync_run('PRICES_HISTORY') as id";
    const claim = "select public.claim_price_history_run() as id";
    for (const role of ["anon", "authenticated"]) {
      await db.exec("set role " + role);
      for (const query of [enqueue, claim, "select * from public.market_sync_runs"]) {
        await expect(db.query(query)).rejects.toMatchObject({ code: "42501" });
      }
      await db.exec("reset role");
    }
    await db.exec("set role service_role");
    const run = await db.query(enqueue);
    expect((await db.query(enqueue)).rows).toEqual(run.rows);
    await db.exec("reset role; set role authenticated");
    expect((await db.query("select headers, body from net.http_request_queue")).rows).toEqual([{
      headers: { Authorization: "Bearer sb_publishable_test", "Content-Type": "application/json" },
      body: { event: "history-ready" },
    }]);
    await db.exec("reset role; set role service_role");
    expect((await db.query(claim)).rows).toEqual(run.rows);
    expect((await db.query(claim)).rows).toEqual([{ id: null }]);
  });

  itWithDb("ignora trabajos vencidos, ajenos o sin permiso de despacho", async ({ isolatedDb: db }) => {
    await db.exec(`
      insert into public.market_sync_runs(kind, started_at, history_dispatch_pending) values
        ('PRICES_HISTORY', now() - interval '6 minutes', true),
        ('PRICES_HISTORY', now(), false), ('FX', now(), true);
      set role service_role;
    `);
    expect((await db.query("select public.claim_price_history_run() as id")).rows).toEqual([{ id: null }]);
  });
});

describe("0011 sync extensions and freshness migration", () => {
  const syncExtensionsSql = readFileSync(syncExtensionsPath, "utf8");

  it("attempts to create pg_cron and pg_net extensions guarded by pg_available_extensions", () => {
    expect(syncExtensionsSql).toContain("pg_available_extensions");
    expect(syncExtensionsSql).toContain("pg_cron");
    expect(syncExtensionsSql).toContain("pg_net");
  });

  it("re-schedules all three cron jobs", () => {
    expect(syncExtensionsSql).toContain("'sync-prices-30m'");
    expect(syncExtensionsSql).toContain("'sync-fx-rates-daily'");
    expect(syncExtensionsSql).toContain("'sync-asset-prices-history-daily'");
  });

  it("replaces enqueue_sync_run with dedupe logic", () => {
    expect(syncExtensionsSql).toMatch(
      /create or replace function public\.enqueue_sync_run\(/i,
    );
    expect(syncExtensionsSql).toContain(
      "and started_at > now() - interval '5 minutes'",
    );
    expect(syncExtensionsSql).toContain("/functions/v1/sync-asset-prices-history");
  });

  it("declares get_market_data_freshness as security definer", () => {
    expect(syncExtensionsSql).toMatch(
      /create or replace function public\.get_market_data_freshness\(\)/i,
    );
    expect(syncExtensionsSql).toContain("security definer");
    expect(syncExtensionsSql).toContain("latest_price_observed_at");
    expect(syncExtensionsSql).toContain("last_sync_started_at");
    expect(syncExtensionsSql).toContain("last_sync_finished_at");
  });

  it("grants get_market_data_freshness to authenticated", () => {
    expect(syncExtensionsSql).toContain(
      "grant execute on function public.get_market_data_freshness() to authenticated;",
    );
  });

  itWithDb("applies cleanly to a PGlite database and exposes the freshness function", { timeout: 30_000 }, async ({ readOnlyDb: db }) => {
    const functions = await db.query<{ proname: string }>(`
      select proname
      from pg_proc
      join pg_namespace on pg_namespace.oid = pg_proc.pronamespace
      where pg_namespace.nspname = 'public'
        and proname = 'get_market_data_freshness'
      order by proname;
    `);
    expect(functions.rows).toHaveLength(1);

    const result = await db.query<{
      latest_price_observed_at: string | null;
      last_sync_started_at: string | null;
      last_sync_finished_at: string | null;
    }>(`select * from public.get_market_data_freshness();`);
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0].latest_price_observed_at).toBeNull();
    expect(result.rows[0].last_sync_started_at).toBeNull();
    expect(result.rows[0].last_sync_finished_at).toBeNull();
  });

  it("enqueue_sync_run contains dedupe select ... limit 1", () => {
    expect(syncExtensionsSql).toMatch(
      /select id into v_run_id[\s\S]*?from public\.market_sync_runs[\s\S]*?limit 1/i,
    );
  });
});
