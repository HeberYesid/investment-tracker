-- Apply before deploying sync-prices. Existing observations retain a null close.
begin;
alter table public.market_prices add column if not exists previous_close numeric(20,8)
  check (previous_close > 0 and previous_close < 'Infinity'::numeric);

create or replace function public.read_dashboard_latest_prices(p_asset_ids uuid[])
returns jsonb language sql stable security invoker
set search_path = pg_catalog, pg_temp
as $$
  with latest as (
    select distinct on (mp.asset_id) mp.id, mp.asset_id, mp.price_usd::text,
      mp.observed_at, mp.delayed_until, mp.source, mp.price::text, mp.currency
    from public.eligible_market_prices mp
    where mp.asset_id = any(p_asset_ids) and mp.observed_at <= now()
      and (mp.delayed_until is null or mp.delayed_until <= now())
    order by mp.asset_id, mp.observed_at desc, mp.id desc
  )
  select jsonb_build_object('count', count(*), 'rows', coalesce(jsonb_agg(
    (to_jsonb(l) - 'id') || jsonb_build_object('previous_close', p.previous_close::text)
    order by l.asset_id), '[]'::jsonb))
  from latest l join public.market_prices p on p.id = l.id;
$$;
-- To revert, restore read_dashboard_latest_prices from 0021 and drop previous_close.
commit;
