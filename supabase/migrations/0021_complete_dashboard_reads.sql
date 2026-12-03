begin;

create or replace function public.read_dashboard_trades(p_portfolio_id uuid)
returns jsonb language sql stable security invoker
set search_path = pg_catalog, pg_temp
as $$
  select jsonb_build_object('count', count(*), 'rows', coalesce(jsonb_agg(
    jsonb_build_object('id', t.id, 'asset_id', t.asset_id, 'broker_id', t.broker_id,
      'trade_type', t.trade_type, 'trade_date', t.trade_date, 'quantity', t.quantity::text,
      'price_usd', t.price_usd::text, 'commission_usd', t.commission_usd::text,
      'total_invested_usd', t.total_invested_usd::text, 'deleted_at', t.deleted_at,
      'assets', case when a.id is not null then jsonb_build_object('ticker', a.ticker, 'name', a.name,
        'sector', a.sector, 'country', a.country, 'exchange', a.exchange, 'currency', a.currency,
        'yahoo_symbol', a.yahoo_symbol) end,
      'brokers', case when b.id is not null then jsonb_build_object('code', b.code, 'name', b.name) end)
    order by t.trade_date, t.id), '[]'::jsonb))
  from public.trades as t
  left join public.assets as a on a.id = t.asset_id
  left join public.brokers as b on b.id = t.broker_id
  where t.portfolio_id = p_portfolio_id and t.deleted_at is null;
$$;

create or replace function public.read_dashboard_price_history(
  p_asset_ids uuid[], p_from timestamptz, p_to timestamptz
)
returns jsonb language sql stable security invoker
set search_path = pg_catalog, pg_temp
set timezone = 'UTC'
as $$
  select jsonb_build_object('count', count(*), 'rows', coalesce(jsonb_agg(
    jsonb_build_object('id', mp.id, 'asset_id', mp.asset_id, 'price_usd', mp.price_usd::text,
      'observed_at', mp.observed_at) order by mp.observed_at, mp.id), '[]'::jsonb))
  from public.eligible_market_prices as mp
  where mp.asset_id = any(p_asset_ids) and mp.source in ('PRICE_HISTORY', 'PRICE_HISTORY_VERIFIED')
    and mp.observed_at >= p_from and mp.observed_at < p_to;
$$;

create or replace function public.read_dashboard_latest_prices(p_asset_ids uuid[])
returns jsonb language sql stable security invoker
set search_path = pg_catalog, pg_temp
as $$
  select jsonb_build_object('count', count(*), 'rows', coalesce(jsonb_agg(
    to_jsonb(mp) || jsonb_build_object('price_usd', mp.price_usd::text) order by mp.asset_id), '[]'::jsonb))
  from public.get_latest_market_prices(p_asset_ids) as mp;
$$;

revoke all on function public.read_dashboard_trades(uuid),
  public.read_dashboard_price_history(uuid[], timestamptz, timestamptz),
  public.read_dashboard_latest_prices(uuid[]) from public, anon, authenticated, service_role;
grant execute on function public.read_dashboard_trades(uuid) to authenticated, service_role;
grant execute on function public.read_dashboard_price_history(uuid[], timestamptz, timestamptz),
  public.read_dashboard_latest_prices(uuid[]) to service_role;

commit;
