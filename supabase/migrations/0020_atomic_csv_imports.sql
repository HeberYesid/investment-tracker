begin;

create or replace function public.read_csv_import_rows(p_portfolio_id uuid, p_import_id uuid, p_for_confirmation boolean default false)
returns jsonb
language plpgsql stable security invoker
set search_path = pg_catalog, pg_temp
as $$
declare
  v_import jsonb;
  v_broker jsonb;
  v_rows jsonb;
  v_total integer;
  v_valid integer;
  v_distinct integer;
  v_first integer;
  v_last integer;
  v_has_trades boolean;
begin
  select to_jsonb(i), jsonb_build_object('name', b.name, 'code', b.code), r.rows, r.total,
    r.valid, r.distinct_ordinals, r.first_ordinal, r.last_ordinal,
    p_for_confirmation and exists (select 1 from public.trades as t where t.source_file_id = i.id and t.portfolio_id = i.portfolio_id)
  into v_import, v_broker, v_rows, v_total, v_valid, v_distinct, v_first, v_last, v_has_trades
  from public.csv_imports as i
  join public.brokers as b on b.id = i.broker_id
  cross join lateral (
    select coalesce(jsonb_agg(to_jsonb(r) order by r.row_number, r.id), '[]'::jsonb) as rows,
      count(*) as total, count(*) filter (where r.validation_status = 'VALID') as valid,
      count(distinct r.row_number) as distinct_ordinals, min(r.row_number) as first_ordinal,
      max(r.row_number) as last_ordinal
    from public.csv_import_rows as r where r.import_id = i.id
  ) as r
  where i.id = p_import_id and i.portfolio_id = p_portfolio_id;

  if not found then
    return null;
  end if;
  if p_for_confirmation then
    case v_import->>'status'
      when 'COMMITTED' then raise exception using errcode = 'CI003', message = 'csv_import_already_committed';
      when 'FAILED' then raise exception using errcode = 'CI004', message = 'csv_import_failed';
      else
        if v_has_trades then
          raise exception using errcode = 'CI002', message = 'csv_import_reconciliation_required';
        end if;
    end case;
  end if;
  if v_total <> (v_import->>'total_rows')::integer
     or v_valid <> (v_import->>'valid_rows')::integer
     or v_total - v_valid <> (v_import->>'invalid_rows')::integer
     or v_distinct <> v_total or (v_total > 0 and (v_first <> 1 or v_last <> v_total)) then
    raise exception using errcode = 'CI001', message = 'csv_import_integrity';
  end if;

  return jsonb_build_object('import', v_import || jsonb_build_object('brokers', v_broker), 'rows', v_rows,
    'revision', encode(sha256(convert_to(jsonb_build_array(v_import - 'created_at', v_rows)::text, 'UTF8')), 'hex'));
end;
$$;

create or replace function public.save_csv_import_preview(
  p_portfolio_id uuid, p_broker_id uuid, p_file_name text, p_rows jsonb
)
returns jsonb
language plpgsql volatile security invoker
set search_path = pg_catalog, pg_temp
as $$
declare
  v_import public.csv_imports;
  v_total integer;
  v_valid integer;
  v_saved integer;
  v_batch_size constant integer := 500;
