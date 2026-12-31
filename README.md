# Investment Tracker · Portafolios en COP y USD

[English](README.en.md)

Investment Tracker muestra en pesos y dólares cuánto dinero aportaste y cuánto ganaste o perdiste con tus inversiones.

[Abrir demo](https://investment-tracker-xi-seven.vercel.app) · [Libro de posiciones](src/lib/calculations/position-ledger.ts) · [Rentabilidad ponderada por tiempo](src/lib/calculations/twr.ts)

**Prueba con datos ficticios.** En Windows puedes abrir [Demo.cmd](Demo.cmd) sin conectar Supabase. La aplicación normal sí utiliza Supabase para guardar operaciones.

[Trabajo con agentes](#trabajo-con-agentes) · [Demo interactiva](#demo-de-la-metodología) · [Diagramas e inventario del proyecto](docs/archify/README.md)

## Recorrido para revisar el proyecto

Si quieres explorar un portafolio completo, abre [la vista previa local](#vista-previa-local-con-datos-ficticios) y recorre **Operaciones**, **Importación** y el análisis de la cartera ficticia. La [portada pública](https://investment-tracker-xi-seven.vercel.app/) se puede visitar sin cuenta. La ruta [Operaciones](https://investment-tracker-xi-seven.vercel.app/trades) pide iniciar sesión.

```mermaid
flowchart LR
    UI["Next.js: operaciones y análisis"] --> API["Rutas HTTP y contexto de portafolio"]
    CSV["Extracto CSV"] --> Preview["Adaptación y validación por fila"]
    Preview --> API
    API --> DB["Supabase Auth y PostgreSQL"]
    DB --> Calc["Cálculos: libro de posiciones, TWR y FX"]
    Calc --> UI
```

| Decisión | Dónde verla |
| --- | --- |
| Validar CSV por fila y confirmar en lotes con éxito parcial. Una fila inválida puede quedar pendiente mientras se importan las válidas. | [Rutas de importación](src/app/api/v1/imports) · [ADR de importación](docs/adr/002-importacion.md) |
| Compartir un libro con costo promedio móvil entre las vistas de resultados. El cálculo distingue un cero conciliado de un resultado desconocido. | [Libro de posiciones](src/lib/calculations/position-ledger.ts) · [ADR del libro](docs/adr/009-libro.md) |
| Conservar la moneda original con USD como base y mostrar valores en COP. El TWR separa el efecto de los aportes de la rentabilidad. | [ADR de moneda](docs/adr/003-moneda.md) · [Cálculo de TWR](src/lib/calculations/twr.ts) |

### Pruebas y CI

```bash
pnpm lint
pnpm typecheck
pnpm test:run
```

[CI](https://github.com/HeberYesid/investment-tracker/actions/workflows/ci.yml) combina lint, tipos y cobertura Vitest con un build de producción y pruebas Playwright contra un entorno Supabase desechable. Consulta la [decisión de CI](docs/adr/012-ci.md) para ver qué valida cada grupo.

## Enfoque del proyecto

La prioridad es que la app funcione primero como **herramienta personal y privada**: importar extractos de los brókeres que uso, revisar cada portafolio y conciliar el total en COP y USD. La dirección elegida es que los movimientos se procesen y se guarden en el dispositivo, con un respaldo cifrado que se pueda restaurar sin cuenta.

**Ese modo local todavía no está implementado.** El flujo actual usa Supabase para guardar operaciones y datos de la vista previa de las importaciones. Ejecutar la app en `localhost` no evita el envío si se configura un Supabase remoto.

Más adelante, la app puede convertirse en un producto público si el uso personal demuestra que resuelve bien el problema y otras personas con varios brókeres muestran interés sostenido. Por ahora no se priorizan el registro público ni la sincronización de portafolios entre dispositivos. Consulta la [investigación de demanda y alternativas](docs/investigacion-demanda-portafolios.md).

## Getting Started

### Windows con doble clic

- **[Iniciar.cmd](Iniciar.cmd)** abre [Investment Tracker](http://127.0.0.1:3000) en tu navegador. Si ya está en marcha, reutiliza el servidor. Requiere [configurar Supabase](#environment) y usar `NEXT_PUBLIC_SITE_URL=http://127.0.0.1:3000`.
- **[Demo.cmd](Demo.cmd)** abre la [vista previa con datos ficticios](#vista-previa-local-con-datos-ficticios) sin configurar Supabase.

Al iniciar un servidor nuevo, `Iniciar.cmd` prepara una compilación de producción y la reutiliza en los siguientes arranques. La primera apertura tarda más. Si cambias el código o la configuración, detén el servidor con **Ctrl+C** y vuelve a abrirlo para recompilar. Para ver cambios mientras editas, usa `pnpm dev`.

Deja abierta la ventana del servidor mientras trabajas. Pulsa **Ctrl+C** en esa ventana para detenerlo. Ambos accesos instalan las dependencias si falta Next.js. Usan Node y pnpm del sistema o la instalación portátil en `..\investment-tracker-tools\node-v24.13.0-win-x64`.

### Desde la terminal

Usa Node.js 22.13 o superior y pnpm 11.5.2 (`package.json`). Desde la raíz, instala las dependencias del lockfile:

```bash
pnpm install --frozen-lockfile
```

Para probar el inicio de sesión y guardar datos, completa las [variables de entorno](#environment), aplica las migraciones pendientes en orden y sigue la [guía de acceso](#acceso-y-cuentas). Usa las [comprobaciones de Supabase](docs/solucion-de-problemas-local.md#antes-de-arrancar-con-supabase) para detectar un esquema incompleto antes de iniciar el servidor:

```bash
pnpm dev
```

Abre la app en [http://127.0.0.1:3000](http://127.0.0.1:3000) si usas el `NEXT_PUBLIC_SITE_URL` del ejemplo. Usa el mismo esquema, host y puerto al abrir la app y configurar sus redirecciones.

### Vista previa local con datos ficticios

```bash
pnpm dev:preview
```

Con las dependencias instaladas, el comando abre una ventana dedicada de Chrome o del Chromium de Playwright si ya está instalado. Puedes recorrer el resumen, las operaciones y sus formularios, la importación, el análisis avanzado y los miembros de una cartera ficticia de solo lectura. No requiere `.env.local`, Docker ni credenciales.

Usa la ventana que abre el comando y ciérrala para salir. En Windows, Ctrl+C desde `cmd.exe` puede dejar el terminal esperando respuesta en `Terminate batch job (Y/N)?`. La vista previa usa una copia temporal del código: reinicia el comando para ver tus cambios.

## Environment

Copy `.env.example` to `.env.local` and fill in the Supabase values:

```bash
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=
SUPABASE_SERVICE_ROLE_KEY=
NEXT_PUBLIC_SITE_URL=http://127.0.0.1:3000
```

Usa la **Publishable key** (`sb_publishable_…`) en `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` y la **Secret key** (`sb_secret_…`) en `SUPABASE_SERVICE_ROLE_KEY`. Ambas deben pertenecer al proyecto de `NEXT_PUBLIC_SUPABASE_URL`. Conserva la clave privada en `.env.local`, que Git ignora.

Si Git o Node fallan, Supabase devuelve `401` o el tablero informa que falta una función, consulta la [guía de solución de problemas](docs/solucion-de-problemas-local.md).

## Setup y entorno

- `ADMIN_CACHE_TOKEN` (server-only) autoriza a las Edge Functions a invalidar tags de Next cache vía `POST /api/v1/admin/cache/invalidate`. Generar con `openssl rand -hex 32`.
- Por cada DB, insertar en `public.sync_settings` (`EDGE_FUNCTION_BASE`, `SUPABASE_ANON_KEY`) — **no commitear valores reales**.

## Acceso y cuentas

Abre `/login` y elige la opción que corresponda.

- **Iniciar sesión**. Ingresa el correo y la contraseña de tu cuenta.
- **Crear cuenta**. En `/auth/signup`, elige una contraseña. Si Supabase exige confirmar el correo, abre el enlace en el mismo navegador. Si la confirmación está desactivada, la sesión se inicia al registrarte. Cada cuenta nueva recibe un portafolio llamado **Mi portafolio** con el rol `OWNER`.
- **Enviar enlace mágico**. Escribe tu correo y abre el enlace en el mismo navegador. El botón solo usa el correo y puede crear una cuenta si Supabase permite el registro.
- **Configurar o recuperar contraseña**. En `/auth/recovery`, solicita un enlace para una cuenta existente. Ábrelo en el mismo navegador para llegar a `/auth/recovery/update`, elige una contraseña y guárdala. Luego puedes usarla para entrar desde `/login`.

La portada `/` es pública. Si quieres comprobar que la sesión quedó iniciada, abre **Operaciones** (`/trades`). Esa página redirige a `/login` cuando falta una sesión y las API protegidas devuelven `401`.

### Configurar Supabase Auth

1. En **Authentication → Sign In / Providers → Email**, habilita el proveedor de correo. Activa **Allow new users to sign up** si quieres permitir altas desde la app y **Confirm email** si quieres exigir la confirmación del correo antes de la primera sesión. [Configuración de correo y contraseña](https://supabase.com/docs/guides/auth/passwords)
2. En **Authentication → URL Configuration**, define **Site URL** como el origen principal de la app en ese proyecto. Añade estas dos URLs de redirección para cada origen desde el que uses la app. Los ejemplos corresponden al `NEXT_PUBLIC_SITE_URL` local de arriba. [Configuración de redirecciones](https://supabase.com/docs/guides/auth/redirect-urls)

   | Flujo | URL de redirección |
   | --- | --- |
   | Confirmación de registro y enlace mágico | `http://127.0.0.1:3000/auth/callback` |
   | Recuperación de contraseña | `http://127.0.0.1:3000/auth/callback?flow=recovery` |

3. Para habilitar la recuperación, añade `AUTH_RECOVERY_SECRET` al entorno del servidor. Genera 32 bytes en hexadecimal con `openssl rand -hex 32` y usa el valor como variable privada, sin el prefijo `NEXT_PUBLIC_`.
4. Usa las plantillas estándar de confirmación, enlace mágico y recuperación con `{{ .ConfirmationURL }}`. Para la recuperación, verifica que el enlace termine llevando a la app con `flow=recovery` en la URL del callback. Si el correo no llega, comprueba el destinatario y la configuración de correo de Supabase. El SMTP integrado restringe el envío a miembros autorizados del equipo. Para enviar a otros destinatarios, configura SMTP propio. [Plantillas de correo](https://supabase.com/docs/guides/auth/auth-email-templates) · [SMTP de Supabase Auth](https://supabase.com/docs/guides/auth/auth-smtp)

### Sharing a portfolio

Every authenticated user gets a default portfolio with the `OWNER` role on signup. Portfolio sharing lives at `/settings/members` (OWNER-only) and exposes three roles:

- **OWNER** — full access. Can manage members, change roles, and remove other OWNERs (but never the last one).
- **EDITOR** — can create, edit, import, and delete trades. Cannot manage members.
- **VIEWER** — read-only on dashboard, trades, and assets. The "Nueva operación" / "Importar" actions are hidden, and any direct write to the API returns `403 FORBIDDEN` with `errors.writeAccessDenied`.

The UI calls `getCurrentPortfolio()` server-side; the role is then passed to client components as `canWrite`. Server-side pages and Route Handlers re-check the role independently — the client-side hiding is convenience, not security.

## Scripts

```bash
pnpm dev
pnpm lint
pnpm test:run
pnpm test:e2e
pnpm build
```

## Mapa del código

- **Entrada y sesión:** [`src/app/`](src/app/) contiene las páginas, el callback de autenticación y las rutas HTTP. Empieza por la [portada](src/app/page.tsx) y sigue con la [resolución de sesión y portafolio](src/lib/supabase/auth.ts).
- **Importación:** la [vista de importación](src/features/imports/import-page-client.tsx) envía el extracto a la [ruta de previsualización](src/app/api/v1/imports/csv/preview/route.ts). Los [parsers por bróker](src/lib/csv/parsers/) normalizan las filas. Tras revisar observaciones y resolver referencias ambiguas, la persona confirma las filas seleccionadas en la [ruta de confirmación](src/app/api/v1/imports/csv/commit/route.ts) y puede consultar el historial.
- **Tablero:** el [cargador](src/lib/dashboard/loader.ts) obtiene operaciones y cotizaciones; los [cálculos](src/lib/calculations/) generan posiciones, valoración, evolución y rentabilidad; la [vista](src/features/dashboard/dashboard-view.tsx) presenta los resultados. Las [Edge Functions](supabase/functions/) actualizan precios y divisas sin cambiar las operaciones originales.

Consulta la [arquitectura](docs/architecture.md) para el flujo de datos y las [migraciones](supabase/migrations/) para el esquema y los permisos. Antes de aplicar migraciones o habilitar la sincronización, confirma el entorno de destino y las credenciales.

## Database

The foundation schema lives in `supabase/migrations/0001_foundation.sql`.

It creates the core investment tables, enables RLS on every public table, and seeds the four supported brokers:

- eToro, USD.
- XTB, USD.
- Trii, COP.
- eTrading Bancolombia, COP.

Additional migrations add auth (`0003_auth_and_permissions.sql`) and the market-data infrastructure (`0004_market_data_sync.sql`): the S&P 500 benchmark asset, the `market_sync_runs` table, the `enqueue_sync_run` function, and the `pg_cron` schedules that drive the Edge Functions.

The migration smoke test uses PGlite to apply the schema DDL in memory and validate public tables, RLS, broker seeds, and the market-data tables.

## Sincronización de precios y FX

Phase 5 wires up two free providers behind adapter interfaces:

- **Yahoo Finance** (`https://query1.finance.yahoo.com/v8/finance/chart/{symbol}`) for delayed quotes and the S&P 500 benchmark series. No API key. CORS-restricted, so the call lives inside a Supabase Edge Function.
- **open.er-api.com** (`https://open.er-api.com/v6/latest/USD`) for the USD/COP rate. No API key.
- **Yahoo Finance** es la única fuente para las nuevas cotizaciones automáticas. Si falla, se conserva la cotización anterior y se indica su antigüedad cuando corresponde. No se restringen las fuentes históricas de `market_prices`.
- `GET /api/v1/market-data/sync-status` requiere sesión y devuelve fechas de corrida, motivo y contador agregado para las posiciones abiertas del portafolio activo. El aviso del dashboard usa esos datos cuando están disponibles; no muestra errores crudos.

The providers sit behind `src/lib/market-data/{yahoo,open-er-api,config,types}.ts` and the dashboard / trade form read from the cached `market_prices` and `fx_rates` tables — they never call the providers on the read path. The benchmark chart overlays a normalized S&P 500 series on the portfolio evolution chart, and the trade form pre-fills `fx_rate_to_usd` with the latest USD→COP rate when the user picks COP.

### Cadence

- **Market prices** (`sync-prices-30m`): every 30 minutes via `pg_cron`.
- **FX rates** (`sync-fx-rates-daily`): daily at 06:00 UTC via `pg_cron`.

### Monthly cost estimate

With the 30-minute cadence and a single global batch, the Edge Functions run ~1,500 times/month for prices and once/day for FX. Add a small buffer for the on-demand admin trigger and we land around **~43,000 invocations / month**, well under the Supabase Free limit of 500,000. No external paid service is involved.

### Disabling the crons

To pause automated syncs (e.g. during maintenance), unschedule the jobs from `psql`:

```sql
select cron.unschedule('sync-prices-30m');
select cron.unschedule('sync-fx-rates-daily');
```

The functions and tables stay in place — they are inert without the crons. The `Sincronizar ahora` button in `BenchmarkChart` (dev-only, gated by `NODE_ENV !== 'production'`) still triggers a one-off run via `POST /api/v1/admin/sync/run`.

### Fallback if `pg_cron` is not enabled

On Supabase Free, `pg_cron` is available out of the box. If you ever run on a project without it, deploy a GitHub Actions workflow on a schedule that calls the Edge Function URL with the service-role bearer. The schedule can match the same cadence; the only thing that changes is the trigger.

### Required sync settings (per environment)

The `enqueue_sync_run` function reads the Edge Function base URL and the anon (publishable) key from `public.sync_settings`. Insert both rows once per database (do **not** commit real values):

```sql
insert into public.sync_settings (key, value) values
  ('EDGE_FUNCTION_BASE', 'https://<project-ref>.supabase.co'),
  ('SUPABASE_ANON_KEY', '<anon/publishable key from Supabase dashboard>');
```

Replace `<project-ref>` with your Supabase project reference and `<anon/publishable key>` with the project's anon key (the same value as `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`). Supabase Edge Functions require a Bearer JWT in the `Authorization` header; the anon key is safe to store here because it is already public. The service role key is never stored in the database — Supabase injects it into the Edge Functions automatically via `SUPABASE_SERVICE_ROLE_KEY`.

## Cost Guardrails

The project is designed to run at USD 0 monthly operating cost for MVP and early usage.

- Use Vercel Hobby for hosting.
- Use Supabase Free for Postgres, Auth, Storage, and Edge Functions.
- Keep CSV processing in memory and do not store original CSV files by default.
- Keep external providers behind adapters so paid replacements are optional.
- Use delayed/free market data only in V2.
- Avoid paid cron, queue, analytics, email, and notification services.

## Phase Status

La interfaz se mantiene únicamente en español.

- Phase 0: foundation complete.
- Phase 1: trades MVP complete.
- Phase 2: CSV import MVP complete.
- Phase 3: dashboard MVP complete.
- Phase 4: auth and permissions complete (OWNER-only; members UI deferred to 4.1).
- Phase 4.1: member management + role-aware UI complete (`/settings/members`, VIEWER read-only banner, API `403 FORBIDDEN` envelope).
- Phase 5: market data and FX complete.
- Fase 6: [resumen mensual del portafolio](docs/phases/06-alerts-summary.md). Las alertas quedaron fuera del alcance; consulta el [catálogo](feature_list.json) para ver el estado.

## Notes

- ESLint requiere `@eslint/eslintrc` resuelto por pnpm store; si rompe tras cambios de deps, correr `pnpm install` antes de `pnpm lint`.

## Trabajo con agentes

[Demo interactiva](#demo-de-la-metodología) · [Guía por rol](docs/guia-agentes.md) · [Modelo de revisión](docs/revision-agentes.md)

### Inicio de sesión

1. Ejecuta `node init-quick.mjs` una sola vez en el primer turno. Reutiliza el resultado al retomar, compactar contexto o usar OpenCode. Si falla, resuelve el error o repórtalo antes de avanzar. Ante un fallo de verificación, lee solo las líneas `[FAIL]` y su detalle. No repitas el comando sin cambiar algo.
2. Revisa el estado de Git y conserva los cambios ajenos. Antes de modificar código, ejecuta `pnpm test:run` una vez y reporta fallos previos antes de editar. Para consultas o cambios exclusivamente documentales, no ejecutes `init-full.mjs`.
3. Identifica la tarea asignada en el [catálogo](feature_list.json), fuente oficial de alcance, aceptación y estado. Para retomar, consulta `progress/impl_<name>.md` y las tareas pendientes de su especificación. Si falta contexto, empieza por entradas activas o bloqueadas. Usa [el índice](progress/current.md) para navegar y [el historial](progress/history.md) solo para antecedentes.

### Alcance y permisos

- Para trabajo nuevo, elige la [ruta según riesgo e incertidumbre](docs/agentic-engineering-loop.md#selección-de-ruta). Define resultado y evidencia. Antes de cambiar el arnés o la configuración, revisa las instrucciones y herramientas disponibles.
- Una funcionalidad por sesión y carpeta de trabajo. Para cambios independientes usa ramas, worktrees y sesiones separados. Acuerda el orden si comparten migraciones, contratos cambiantes o decisiones pendientes. Conserva las aprobaciones, estados y notas de otras tareas al integrar.
- Antes de implementar consulta [arquitectura](docs/architecture.md), [convenciones](docs/conventions.md) y las reglas de la capa afectada. Lee la guía pertinente en `node_modules/next/dist/docs/` antes de escribir código y evita las API que Next.js marca como obsoletas.

| Cambio | Reglas |
| --- | --- |
| Páginas, layouts y rutas HTTP | [Aplicación](src/app/AGENTS.md) |
| Datos, cálculos, validación e idiomas | [Lógica](src/lib/AGENTS.md) |
| Migraciones y funciones de Supabase | [Supabase](supabase/AGENTS.md) |
| Pruebas unitarias o de extremo a extremo | [Pruebas](tests/AGENTS.md) |
| Consultas sobre CLI o Chrome DevTools MCP | [Herramientas](docs/herramientas/AGENTS.md) |

### Desarrollo con especificación

Para trabajo de más de una sesión, usa OpenSpec primero (`openspec-propose`). Lee [las reglas de especificación](docs/specs.md) antes de trabajar en un cambio con `sdd: true` o redactar una especificación. Retoma la etapa vigente sin reiniciar el flujo.

1. En `pending`, el coordinador delega en `spec-author` la creación de `openspec/changes/<name>/`. Registra requisitos R1, R2… en `proposal.md`, contexto, decisión, alternativas y consecuencias en `design.md`, y pasos en `tasks.md`. Consulta también `openspec/changes/archive/`. Las decisiones transversales van en arquitectura y pueden enlazar un [ADR](docs/adr/README.md).
2. En `spec_ready`, espera aprobación humana. Solo después el coordinador cambia a `in_progress` y delega en `implementer`.
3. El implementador reproduce el fallo, implementa y verifica cada tarea. Marca las completadas y enlaza cada requisito con una prueba en la nota de implementación.
4. El revisor independiente comprueba tareas y trazabilidad. Si rechaza el cambio, corrige y solicita otra revisión. Ninguna ruta omite los controles aplicables.

### Cierre de sesión

El revisor, o quien cierra si no se exige revisión, ejecuta `node init-full.mjs`. El coordinador comprueba que la evidencia corresponde a la misma versión sin repetir la suite por separado. Si falla, falta evidencia o cambian los archivos verificados, no cierres hasta obtener un resultado válido. Aplica también la [verificación por nivel](docs/verification.md) y los [criterios de cierre](CHECKPOINTS.md).

- **Completada.** Con controles y revisión aprobados, marca solo la tarea asignada como `done`. Añade un resumen con enlaces al final del historial sin reescribir entradas previas.
- **Pendiente.** En «Para retomar» registra lo verificado, el bloqueo, la siguiente acción y si requiere autorización. Enlaza la evidencia sin duplicar el estado del catálogo. Un ajuste pequeño resuelto en la sesión no necesita nota propia.

### Demo de la metodología

Abre [demo-agentes.html](docs/demo-agentes.html) en un navegador desde tu copia local. Elige si procede avanzar en cada escenario. Los ejemplos usan datos ficticios y no modifican el catálogo. Ejecuta `node --test scripts/catalog.test.mjs scripts/harness.test.mjs` para contrastar los casos automáticos con las herramientas del repositorio.
