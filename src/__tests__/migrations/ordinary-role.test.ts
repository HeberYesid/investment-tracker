import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

const sql = (path: string) => readFileSync(`supabase/${path}.sql`, "utf8");

it("instala el catálogo y el despacho sin ser propietario de pg_net ni superusuario", async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role migrator createrole;
      create role anon;
      create role authenticated;
      create role service_role bypassrls;
      create role authenticator noinherit;
      create schema auth;
      create table auth.users(id uuid primary key, email text);
      create function auth.uid() returns uuid language sql as 'select null::uuid';
      grant usage on schema auth to migrator;
      grant references on auth.users to migrator;
      alter schema public owner to migrator;
      do $$ begin execute format('grant create on database %I to migrator', current_database()); end $$;
      create schema net;
      grant usage on schema net to public;
      create table net.http_request_queue(id bigserial, headers jsonb);
      grant all on net.http_request_queue to public;
      set role migrator;
    `);
    await db.exec(sql("migrations/0001_foundation").replace(
      "create extension if not exists pgcrypto with schema extensions;", "",
    ));
    const catalog = sql("migrations/0015_secure_shared_asset_catalog");
    await db.exec(catalog);
    await db.exec(catalog);
    expect((await db.query(`
      select proname, pg_get_userbyid(proowner) as owner,
        pg_has_role(current_user, proowner, 'SET') as can_set,
        has_schema_privilege(proowner, 'public', 'CREATE') as can_create
      from pg_proc where proname in ('resolve_asset_references','fill_missing_asset_metadata')
      order by proname
    `)).rows).toEqual([
      { proname: "fill_missing_asset_metadata", owner: "asset_metadata_writer", can_set: false, can_create: false },
      { proname: "resolve_asset_references", owner: "asset_catalog_writer", can_set: false, can_create: false },
    ]);
    await db.exec(`
      create table public.market_sync_runs (
        id uuid primary key default gen_random_uuid(), kind text, status text, started_at timestamptz default now()
      );
      create table public.sync_settings(key text, value text);
      insert into public.sync_settings values ('EDGE_FUNCTION_BASE','https://example.test'), ('SUPABASE_ANON_KEY','test.eyJyb2xlIjoiYW5vbiJ9.fixture');
      reset role;
      create function net.http_post(url text, headers jsonb, body jsonb) returns bigint
        language sql as $$ insert into net.http_request_queue(headers) values ($2) returning id $$;
      grant usage on sequence net.http_request_queue_id_seq to public;
      set role migrator;
      create function public.enqueue_sync_run(p_kind text) returns uuid language sql as 'select null::uuid';
    `);
    const dispatch = sql("migrations/0019_authorize_price_history_dispatch");
    await db.exec(dispatch);
    const signal = sql("migrations/0025_claim_price_history_run");
    await db.exec(signal);
    await db.exec(signal);
    const enqueue = "select public.enqueue_sync_run('PRICES_HISTORY') as id";
    for (const invalid of ["sb_secret_fixture", "test.eyJyb2xlIjoic2VydmljZV9yb2xlIn0.fixture"]) {
      await db.query("update public.sync_settings set value = $1 where key = 'SUPABASE_ANON_KEY'", [invalid]);
      await expect(db.query(enqueue)).rejects.toThrow("must be a public key");
    }
    await db.exec("update public.sync_settings set value = 'test.eyJyb2xlIjoiYW5vbiJ9.fixture' where key = 'SUPABASE_ANON_KEY'");
    await db.exec("reset role; set role service_role");
    const claim = "select public.claim_price_history_run() as id";
    const run = await db.query(enqueue);
    expect((await db.query(enqueue)).rows).toEqual(run.rows);
    expect((await db.query(claim)).rows).toEqual(run.rows);
    expect((await db.query(claim)).rows).toEqual([{ id: null }]);
    await db.exec("reset role; set role anon");
    expect((await db.query("select headers from net.http_request_queue")).rows).toEqual([
      { headers: { "Content-Type": "application/json", Authorization: "Bearer test.eyJyb2xlIjoiYW5vbiJ9.fixture" } },
    ]);
    await expect(db.query(claim)).rejects.toMatchObject({ code: "42501" });
  } finally {
    await db.close();
  }
}, 30_000);
