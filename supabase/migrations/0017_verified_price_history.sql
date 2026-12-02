begin;

create unique index if not exists market_prices_verified_asset_day_idx
  on public.market_prices (asset_id, ((observed_at at time zone 'UTC')::date))
  where source = 'PRICE_HISTORY_VERIFIED';

create or replace function public.insert_verified_price_history(p_asset_id uuid, p_symbol text, p_points jsonb)
returns jsonb
language sql volatile security invoker
set search_path = pg_catalog, pg_temp
as $$
  with points as (
    select p.*, (p."observedAt" at time zone 'UTC')::date as utc_day
    from jsonb_to_recordset(p_points) as p("observedAt" timestamptz, price numeric, currency text)
  ), normalized as (
    select p.*, case when p.currency = 'USD' then p.price else p.price * fx.rate end as price_usd
    from points p
    join public.assets a on a.id = p_asset_id and nullif(btrim(a.yahoo_symbol), '') = p_symbol
      and a.currency = p.currency and a.ticker <> '^GSPC' and p_symbol <> '^GSPC'
    left join lateral (
      select r.rate from public.fx_rates r
      where p.currency = 'COP' and r.from_currency = 'COP' and r.to_currency = 'USD'
        and r.observed_at <= p."observedAt"
        and r.observed_at >= ((p.utc_day - 7)::timestamp at time zone 'UTC')
        and r.rate > 0 and r.rate < 'Infinity'::numeric
      order by r.observed_at desc, r.id desc limit 1
    ) fx on true
    where p.currency in ('USD', 'COP') and p.price > 0 and p.price < 1000000000000
      and p."observedAt" < date_trunc('day', now(), 'UTC') and isfinite(p."observedAt")
  ), eligible as (
    select * from normalized where round(price_usd, 8) >= 0.00000001 and round(price_usd, 8) < 1000000000000
      and round(price, 8) >= 0.00000001 and round(price, 8) < 1000000000000
  ), inserted as (
    insert into public.market_prices (asset_id, price, currency, price_usd, source, observed_at)
    select distinct on (utc_day) p_asset_id, price, currency, price_usd, 'PRICE_HISTORY_VERIFIED', "observedAt"
    from eligible order by utc_day, "observedAt" desc, price desc
    on conflict (asset_id, ((observed_at at time zone 'UTC')::date)) where source = 'PRICE_HISTORY_VERIFIED'
    do nothing returning id
  )
  select jsonb_build_object('inserted', (select count(*) from inserted),
    'rejected', (select count(*) from points) - (select count(*) from eligible));
$$;

revoke all on function public.insert_verified_price_history(uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.insert_verified_price_history(uuid, text, jsonb) to service_role;

create or replace view public.eligible_market_prices with (security_invoker = true) as
select mp.*
from public.market_prices mp
where mp.price_usd > 0 and mp.price_usd < 'Infinity'::numeric
  and (
    mp.source <> 'PRICE_HISTORY'
    or (
      mp.currency = 'USD' and mp.price = mp.price_usd
      and exists (select 1 from public.assets a where a.id = mp.asset_id and a.currency = 'USD'
        and nullif(btrim(a.yahoo_symbol), '') is not null)
      and not exists (select 1 from public.market_prices verified
        where verified.asset_id = mp.asset_id and verified.source = 'PRICE_HISTORY_VERIFIED'
          and (verified.observed_at at time zone 'UTC')::date = (mp.observed_at at time zone 'UTC')::date)
    )
  );

grant select on public.eligible_market_prices to anon, authenticated, service_role;

create or replace function public.get_latest_market_prices(p_asset_ids uuid[])
returns table (asset_id uuid, price_usd numeric, observed_at timestamptz, delayed_until timestamptz, source text)
language sql stable security invoker as $$
  select distinct on (mp.asset_id) mp.asset_id, mp.price_usd, mp.observed_at, mp.delayed_until, mp.source
  from public.eligible_market_prices mp
  where mp.asset_id = any(p_asset_ids) and mp.observed_at <= now()
    and (mp.delayed_until is null or mp.delayed_until <= now())
  order by mp.asset_id, mp.observed_at desc, mp.id desc;
$$;

commit;
