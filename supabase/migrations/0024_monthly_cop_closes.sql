begin;

-- BEGIN ATOMIC vincula los objetos al crear la función y permite integrar el plan.
-- Una fila JSON evita truncar los cierres por el límite de filas de PostgREST.
create or replace function public.read_monthly_cop_closes(p_pairs jsonb, p_from date, p_until date)
returns table(result jsonb) language sql stable security invoker
begin atomic
  select jsonb_build_object('count', count(*), 'rows', coalesce(jsonb_agg(to_jsonb(c)), '[]'::jsonb))
  from jsonb_to_recordset(p_pairs) as p(asset_id uuid, yahoo_symbol text)
  cross join lateral (
    select m.asset_id, m.yahoo_symbol, m.quote_date, m.price_usd::text
    from public.monthly_cop_prices m
    where m.asset_id = p.asset_id and m.yahoo_symbol = p.yahoo_symbol
      and m.quote_date >= p_from and m.quote_date < p_until
    order by m.quote_date desc
    limit 1
  ) c;
end;

revoke all on function public.read_monthly_cop_closes(jsonb, date, date)
  from public, anon, authenticated, service_role;
grant execute on function public.read_monthly_cop_closes(jsonb, date, date)
  to authenticated, service_role;

-- Para revertir, restaurar primero el consumidor de consultas individuales
-- y después ejecutar drop function public.read_monthly_cop_closes(jsonb, date, date).
commit;