begin
  if auth.uid() is null or not coalesce(public.current_user_role(p_portfolio_id) in ('OWNER', 'EDITOR'), false) then
    raise exception using errcode = '42501', message = 'csv_import_forbidden';
  end if;
  if jsonb_typeof(p_rows) is distinct from 'array' then
    raise exception using errcode = '22023', message = 'csv_import_invalid_input';
  end if;
  v_total := jsonb_array_length(p_rows);
  if v_total = 0 then
    raise exception using errcode = '22023', message = 'csv_import_invalid_input';
  end if;
  select count(*) into v_valid from jsonb_array_elements(p_rows) as r(row)
  where r.row->>'validation_status' = 'VALID';

  insert into public.csv_imports (portfolio_id, broker_id, file_name, status, total_rows, valid_rows, invalid_rows)
  values (p_portfolio_id, p_broker_id, p_file_name, 'PREVIEWED', v_total, v_valid, v_total - v_valid)
  returning * into v_import;

  for v_start in 0..(v_total - 1) by v_batch_size loop
    insert into public.csv_import_rows (id, import_id, row_number, raw_data_json, parsed_data_json, validation_status, validation_error)
    select r.id, v_import.id, r.row_number, r.raw_data_json, r.parsed_data_json, r.validation_status, r.validation_error
    from jsonb_to_recordset(jsonb_path_query_array(p_rows, '$[$start to $end]',
        jsonb_build_object('start', v_start, 'end', v_start + v_batch_size - 1)))
      as r(id uuid, row_number integer, raw_data_json jsonb, parsed_data_json jsonb, validation_status text, validation_error text);
    get diagnostics v_saved = row_count;
    if v_saved <> least(v_batch_size, v_total - v_start) then
      raise exception using errcode = 'CI001', message = 'csv_import_integrity';
    end if;
  end loop;

  if public.read_csv_import_rows(p_portfolio_id, v_import.id) is null then
    raise exception using errcode = 'CI001', message = 'csv_import_integrity';
  end if;
  return to_jsonb(v_import);
end;
$$;

create index if not exists trades_source_file_id_idx on public.trades (source_file_id) where source_file_id is not null;

create or replace function public.confirm_csv_import(
  p_portfolio_id uuid, p_import_id uuid, p_candidates jsonb, p_asset_batches jsonb
)
returns jsonb
language plpgsql volatile security invoker
set search_path = pg_catalog, pg_temp
as $$
declare
  v_actor uuid := auth.uid();
  v_import public.csv_imports;
  v_snapshot jsonb;
  v_candidates jsonb := p_candidates->'rows';
  v_batch jsonb;
  v_resolution jsonb;
  v_resolved_rows jsonb;
  v_assets jsonb := '{}';
  v_trades jsonb;
  v_trade_batch jsonb;
  v_errors text[];
  v_saved integer;
  v_imported integer := 0;
  v_status text;
  v_batch_size constant integer := 500;
  v_choice_error constant text := 'Elige una referencia del catálogo o confirma el mercado, la moneda de cotización y el tipo del instrumento.';
