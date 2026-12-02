create table if not exists public.monthly_cop_prices (
  asset_id uuid not null references public.assets(id) on delete cascade,
  yahoo_symbol text not null check (btrim(yahoo_symbol) <> ''),
  quote_date date not null check (isfinite(quote_date)),
  price_cop numeric not null check (price_cop > 0 and price_cop < 'Infinity'::numeric),
  trm numeric not null check (trm > 0 and trm < 'Infinity'::numeric),
  trm_valid_from date not null check (isfinite(trm_valid_from)),
  trm_valid_to date not null check (isfinite(trm_valid_to)),
  -- Redondear en unidades de 10^-8 sin redondeo intermedio de la división.
  price_usd numeric(20, 8) generated always as (
    div(price_cop * 200000000 + trm, nullif(2 * trm, 0)) * 0.00000001
  ) stored not null check (price_usd > 0 and price_usd < 'Infinity'::numeric),
  check (quote_date between trm_valid_from and trm_valid_to),
  primary key (asset_id, yahoo_symbol, quote_date)
);

alter table public.monthly_cop_prices enable row level security;

revoke all on public.monthly_cop_prices from public, anon, authenticated, service_role;
grant select on public.monthly_cop_prices to authenticated, service_role;
grant insert on public.monthly_cop_prices to service_role;

drop policy if exists "read verified COP prices" on public.monthly_cop_prices;
create policy "read verified COP prices" on public.monthly_cop_prices
  for select to authenticated, service_role using (true);

drop policy if exists "sync verified COP prices" on public.monthly_cop_prices;
create policy "sync verified COP prices" on public.monthly_cop_prices
  for insert to service_role with check (true);
