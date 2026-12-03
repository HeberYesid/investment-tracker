begin;

alter table public.market_prices
  add column if not exists history_evidence text,
  add column if not exists history_fx_rate_id uuid references public.fx_rates(id);

do $$ begin
  if not exists (select 1 from pg_constraint where conrelid = 'public.market_prices'::regclass and conname = 'market_prices_history_evidence_check') then
    alter table public.market_prices add constraint market_prices_history_evidence_check check (
      history_evidence is null or (
        btrim(history_evidence) <> '' and price > 0 and price < 'Infinity'::numeric
        and price_usd > 0 and price_usd < 'Infinity'::numeric
        and ((source in ('PRICE_HISTORY', 'PRICE_HISTORY_VERIFIED', 'BENCHMARK_HISTORY') and currency = 'USD' and price_usd = price and history_fx_rate_id is null)
          or (source in ('PRICE_HISTORY', 'PRICE_HISTORY_VERIFIED') and currency = 'COP' and history_fx_rate_id is not null))
      )
    );
  end if;
end $$;

create unique index if not exists market_prices_verified_history_idx
  on public.market_prices (source, asset_id, observed_at)
  where history_evidence is not null and source in ('PRICE_HISTORY', 'BENCHMARK_HISTORY');

-- El COP de 0017 queda intacto, pero no reserva el día sin evidencia de su FX.
create unique index if not exists market_prices_eligible_verified_asset_day_idx
  on public.market_prices (asset_id, ((observed_at at time zone 'UTC')::date))
  where source = 'PRICE_HISTORY_VERIFIED' and (
    currency = 'USD' or (currency = 'COP' and history_evidence is not null and history_fx_rate_id is not null)
  );
drop index if exists public.market_prices_verified_asset_day_idx;

create or replace view public.eligible_market_prices with (security_invoker = true) as
select mp.*
from public.market_prices mp
where mp.price_usd > 0 and mp.price_usd < 'Infinity'::numeric
  and (mp.source not in ('PRICE_HISTORY', 'BENCHMARK_HISTORY') or mp.history_evidence is not null)
  and (mp.source <> 'PRICE_HISTORY_VERIFIED' or mp.currency = 'USD'
    or (mp.currency = 'COP' and mp.history_evidence is not null and mp.history_fx_rate_id is not null))
  and (mp.source <> 'PRICE_HISTORY' or not exists (
    select 1 from public.market_prices verified
    where verified.asset_id = mp.asset_id and verified.source = 'PRICE_HISTORY_VERIFIED'
      and (verified.currency = 'USD' or (verified.currency = 'COP'
        and verified.history_evidence is not null and verified.history_fx_rate_id is not null))
      and (verified.observed_at at time zone 'UTC')::date = (mp.observed_at at time zone 'UTC')::date
  ));

-- Conserva la clave diaria y el contrato que usa el sincronizador de main.
create or replace function public.insert_verified_price_history(p_asset_id uuid, p_symbol text, p_points jsonb)
returns jsonb language sql volatile security invoker
set search_path = pg_catalog, pg_temp set timezone = 'UTC'
as $$
  with points as (
    select p.*, p."observedAt"::date as utc_day
    from jsonb_to_recordset(p_points) as p("observedAt" timestamptz, price numeric, currency text)
  ), normalized as (
    select p.*, fx.id as fx_id, case when p.currency = 'USD' then p.price
      when fx.from_currency = 'COP' then p.price * fx.rate else p.price / fx.rate end as price_usd
    from points p
    join public.assets a on a.id = p_asset_id and nullif(btrim(a.yahoo_symbol), '') = p_symbol
      and a.currency = p.currency and a.ticker <> '^GSPC' and p_symbol <> '^GSPC'
    left join lateral (
      select f.id, f.from_currency, f.rate from public.fx_rates f
      where p.currency = 'COP' and (f.from_currency, f.to_currency) in (('COP', 'USD'), ('USD', 'COP'))
        and f.observed_at >= p.utc_day::timestamptz and f.observed_at <= p."observedAt"
        and f.rate > 0 and f.rate < 'Infinity'::numeric and btrim(f.source) <> ''
      order by (f.from_currency = 'COP') desc, f.observed_at desc, f.id desc limit 1
    ) fx on true
    where p.currency in ('USD', 'COP') and p.price > 0 and p.price < 1000000000000
      and p."observedAt" < date_trunc('day', now()) and isfinite(p."observedAt")
  ), eligible as (
    select * from normalized where round(price_usd, 8) between 0.00000001 and 999999999999.99999999
      and round(price, 8) between 0.00000001 and 999999999999.99999999
  ), inserted as (
    insert into public.market_prices (asset_id, price, currency, price_usd, source, observed_at, history_evidence, history_fx_rate_id)
    select distinct on (utc_day) p_asset_id, price, currency, price_usd, 'PRICE_HISTORY_VERIFIED', "observedAt",
      'Yahoo Finance chart: ' || p_symbol, fx_id
    from eligible order by utc_day, "observedAt" desc, price desc
    on conflict (asset_id, ((observed_at at time zone 'UTC')::date)) where source = 'PRICE_HISTORY_VERIFIED' and (
      currency = 'USD' or (currency = 'COP' and history_evidence is not null and history_fx_rate_id is not null)
    )
    do nothing returning id
  )
  select jsonb_build_object('inserted', (select count(*) from inserted),
    'rejected', (select count(*) from points) - (select count(*) from eligible));