begin
  if v_actor is null or not coalesce(public.current_user_role(p_portfolio_id) in ('OWNER', 'EDITOR'), false) then
    raise exception using errcode = '42501', message = 'csv_import_forbidden';
  end if;
  select i.* into v_import from public.csv_imports as i
  where i.id = p_import_id and i.portfolio_id = p_portfolio_id for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'csv_import_not_found';
  end if;
  if v_import.status = 'COMMITTED' then
    raise exception using errcode = 'CI003', message = 'csv_import_already_committed';
  elsif v_import.status = 'FAILED' then
    raise exception using errcode = 'CI004', message = 'csv_import_failed';
  end if;
  if exists (select 1 from public.trades as t where t.source_file_id = v_import.id and t.portfolio_id = v_import.portfolio_id) then
    raise exception using errcode = 'CI002', message = 'csv_import_reconciliation_required';
  end if;

  -- El FOR UPDATE del padre también impide nuevas referencias FK mientras se verifica el conjunto.
  perform 1 from public.csv_import_rows as r where r.import_id = v_import.id order by r.id for update;
  v_snapshot := public.read_csv_import_rows(v_import.portfolio_id, v_import.id);
  if v_snapshot is null or v_snapshot->>'revision' is distinct from p_candidates->>'revision'
      or jsonb_typeof(v_candidates) is distinct from 'array' then
    raise exception using errcode = 'CI001', message = 'csv_import_integrity';
  end if;
  if v_import.valid_rows = 0 then
    raise exception using errcode = 'CI005', message = 'csv_import_no_valid_rows';
  end if;
  if jsonb_array_length(v_candidates) <> v_import.valid_rows or exists (
    select 1
    from jsonb_array_elements(v_candidates) as c(entry)
    left join public.csv_import_rows as r on r.id = (c.entry->>'id')::uuid
      and r.import_id = v_import.id and r.validation_status = 'VALID'
    where r.id is null or jsonb_typeof(c.entry) is distinct from 'object'
      or (c.entry ? 'error') = (c.entry ? 'ready')
      or (c.entry ? 'error' and (jsonb_typeof(c.entry->'error') <> 'string' or c.entry->>'error' = ''))
      or (c.entry ? 'ready' and c.entry->'ready' is distinct from 'true'::jsonb)
  ) or (select count(distinct (c.entry->>'id')::uuid) from jsonb_array_elements(v_candidates) as c(entry)) <> v_import.valid_rows then
    raise exception using errcode = 'CI001', message = 'csv_import_integrity';
  end if;

  if jsonb_typeof(p_asset_batches) is distinct from 'array'
      or exists (select 1 from jsonb_array_elements(p_asset_batches) as b(batch) where jsonb_typeof(b.batch) <> 'array') then
    raise exception using errcode = '22023', message = 'csv_import_invalid_input';
  end if;
  if exists (
    with claims as (
      select id::uuid, count(*) as total
      from jsonb_array_elements(p_asset_batches) as b(batch)
      cross join lateral jsonb_array_elements(b.batch) as item(entry)
      cross join lateral jsonb_array_elements_text(item.entry->'row_ids') as row_ref(id)
      group by id::uuid
    ), ready as (
      select (entry->>'id')::uuid as id from jsonb_array_elements(v_candidates) as c(entry) where entry ? 'ready'
    )
    select 1 from claims full join ready on ready.id = claims.id
    where claims.total is distinct from 1 or ready.id is null
  ) then
    raise exception using errcode = 'CI001', message = 'csv_import_integrity';
  end if;

  for v_batch in select value from jsonb_array_elements(p_asset_batches) loop
    v_resolution := public.resolve_asset_references(v_import.portfolio_id, 'CSV', v_import.id, v_batch);
    if jsonb_typeof(v_resolution) is distinct from 'array' or jsonb_array_length(v_resolution) <> jsonb_array_length(v_batch)
        or exists (
          select 1 from jsonb_array_elements(v_batch) as item(entry)
          left join jsonb_array_elements(v_resolution) as result(entry) on item.entry->>'key' = result.entry->>'key'
          group by item.entry->>'key'
          having count(result.entry) <> 1 or not bool_and(case result.entry->>'status'
            when 'resolved' then jsonb_typeof(result.entry->'asset_id') is not distinct from 'string'
            when 'invalid_reference' then true
            when 'needs_disambiguation' then true
            else false end)
        ) then
      raise exception 'csv_import_unexpected_catalog_response';
    end if;
    select coalesce(jsonb_object_agg(row_ref.id::uuid::text, (result.entry->>'asset_id')::uuid), '{}') into v_resolved_rows
    from jsonb_array_elements(v_batch) as item(entry)
    join jsonb_array_elements(v_resolution) as result(entry) on item.entry->>'key' = result.entry->>'key'
    cross join lateral jsonb_array_elements_text(item.entry->'row_ids') as row_ref(id)
    where result.entry->>'status' = 'resolved';
    v_assets := v_assets || v_resolved_rows;
  end loop;

  select coalesce(array_agg(format('Fila %s: %s', r.row_number, coalesce(c.entry->>'error', v_choice_error))
      order by r.row_number) filter (where not (v_assets ? r.id::text)), array[]::text[]),
    coalesce(jsonb_agg(jsonb_build_object('row_number', r.row_number, 'asset_id', v_assets->r.id::text,
       'source', r.parsed_data_json) order by r.row_number) filter (where v_assets ? r.id::text), '[]')
  into v_errors, v_trades
  from jsonb_array_elements(v_candidates) as c(entry)
  join public.csv_import_rows as r on r.id = (c.entry->>'id')::uuid;

  if jsonb_array_length(v_trades) > 0 then
    for v_start in 0..(jsonb_array_length(v_trades) - 1) by v_batch_size loop
      v_trade_batch := jsonb_path_query_array(v_trades, '$[$start to $end]',
        jsonb_build_object('start', v_start, 'end', v_start + v_batch_size - 1));
      begin
        insert into public.trades (portfolio_id, broker_id, asset_id, trade_date, trade_type, quantity,
          price_original, currency_original, commission_original, fx_rate_to_usd,
          price_usd, commission_usd, total_invested_usd, source, source_file_id)
        select v_import.portfolio_id, v_import.broker_id, (t.entry->>'asset_id')::uuid,
           s.trade_date, s.trade_type, s.quantity, s.price_original, s.currency_original,
           s.commission_original, s.fx_rate_to_usd, usd.price, usd.commission,
           case s.trade_type
             when 'BUY' then s.quantity * usd.price + usd.commission
             when 'SELL' then -s.quantity * usd.price + usd.commission
             when 'FEE' then usd.commission
             when 'TRANSFER_IN' then s.quantity * usd.price
             when 'TRANSFER_OUT' then -s.quantity * usd.price
             when 'DIVIDEND' then -s.quantity * usd.price
           end, 'CSV', v_import.id
         from jsonb_array_elements(v_trade_batch) as t(entry)
         cross join lateral jsonb_to_record(t.entry->'source') as s(trade_date date, trade_type text, quantity numeric,
           price_original numeric, currency_original text, commission_original numeric, fx_rate_to_usd numeric)
         cross join lateral (select s.price_original * s.fx_rate_to_usd as price,
           s.commission_original * s.fx_rate_to_usd as commission) as usd;
        get diagnostics v_saved = row_count;
        if v_saved <> jsonb_array_length(v_trade_batch) then
          raise exception 'csv_import_unexpected_trade_count';
        end if;
        v_imported := v_imported + v_saved;
      exception when numeric_value_out_of_range or invalid_text_representation or invalid_datetime_format
          or datetime_field_overflow or not_null_violation or check_violation then
        v_errors := array_append(v_errors, (select format('Filas %s: No se pudo guardar este lote de operaciones.',
          string_agg(t.entry->>'row_number', ', ' order by t.ordinality))
          from jsonb_array_elements(v_trade_batch) with ordinality as t(entry, ordinality)));
      end;
    end loop;
  end if;

  v_status := case when v_imported > 0 then 'COMMITTED' else 'FAILED' end;
  update public.csv_imports set status = v_status
  where id = v_import.id and portfolio_id = v_import.portfolio_id and status = 'PREVIEWED';
  if not found then
    raise exception 'csv_import_finalize_failed';
  end if;

  insert into public.audit_events (actor_user_id, portfolio_id, entity_type, entity_id, action, after_json)
  values (v_actor, v_import.portfolio_id, 'csv_import', v_import.id, 'IMPORT', jsonb_build_object(
    'import_id', v_import.id, 'imported_count', v_imported, 'error_count', cardinality(v_errors), 'errors', v_errors[1:10]));
  if not found then
    raise exception 'csv_import_audit_failed';
  end if;

  return jsonb_build_object('import_id', v_import.id, 'status', v_status, 'imported', v_imported, 'errors', v_errors);
end;
$$;

revoke all on function public.read_csv_import_rows(uuid, uuid, boolean), public.save_csv_import_preview(uuid, uuid, text, jsonb),
  public.confirm_csv_import(uuid, uuid, jsonb, jsonb)
  from public, anon, authenticated, service_role;
grant execute on function public.read_csv_import_rows(uuid, uuid, boolean), public.save_csv_import_preview(uuid, uuid, text, jsonb),
  public.confirm_csv_import(uuid, uuid, jsonb, jsonb)
  to authenticated;

commit;
