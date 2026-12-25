# Solución de problemas del entorno local

## Antes de arrancar con Supabase

1. En la raíz del repositorio, confirma las versiones con `node --version` y `pnpm --version`. Se requiere Node.js 22.13 o superior y la versión de pnpm indicada en [`package.json`](../package.json). Instala con `pnpm install --frozen-lockfile` y comprueba el entorno con `node init-quick.mjs`.
2. Completa `.env.local` a partir de [`.env.example`](../.env.example). Copia la URL, la clave pública y la clave privada del mismo proyecto. Para ver la app con datos ficticios puedes ejecutar `pnpm dev:preview` sin configurar Supabase.
3. Comprueba qué migraciones faltan en el proyecto de destino. Si usas la CLI con un proyecto vinculado, `supabase migration list --linked` muestra el historial. Si aplicaste SQL manualmente, comprueba también los objetos de la base porque el SQL Editor no registra las migraciones en el historial de la CLI. Aplica las pendientes en orden numérico.
4. Ejecuta en **SQL Editor** esta consulta de solo lectura. Cada fila comprueba un objeto o columna representativa, no toda su migración. Un `false` indica que falta ese objeto. Usa el historial para decidir qué archivos aplicar.

   ```sql
   select paso, presente
   from (values
     ('0017 vista de precios', to_regclass('public.eligible_market_prices') is not null),
     ('0018 precios mensuales COP', to_regclass('public.monthly_cop_prices') is not null),
     ('0019 autorización del despacho histórico', exists (
       select 1 from information_schema.columns
       where table_schema = 'public' and table_name = 'market_sync_runs'
         and column_name = 'dispatch_token_hash'
     )),
     ('0020 lectura de importaciones', to_regprocedure('public.read_csv_import_rows(uuid,uuid,boolean)') is not null),
     ('0021 lecturas del tablero',
       to_regprocedure('public.read_dashboard_trades(uuid)') is not null
       and to_regprocedure('public.read_dashboard_price_history(uuid[],timestamptz,timestamptz)') is not null
       and to_regprocedure('public.read_dashboard_latest_prices(uuid[])') is not null),
     ('0022 procedencia de precios', exists (
       select 1 from information_schema.columns
       where table_schema = 'public' and table_name = 'market_prices'
         and column_name = 'history_evidence'
     )),
     ('0023 cierre anterior', exists (
       select 1 from information_schema.columns
       where table_schema = 'public' and table_name = 'market_prices'
         and column_name = 'previous_close'
     ))
   ) as comprobaciones(paso, presente)
   order by paso;
   ```

5. Inicia `pnpm dev`, espera a que aparezca `Ready`, abre `/login` en el origen de `NEXT_PUBLIC_SITE_URL` e inicia sesión. Comprueba que cargan el tablero y **Operaciones**. Un `GET / 200` por sí solo también puede corresponder a una página que muestra un error al cargar datos.

## Git y arranque en Windows

- Si Git informa `schannel: AcquireCredentialsHandle failed: SEC_E_NO_CREDENTIALS`, puedes probar el backend OpenSSL para esa operación con `git -c http.sslBackend=openssl clone <URL-del-repo>`. Mantén habilitada la validación de certificados. Si `gh auth status` devuelve `401`, vuelve a autenticarte con `gh auth login` cuando necesites acceder a un repositorio privado.
- Si `node` o `pnpm` no se reconocen, instala las versiones requeridas, abre otra terminal y verifica ambos comandos antes de arrancar. En Windows también puedes usar `pnpm.cmd`.
- Si el navegador indica que no puede conectarse a `127.0.0.1:3000`, comprueba que `pnpm dev` siga ejecutándose y que el puerto mostrado por Next.js coincida con `NEXT_PUBLIC_SITE_URL`. Para escuchar solo en tu equipo y usar el origen del ejemplo, ejecuta `pnpm dev --hostname 127.0.0.1 --port 3000`.

## Supabase devuelve HTTP 401

En **Settings → API Keys**, copia la **Publishable key** (`sb_publishable_…`) a `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` y la **Secret key** (`sb_secret_…`) a `SUPABASE_SERVICE_ROLE_KEY`. La clave legacy `service_role` también funciona si el proyecto sigue aceptándola. Si Supabase acepta la clave pública y rechaza la privada, verifica que la clave privada esté activa y pertenezca al proyecto indicado por la URL. Reinicia Next.js después de guardar `.env.local`. [Claves API de Supabase](https://supabase.com/docs/guides/api/api-keys)

## Falta una función o vista del tablero

- `PGRST202` o `Could not find the function public.read_dashboard_trades(p_portfolio_id) in the schema cache`. Verifica si están las tres funciones creadas por [la migración `0021`](../supabase/migrations/0021_complete_dashboard_reads.sql). Si existen en PostgreSQL pero la API todavía no las encuentra, ejecuta `notify pgrst, 'reload schema';` en el SQL Editor y vuelve a probar.
- `42P01: relation "public.eligible_market_prices" does not exist` al aplicar `0021`. La vista se crea en [la migración `0017`](../supabase/migrations/0017_verified_price_history.sql). Aplica primero esa migración y sus dependencias pendientes. `0021` instala las tres funciones del tablero dentro de una transacción, así que si falla debes volver a ejecutarla completa.

## La migración 0019 falla por los permisos de pg_net

`42501: PRICES_HISTORY: el propietario de la cola de pg_net debe retirar el acceso de lectura web` indica que `anon` o `authenticated` aún tienen acceso efectivo de lectura a alguna columna de `net.http_request_queue`. La cola puede contener encabezados privados. Comprueba el propietario y los permisos efectivos sin consultar el contenido de la cola:

```sql
select current_user as rol_de_la_sesion,
       pg_get_userbyid(c.relowner) as propietario,
       has_any_column_privilege('anon', c.oid, 'SELECT') as anon_puede_leer,
       has_any_column_privilege('authenticated', c.oid, 'SELECT') as authenticated_puede_leer
from pg_class c
where c.oid = to_regclass('net.http_request_queue');
```

Para habilitar el despacho histórico, pide al propietario de la cola que retire la lectura efectiva de ambos roles, incluyendo permisos de columna o heredados si corresponde. Cuando ambas comprobaciones devuelvan `false`, vuelve a ejecutar [la migración `0019`](../supabase/migrations/0019_authorize_price_history_dispatch.sql) completa. Si el propietario es un rol gestionado al que tu cuenta no puede acceder, consulta a soporte de Supabase. [Extensión pg_net](https://supabase.com/docs/guides/database/extensions/pg_net)

Si ya tienes el esquema hasta `0016` y necesitas abrir el tablero mientras se resuelven esos permisos, aplica las migraciones pendientes `0017`, `0018` y `0020` a `0023` en ese orden desde [la carpeta de migraciones](../supabase/migrations/). Esta recuperación permite usar el tablero y las importaciones con la sincronización histórica aún pendiente. Conserva la comprobación de permisos de `0019` y deja esa versión pendiente en cualquier registro de migraciones. Si aplicaste varios archivos en una sola transacción y esta falló, todos los cambios de ese bloque se revirtieron. Vuelve a comprobar qué objetos existen antes de reintentar.

## Las pruebas de migración agotan el tiempo de espera

Si `auth.test.ts` o `schema.test.ts` fallan por `Hook timed out` o `Test timed out` en un equipo con carga alta, repite el diagnóstico de migraciones con un solo trabajador y límites mayores. [Verificación de migraciones](verification.md#verificación-de-migraciones)

```bash
pnpm test:run src/__tests__/migrations --maxWorkers=1 --testTimeout=30000 --hookTimeout=60000
```
