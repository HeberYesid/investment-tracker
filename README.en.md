# Investment Tracker

A Next.js dashboard for consolidating broker trades and comparing portfolio values in Colombian pesos (COP) and US dollars (USD). It separates cash contributions from investment performance and tracks positions, fees and realized gains or losses.

[Español and architecture diagram](README.md#recorrido-para-revisar-el-proyecto) · [Technical architecture](docs/architecture.md) · [Architecture decisions](docs/adr/README.md)

## Try the dashboard with synthetic data

The [public homepage](https://investment-tracker-xi-seven.vercel.app/) can be viewed without an account. [Trades](https://investment-tracker-xi-seven.vercel.app/trades) redirects visitors to sign-in. Use the local preview to explore a sample dashboard, trade forms, CSV import, advanced analysis and members for a read-only sample portfolio.

Use Node.js 22.13+ and pnpm 11.5.2. From the repository root, run:

```bash
pnpm install --frozen-lockfile
pnpm dev:preview
```

The preview opens a dedicated Chrome window or uses Playwright Chromium if installed. It needs no Supabase configuration, Docker or credentials. Close the window to exit. Windows users can also open [Demo.cmd](Demo.cmd).

For sign-in and persistence, copy `.env.example` to `.env.local`, configure your own Supabase project, apply migrations in order and follow the [Supabase setup checks](docs/solucion-de-problemas-local.md#antes-de-arrancar-con-supabase). Run `pnpm dev` and open [127.0.0.1:3000](http://127.0.0.1:3000) when using the sample site URL. Store the service role key only in server-side configuration.

## What to review

| Design decision | Code and evidence |
| --- | --- |
| Normalize broker files row by row before confirming a batch. Valid rows can succeed while others stay pending. File-wide rollback and cross-file deduplication are outside the current contract. | [CSV routes](src/app/api/v1/imports) · [Import ADR](docs/adr/002-importacion.md) |
| Use one moving-average cost ledger across current P/L views and preserve the difference between zero and an unknown result. | [Position ledger](src/lib/calculations/position-ledger.ts) · [Ledger ADR and synthetic example](docs/adr/009-libro.md) |
| Store the original currency and use USD as the calculation base. Time-weighted returns separate performance from contributions. | [Currency ADR](docs/adr/003-moneda.md) · [TWR calculation](src/lib/calculations/twr.ts) |

## Tests and CI

```bash
pnpm lint
pnpm typecheck
pnpm test:run
```

[GitHub Actions](https://github.com/HeberYesid/investment-tracker/actions/workflows/ci.yml) runs lint, type checking and Vitest coverage. A second job builds for production and runs critical Playwright flows against a disposable Supabase stack. See the [CI decision record](docs/adr/012-ci.md).

## Current scope

The interface is in Spanish. The normal application saves trades and import previews in the configured Supabase instance, including when its UI runs on localhost. Device-only storage and encrypted backup are future work. Use synthetic data in the preview and review the [personal-use decision](docs/adr/013-uso-personal.md) for the current product scope.
