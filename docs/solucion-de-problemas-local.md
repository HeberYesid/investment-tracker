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
     ('0019 encolado reservado al servicio',
       not has_function_privilege('anon', 'public.enqueue_sync_run(text)', 'EXECUTE')
       and not has_function_privilege('authenticated', 'public.enqueue_sync_run(text)', 'EXECUTE')),
     ('0025 despacho histórico', to_regprocedure('public.claim_price_history_run()') is not null),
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

## La migración 0015 falla al transferir funciones

Si aparece `must be able to SET ROLE "asset_catalog_writer"`, comprueba que el ejecutor puede crear roles y esquemas y conceder `CREATE` sobre `public`. Ejecuta [0015 completa](../supabase/migrations/0015_secure_shared_asset_catalog.sql) en una transacción. La migración concede temporalmente al ejecutor acceso a los dos roles escritores y les permite recibir funciones en el esquema. Retira las concesiones temporales antes de confirmar. No concedas esos roles a usuarios de la aplicación. Si ya había una membresía parcial otorgada por el propio ejecutor, revísala antes de modificarla.

## Despliegue de la sincronización histórica

El error anterior de `0019` sobre el propietario de la cola corresponde al diseño con token. Los archivos actuales no cambian permisos de `pg_net`. La cola transporta un aviso público. El trabajo y sus resultados permanecen en PostgreSQL.

1. Verifica la rama, la copia de seguridad y las migraciones existentes. Comprueba que `SUPABASE_ANON_KEY` contiene la clave pública JWT de rol `anon` cuando el gateway verifica JWT. Nunca utilices una clave de servicio. Evita el cambio mientras haya trabajos activos o cerca del horario del cron.
2. En instalaciones nuevas aplica las migraciones en orden. Si ya tienes el esquema hasta `0024` y falló la antigua `0019`, aplica [0019](../supabase/migrations/0019_authorize_price_history_dispatch.sql) y [0025](../supabase/migrations/0025_claim_price_history_run.sql). Si ya se registró la antigua `0019`, aplica solo `0025`. Conserva la columna antigua si existe. Los trabajos anteriores no se reclaman automáticamente.
3. Despliega [sync-asset-prices-history](../supabase/functions/sync-asset-prices-history/index.ts) con sus módulos compartidos en el mismo proyecto. La función y la base deben usar la misma versión del protocolo. Si falla el despliegue, pausa el despacho histórico y corrige ambos componentes antes de reanudar. Volver al protocolo anterior expondría credenciales en una cola legible.
4. Inicia la sincronización histórica desde la aplicación como propietario. Comprueba en `market_sync_runs` que la ejecución pasa a `SUCCESS`, que `history_dispatch_pending` queda en `false` y revisa `error` por posibles fallos parciales. Un HTTP 204 también puede indicar que no había trabajo. Los avisos caducan a los cinco minutos. Si se perdió el aviso, vuelve a solicitar la sincronización después de ese plazo.
5. Si aplicaste SQL manualmente, concilia el historial de la rama antes de reintentar Preview. Compara objetos, permisos, políticas y efectos de datos con el commit. Registra solo versiones verificadas. Un objeto representativo por archivo no basta.

## Las pruebas de migración agotan el tiempo de espera

Si `auth.test.ts` o `schema.test.ts` fallan por `Hook timed out` o `Test timed out` en un equipo con carga alta, repite el diagnóstico de migraciones con un solo trabajador y límites mayores. [Verificación de migraciones](verification.md#verificación-de-migraciones)

```bash
pnpm test:run src/__tests__/migrations --maxWorkers=1 --testTimeout=30000 --hookTimeout=60000
```