$$;

create or replace function public.save_verified_price_history(
  p_asset_id uuid, p_source text, p_currency text, p_symbol text, p_points jsonb
)
returns jsonb language plpgsql volatile security invoker
set search_path = pg_catalog, pg_temp set timezone = 'UTC'
as $$
declare
  v_inserted integer;
  v_missing jsonb;
  v_invalid integer;
begin
  if p_source is null or p_source not in ('PRICE_HISTORY', 'BENCHMARK_HISTORY')
     or p_currency is null or p_currency not in ('USD', 'COP')
     or (p_source = 'BENCHMARK_HISTORY' and p_currency <> 'USD')
     or nullif(btrim(p_symbol), '') is null or jsonb_typeof(p_points) is distinct from 'array' then
    raise exception using errcode = '22023', message = 'invalid_verified_price_history';
  end if;

  if p_source = 'BENCHMARK_HISTORY' then
    -- El backfill del benchmark sigue dando prioridad a una cotización del mismo día.
    perform pg_advisory_xact_lock(hashtextextended('benchmark-history:' || p_asset_id::text, 0));
  end if;

  with points as (
    select distinct on (case when p_source = 'BENCHMARK_HISTORY' then date_trunc('day', p."observedAt") else p."observedAt" end)
      p."observedAt" as observed_at, p.price
    from jsonb_to_recordset(p_points) as p("observedAt" timestamptz, price numeric)
    where isfinite(p."observedAt") and p."observedAt" < date_trunc('day', now())
      and p.price > 0 and p.price < 'Infinity'::numeric
    order by case when p_source = 'BENCHMARK_HISTORY' then date_trunc('day', p."observedAt") else p."observedAt" end,
      p."observedAt" desc, p.price desc
  ), pending as (
    select p.* from points as p where not exists (
      select 1 from public.market_prices as mp where mp.asset_id = p_asset_id
        and (mp.source not in ('PRICE_HISTORY', 'BENCHMARK_HISTORY') or mp.history_evidence is not null)
        and ((p_source = 'PRICE_HISTORY' and mp.source = p_source and mp.observed_at = p.observed_at)
          or (p_source = 'BENCHMARK_HISTORY' and mp.source = 'BENCHMARK_HISTORY' and mp.observed_at >= date_trunc('day', p.observed_at)
            and mp.observed_at < date_trunc('day', p.observed_at) + interval '1 day'))
    )
  ), normalized as materialized (
    select p.*, fx.id as fx_id, case when p_currency = 'USD' then p.price
      when fx.from_currency = 'COP' then p.price * fx.rate else p.price / fx.rate end as price_usd
    from pending as p
    left join lateral (
      select f.id, f.from_currency, f.rate from public.fx_rates as f
      where p_currency = 'COP' and (f.from_currency, f.to_currency) in (('COP', 'USD'), ('USD', 'COP'))
        and f.observed_at >= date_trunc('day', p.observed_at) and f.observed_at <= p.observed_at
        and f.rate > 0 and f.rate < 'Infinity'::numeric and btrim(f.source) <> ''
      order by (f.from_currency = 'COP') desc, f.observed_at desc, f.id desc limit 1
    ) as fx on true
  ), inserted as (
    insert into public.market_prices (asset_id, source, observed_at, price, currency, price_usd,
        history_evidence, history_fx_rate_id)
    select p_asset_id, p_source, n.observed_at, n.price, p_currency, n.price_usd,
      'Yahoo Finance chart: ' || p_symbol, n.fx_id from normalized as n
    where round(n.price, 8) > 0 and round(n.price, 8) < 1000000000000
      and round(n.price_usd, 8) > 0 and round(n.price_usd, 8) < 1000000000000
    on conflict (source, asset_id, observed_at)
      where history_evidence is not null and source in ('PRICE_HISTORY', 'BENCHMARK_HISTORY') do nothing
    returning id
  )
  select (select count(*) from inserted), coalesce((select jsonb_agg(observed_at order by observed_at)
    from normalized where price_usd is null), '[]'::jsonb),
    (select count(*) from normalized where price_usd is not null and not (
      round(price, 8) > 0 and round(price, 8) < 1000000000000
      and round(price_usd, 8) > 0 and round(price_usd, 8) < 1000000000000))
    into v_inserted, v_missing, v_invalid;

  return jsonb_build_object('inserted', v_inserted, 'skipped', jsonb_array_length(p_points) - v_inserted,
    'missing_fx', v_missing, 'invalid_values', v_invalid);
end;
$$;

revoke all on function public.save_verified_price_history(uuid, text, text, text, jsonb) from public, anon, authenticated, service_role;
grant execute on function public.save_verified_price_history(uuid, text, text, text, jsonb) to service_role;

commit;
