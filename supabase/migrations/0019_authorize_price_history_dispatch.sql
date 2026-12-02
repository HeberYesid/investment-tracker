begin;

alter table public.market_sync_runs
  add column if not exists dispatch_token_hash text;

-- pg_net conserva los encabezados hasta enviar la solicitud.
do $$
declare
  v_dispatch_owner name;
  v_request_sequence text;
begin
  if to_regclass('net.http_request_queue') is not null then
    select pg_get_userbyid(proowner) into v_dispatch_owner
    from pg_proc where oid = 'public.enqueue_sync_run(text)'::regprocedure;
    v_request_sequence := pg_get_serial_sequence('net.http_request_queue', 'id');
    if has_table_privilege('anon', 'net.http_request_queue', 'SELECT')
       or has_table_privilege('authenticated', 'net.http_request_queue', 'SELECT')
       or has_any_column_privilege('anon', 'net.http_request_queue', 'SELECT')
       or has_any_column_privilege('authenticated', 'net.http_request_queue', 'SELECT') then
      revoke all on table net.http_request_queue from public, anon, authenticated;
      if v_request_sequence is not null then
        execute format('grant insert, select (id) on net.http_request_queue to %I', v_dispatch_owner);
        execute format('grant usage on sequence %s to %I', v_request_sequence, v_dispatch_owner);
      end if;
    end if;
    if has_any_column_privilege('anon', 'net.http_request_queue', 'SELECT')
       or has_any_column_privilege('authenticated', 'net.http_request_queue', 'SELECT') then
      raise exception using errcode = '42501',
        message = 'PRICES_HISTORY: el propietario de la cola de pg_net debe retirar el acceso de lectura web';
    end if;
  end if;
end;
$$;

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
  v_dispatch_token text;
begin
  case p_kind
    when 'PRICES' then v_function := 'sync-prices';
    when 'FX' then v_function := 'sync-fx-rates';
    when 'PRICES_HISTORY' then v_function := 'sync-asset-prices-history';
    else raise exception 'enqueue_sync_run: invalid kind %, expected PRICES, FX, or PRICES_HISTORY', p_kind;
  end case;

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

  v_headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || v_anon_key);
  if p_kind = 'PRICES_HISTORY' then
    if to_regclass('net.http_request_queue') is not null and exists (
      select from unnest(array['anon', 'authenticated']) as web(role_name)
      where has_any_column_privilege(web.role_name, 'net.http_request_queue', 'SELECT')
    ) then
      raise exception 'PRICES_HISTORY: la cola de pg_net debe estar restringida a roles técnicos';
    end if;
    v_dispatch_token := gen_random_uuid()::text || gen_random_uuid()::text;
    v_headers := v_headers || jsonb_build_object('x-sync-dispatch-token', v_dispatch_token);
  end if;

  insert into public.market_sync_runs (kind, status, dispatch_token_hash)
  values (p_kind, 'PENDING', encode(sha256(convert_to(v_dispatch_token, 'UTF8')), 'hex'))
  returning id into v_run_id;

  perform net.http_post(
    url := v_edge_base || '/functions/v1/' || v_function,
    headers := v_headers,
    body := jsonb_build_object('runId', v_run_id)
  );
  return v_run_id;
end;
$$;

revoke execute on function public.enqueue_sync_run(text) from public, anon, authenticated;
grant execute on function public.enqueue_sync_run(text) to service_role;

commit;
