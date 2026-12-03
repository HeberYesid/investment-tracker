# Delta de sincronización de mercado

## MODIFIED Requirements

### Requirement: Batch price sync

The system MUST run a single global batch price sync every 30 minutes via a Supabase Edge Function `sync-prices` scheduled by `pg_cron`. The function MUST compute the set of distinct `asset_id` values whose trades (excluding soft-deleted rows) yield a current quantity `> 0`, dedupe the list, and append the S&P 500 benchmark symbol `^GSPC` (resolved via the existing `assets.yahoo_symbol` or, if no asset row exists, inserted as a virtual benchmark row keyed by a synthetic id documented in the migration).

For each symbol, the function MUST call the `MarketDataProvider` registered in `src/lib/market-data/registry.ts`, then insert one row into `public.market_prices` with `source = 'YAHOO'` (or `'BENCHMARK'` for the S&P 500), `observed_at = now()`, and `delayed_until = now() + interval '15 minutes'`. Failures on individual symbols MUST NOT abort the batch; the failed symbol is recorded in `market_sync_runs.error` as a comma-separated list.

#### Scenario: Active asset is refreshed
- **WHEN** the cron job fires and an asset currently held by any user has not been refreshed in the last 30 minutes
- **THEN** `sync-prices` calls the provider for that symbol and inserts a fresh `market_prices` row

#### Scenario: S&P 500 is refreshed alongside holdings
- **WHEN** the cron job fires
- **THEN** el lote incluye `^GSPC` aunque nadie tenga un activo estadounidense, para conservar la serie S&P 500 del snapshot existente

#### Scenario: A single symbol fails without aborting the batch
- **WHEN** Yahoo Finance returns 404 for one of the symbols in the batch
- **THEN** the function skips that symbol, records it in `market_sync_runs.error`, and continues with the remaining symbols

#### Scenario: Closed market (no fresh price)
- **WHEN** Yahoo Finance returns HTTP 200 but `meta.regularMarketPrice` is `null` (market closed, delisted)
- **THEN** the function does not insert a new row and does not record an error; the previous `market_prices` row remains the latest
