# Inventario técnico

Revisión `d8c8131`. [Volver a la guía visual](README.md). Los enlaces abren la implementación. Los métodos son los exportados explícitamente por cada manejador.

## Páginas

- [`/auth/error`](../../src/app/auth/error/page.tsx)
- [`/auth/recovery`](../../src/app/auth/recovery/page.tsx)
- [`/auth/recovery/update`](../../src/app/auth/recovery/update/page.tsx)
- [`/auth/signup`](../../src/app/auth/signup/page.tsx)
- [`/avanzado`](../../src/app/avanzado/page.tsx)
- [`/import`](../../src/app/import/page.tsx)
- [`/login`](../../src/app/login/page.tsx)
- [`/`](../../src/app/page.tsx)
- [`/settings/members`](../../src/app/settings/members/page.tsx)
- [`/trades/[id]/edit`](../../src/app/trades/%5Bid%5D/edit/page.tsx)
- [`/trades/new`](../../src/app/trades/new/page.tsx)
- [`/trades`](../../src/app/trades/page.tsx)

## Rutas HTTP

- [`POST /api/v1/admin/cache/invalidate`](../../src/app/api/v1/admin/cache/invalidate/route.ts)
- [`POST /api/v1/admin/sync/benchmark-backfill`](../../src/app/api/v1/admin/sync/benchmark-backfill/route.ts)
- [`POST /api/v1/admin/sync/run`](../../src/app/api/v1/admin/sync/run/route.ts)
- [`GET /api/v1/assets/references`](../../src/app/api/v1/assets/references/route.ts)
- [`POST /api/v1/auth/recovery`](../../src/app/api/v1/auth/recovery/route.ts)
- [`POST /api/v1/auth/recovery/update`](../../src/app/api/v1/auth/recovery/update/route.ts)
- [`POST /api/v1/auth/signin`](../../src/app/api/v1/auth/signin/route.ts)
- [`POST /api/v1/auth/signout`](../../src/app/api/v1/auth/signout/route.ts)
- [`POST /api/v1/auth/signup`](../../src/app/api/v1/auth/signup/route.ts)
- [`GET /api/v1/dashboard/aggregate`](../../src/app/api/v1/dashboard/aggregate/route.ts)
- [`GET /api/v1/dashboard/distribution`](../../src/app/api/v1/dashboard/distribution/route.ts)
- [`GET /api/v1/dashboard/evolution`](../../src/app/api/v1/dashboard/evolution/route.ts)
- [`GET /api/v1/dashboard/returns`](../../src/app/api/v1/dashboard/returns/route.ts)
- [`GET /api/v1/dashboard/snapshot`](../../src/app/api/v1/dashboard/snapshot/route.ts)
- [`GET /api/v1/dashboard/summary`](../../src/app/api/v1/dashboard/summary/route.ts)
- [`GET /api/v1/fx/latest`](../../src/app/api/v1/fx/latest/route.ts)
- [`GET /api/v1/health`](../../src/app/api/v1/health/route.ts)
- [`GET DELETE /api/v1/imports/[id]`](../../src/app/api/v1/imports/%5Bid%5D/route.ts)
- [`POST /api/v1/imports/csv/commit`](../../src/app/api/v1/imports/csv/commit/route.ts)
- [`POST /api/v1/imports/csv/preview`](../../src/app/api/v1/imports/csv/preview/route.ts)
- [`GET /api/v1/imports/history`](../../src/app/api/v1/imports/history/route.ts)
- [`GET /api/v1/market-data/sync-status`](../../src/app/api/v1/market-data/sync-status/route.ts)
- [`POST /api/v1/portfolio/active`](../../src/app/api/v1/portfolio/active/route.ts)
- [`PATCH DELETE /api/v1/portfolio/members/[id]`](../../src/app/api/v1/portfolio/members/%5Bid%5D/route.ts)
- [`GET POST /api/v1/portfolio/members`](../../src/app/api/v1/portfolio/members/route.ts)
- [`PATCH DELETE /api/v1/trades/[id]`](../../src/app/api/v1/trades/%5Bid%5D/route.ts)
- [`POST /api/v1/trades/bulk-delete`](../../src/app/api/v1/trades/bulk-delete/route.ts)
- [`GET POST /api/v1/trades`](../../src/app/api/v1/trades/route.ts)
- [`GET /auth/callback`](../../src/app/auth/callback/route.ts)

## Funciones de Supabase

- [`/sync-asset-prices-history`](../../supabase/functions/sync-asset-prices-history/index.ts)
- [`/sync-fx-rates`](../../supabase/functions/sync-fx-rates/index.ts)
- [`/sync-prices`](../../supabase/functions/sync-prices/index.ts)

## Tablas públicas por migración de origen

Se enumeran las declaraciones CREATE TABLE de las migraciones versionadas. Para conocer las políticas y columnas vigentes hay que aplicar también las migraciones posteriores.

- [`profiles`](../../supabase/migrations/0001_foundation.sql)
- [`portfolios`](../../supabase/migrations/0001_foundation.sql)
- [`portfolio_members`](../../supabase/migrations/0001_foundation.sql)
- [`brokers`](../../supabase/migrations/0001_foundation.sql)
- [`assets`](../../supabase/migrations/0001_foundation.sql)
- [`csv_imports`](../../supabase/migrations/0001_foundation.sql)
- [`trades`](../../supabase/migrations/0001_foundation.sql)
- [`csv_import_rows`](../../supabase/migrations/0001_foundation.sql)
- [`market_prices`](../../supabase/migrations/0001_foundation.sql)
- [`fx_rates`](../../supabase/migrations/0001_foundation.sql)
- [`portfolio_snapshots`](../../supabase/migrations/0001_foundation.sql)
- [`alerts`](../../supabase/migrations/0001_foundation.sql)
- [`alert_events`](../../supabase/migrations/0001_foundation.sql)
- [`audit_events`](../../supabase/migrations/0001_foundation.sql)
- [`market_sync_runs`](../../supabase/migrations/0004_market_data_sync.sql)
- [`sync_settings`](../../supabase/migrations/0005_sync_settings.sql)
- [`monthly_cop_prices`](../../supabase/migrations/0018_monthly_cop_prices.sql)
