-- Cargar primero en la misma sesión una tabla temporal history_manifest con:
-- id uuid, asset_id uuid, symbol text, observed_at timestamptz, currency text,
-- price numeric, fx_id uuid, evidence text. Una fila por ID/punto acreditado.
-- Ejecutar con psql -v apply=false para diagnosticar o -v apply=true para recuperar.
\set ON_ERROR_STOP on
begin;
set local timezone = 'UTC';
\if :apply
  lock table public.market_prices in share row exclusive mode;
\endif

create temporary table history_recovery on commit drop as
select m.id, m.asset_id, m.observed_at, m.fx_id, m.evidence, p.source,
  normalized.price, normalized.price_usd, case
  when p.id is null or p.asset_id is distinct from m.asset_id or p.observed_at is distinct from m.observed_at
    or nullif(btrim(m.symbol), '') is null
    or a.yahoo_symbol is distinct from m.symbol or nullif(btrim(m.evidence), '') is null
    or p.source not in ('PRICE_HISTORY', 'PRICE_HISTORY_VERIFIED', 'BENCHMARK_HISTORY')
    or (m.currency = 'USD' and m.fx_id is not null)
    or (p.source = 'PRICE_HISTORY_VERIFIED' and (p.currency <> 'COP' or m.currency is distinct from 'COP'))
    or (normalized.price between 0.00000001 and 999999999999.99999999) is not true
    or (normalized.price_usd between 0.00000001 and 999999999999.99999999) is not true
    or count(*) over (partition by m.id) <> 1
    or count(*) over (partition by p.source, m.asset_id,
      case when p.source = 'PRICE_HISTORY_VERIFIED' then date_trunc('day', m.observed_at) else m.observed_at end) <> 1 then 'dudoso'
  when v.id is not null then case
    when v.observed_at = m.observed_at and v.currency = m.currency
      and v.price = normalized.price and v.price_usd = normalized.price_usd
      and v.history_fx_rate_id is not distinct from m.fx_id then 'verificado'
    else 'dudoso' end
  when m.currency = 'USD' and m.fx_id is null and p.currency = 'USD'
    and p.price = normalized.price and p.price_usd = normalized.price_usd then 'rehabilitable'
  when p.source in ('PRICE_HISTORY', 'PRICE_HISTORY_VERIFIED') and m.currency = 'COP' then 'reemplazable'
  else 'dudoso' end as classification
from pg_temp.history_manifest m
left join public.market_prices p on p.id = m.id
left join public.market_prices v on v.source = p.source and v.asset_id = m.asset_id and (
  (p.source <> 'PRICE_HISTORY_VERIFIED' and v.observed_at = m.observed_at and v.history_evidence is not null)
  or (p.source = 'PRICE_HISTORY_VERIFIED' and (v.observed_at at time zone 'UTC')::date = (m.observed_at at time zone 'UTC')::date
    and (v.currency = 'USD' or (v.currency = 'COP' and v.history_evidence is not null and v.history_fx_rate_id is not null)))
)
left join public.assets a on a.id = p.asset_id
left join public.fx_rates f on f.id = m.fx_id
  and f.rate > 0 and f.rate < 'Infinity'::numeric and btrim(f.source) <> ''
  and (f.from_currency, f.to_currency) in (('COP', 'USD'), ('USD', 'COP'))
  and f.observed_at >= date_trunc('day', m.observed_at) and f.observed_at <= m.observed_at
cross join lateral (
  select round(m.price, 8) as price, round(case
    when m.currency = 'USD' then m.price
    when m.currency = 'COP' and f.from_currency = 'COP' then m.price * f.rate
    when m.currency = 'COP' then m.price / nullif(f.rate, 0)
  end, 8) as price_usd
) normalized;

select id, classification, evidence from history_recovery order by id;

\if :apply
  update public.market_prices as p set history_evidence = r.evidence
  from history_recovery as r where r.classification = 'rehabilitable' and p.id = r.id
    and p.history_evidence is null and p.asset_id = r.asset_id and p.observed_at = r.observed_at
    and p.source = r.source and p.currency = 'USD' and p.price = r.price and p.price_usd = r.price;

  insert into public.market_prices (asset_id, source, observed_at, price, currency, price_usd, history_evidence, history_fx_rate_id)
  select asset_id, source, observed_at, price, 'COP', price_usd, evidence, fx_id from history_recovery
  where classification = 'reemplazable'
  on conflict do nothing;
  commit;
\else
  rollback;
\endif
