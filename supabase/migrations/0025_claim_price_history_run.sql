begin;

-- Legacy dispatch_token_hash, if present, is never used to authorize work.
alter table public.market_sync_runs
  add column if not exists history_dispatch_pending boolean not null default false;
revoke all on public.market_sync_runs from public, anon, authenticated;

create or replace function public.enqueue_sync_run(p_kind text)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_run_id uuid;
  v_edge_base text;
  v_anon_key text;
  v_function text;
  v_headers jsonb;
  v_payload text;
begin
  case p_kind
    when 'PRICES' then v_function := 'sync-prices';
    when 'FX' then v_function := 'sync-fx-rates';
    when 'PRICES_HISTORY' then v_function := 'sync-asset-prices-history';
    else raise exception 'enqueue_sync_run: invalid kind %, expected PRICES, FX, or PRICES_HISTORY', p_kind;
  end case;

  -- Serialize the check and insert for concurrent cron and owner requests.
  perform pg_advisory_xact_lock(1925, hashtext(p_kind));
  select id into v_run_id
  from public.market_sync_runs
  where kind = p_kind and status in ('PENDING', 'RUNNING')
    and started_at > now() - interval '5 minutes'
  order by started_at desc limit 1;
  if v_run_id is not null then return v_run_id; end if;

  select value into v_edge_base from public.sync_settings where key = 'EDGE_FUNCTION_BASE';
  if v_edge_base is null or btrim(v_edge_base) = '' then
    raise exception
      'enqueue_sync_run: missing sync_settings.EDGE_FUNCTION_BASE. '
      'Run: insert into public.sync_settings (key, value) values (''EDGE_FUNCTION_BASE'', ''https://<project-ref>.supabase.co'');';
  end if;
  select value into v_anon_key from public.sync_settings where key = 'SUPABASE_ANON_KEY';
  if v_anon_key is null or btrim(v_anon_key) = '' then
    raise exception
      'enqueue_sync_run: missing sync_settings.SUPABASE_ANON_KEY. '
      'Run: insert into public.sync_settings (key, value) values (''SUPABASE_ANON_KEY'', ''<anon key from Supabase dashboard>'');';
  end if;

  -- Refuse a private key accidentally stored in the public key setting.
  -- This checks configuration only. The gateway validates the JWT.
  if v_anon_key !~ '^sb_publishable_[A-Za-z0-9_-]+$' then
    begin
      v_payload := translate(split_part(v_anon_key, '.', 2), '-_', '+/');
      v_payload := v_payload || repeat('=', (4 - length(v_payload) % 4) % 4);
      if v_anon_key !~ '^[A-Za-z0-9_-]+[.][A-Za-z0-9_-]+[.][A-Za-z0-9_-]+$'
         or (convert_from(decode(v_payload, 'base64'), 'UTF8')::jsonb ->> 'role') is distinct from 'anon' then
        raise exception 'Invalid public key';
      end if;
    exception when others then
      raise exception 'enqueue_sync_run: SUPABASE_ANON_KEY must be a public key';
    end;
  end if;
  v_headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || v_anon_key);

  insert into public.market_sync_runs (kind, status, history_dispatch_pending)
  values (p_kind, 'PENDING', p_kind = 'PRICES_HISTORY')
  returning id into v_run_id;

  -- A public wake-up signal cannot select or authorize a run.
  perform net.http_post(
    url := v_edge_base || '/functions/v1/' || v_function,
    headers := v_headers,
    body := case when p_kind = 'PRICES_HISTORY' then jsonb_build_object('event', 'history-ready')
                 else jsonb_build_object('runId', v_run_id) end
  );
  return v_run_id;
end;
$$;

revoke execute on function public.enqueue_sync_run(text) from public, anon, authenticated;
grant execute on function public.enqueue_sync_run(text) to service_role;

create or replace function public.claim_price_history_run()
returns uuid
language sql volatile security definer
set search_path = pg_catalog, pg_temp
as $$
  update public.market_sync_runs
  set status = 'RUNNING', started_at = now(), history_dispatch_pending = false
  where id = (
    select id from public.market_sync_runs
    where kind = 'PRICES_HISTORY' and status = 'PENDING' and history_dispatch_pending
      and started_at > now() - interval '5 minutes'
    order by started_at, id
    limit 1 for update skip locked
  )
  returning id;
$$;

revoke execute on function public.claim_price_history_run() from public, anon, authenticated;
grant execute on function public.claim_price_history_run() to service_role;
notify pgrst, 'reload schema';
commit;
