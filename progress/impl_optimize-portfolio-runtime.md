# Rendimiento del portafolio

## Aprobación y alcance

El 24 de diciembre de 2026 el usuario respondió «Apruebo la especificación completa» tras revisar el cambio de requisito de [carga inicial](../openspec/changes/optimize-portfolio-runtime/proposal.md). Autorizó compilar y arrancar Next en local con datos ficticios, sin bases remotas. [Diseño](../openspec/changes/optimize-portfolio-runtime/design.md) y [tareas](../openspec/changes/optimize-portfolio-runtime/tasks.md).

## Trazabilidad

- R1, R2 → [aggregate.test.ts](../src/__tests__/dashboard/aggregate.test.ts), «hidrata el rango con una serie y sin cálculos de otras vistas» y «carga el panel y los cierres con una lectura de operaciones y sin benchmark». [monthly-summary-card.test.tsx](../src/__tests__/dashboard/monthly-summary-card.test.tsx) comprueba las claves de initialPayload, el orden del resumen y el reintento.
- R3, R7 → [date-filters.test.tsx](../src/__tests__/dashboard/date-filters.test.tsx) cubre hidratación, carreras, reintento, limpieza, navegación y sustitución de cuenta. [demo-evolution.test.ts](../src/__tests__/dashboard/demo-evolution.test.ts) exige anonimato y rango válido antes de usar la cuenta de servicio y fija el portafolio demo.
- R4, R7 → [dashboard.test.ts](../src/__tests__/api/dashboard.test.ts), «conserva $path y solo pide los precios necesarios» y «rechaza $path sin sesión antes de consultar datos». [Ocho respuestas congeladas](../src/__tests__/api/__snapshots__/dashboard.test.ts.snap) con reloj fijo.
- R5, R6 → [portfolio-runtime.test.ts](../src/__tests__/calculations/portfolio-runtime.test.ts), aplicaciones por serie y equivalencia financiera. Incluye cortes anteriores a duplicados, costes, ventas, dividendos, transferencias, datos incorrectos, precios y disponibilidad. Comparación adicional en memoria contra HEAD con 600 entradas sintéticas, 7.800 libros y 1.200 series coincidentes.
- R7, R8 → [planes y permisos](../src/__tests__/migrations/monthly-cop-closes.test.ts) y [solicitudes por corte](../src/__tests__/dashboard/monthly-cop-closes.test.ts). Ver también la cartera mixta en las pruebas del agregado.

## Mediciones con datos ficticios

Panel filtrado de febrero a marzo de 2025 con reloj 2026-06-15T12Z, un activo y dos puntos de benchmark. La página pasa de dos series a una, con una lectura de operaciones y cero cálculos de distribución, comparación, benchmark y rendimientos desglosados. El agregado completo ocupa 1.917 bytes JSON y los campos visibles 682 bytes. El historial de precios pasa de una lectura a cero en seis casos de API y conserva una en evolución y rendimientos anuales.

Una compra de 1 unidad por 10 USD al día desde el 1 de enero de 2024, sin comisiones ni precios externos. Fechas a las 20 UTC del último día. Una inicialización del cursor por serie. Se comprobó primero el fallo de los seis límites en la referencia.

| Serie | Compras | Aplicaciones antes | Después | Mediana / p95 antes (ms) | Después (ms) |
| --- | ---: | ---: | ---: | ---: | ---: |
| Mensual | 90 | 181 | 90 | 2,13 / 3,06 | 1,18 / 1,51 |
| Mensual | 180 | 635 | 180 | 5,42 / 6,55 | 1,52 / 1,82 |
| Mensual | 360 | 2.368 | 360 | 17,27 / 21,48 | 2,92 / 3,62 |
| Diaria | 90 | 4.095 | 90 | 27,88 / 33,70 | 1,60 / 2,30 |
| Diaria | 180 | 16.290 | 180 | 95,75 / 119,69 | 2,33 / 2,67 |
| Diaria | 360 | 64.980 | 360 | 436,19 / 752,86 | 3,71 / 4,74 |

Ensayo aislado del 25 de diciembre con Node 22.22.0. Se esperó a que terminaran los procesos Node y se comprobó que no quedaban otros al terminar. En un proceso, se transpilaron en memoria position-ledger y evolution de la base git y del worktree a CommonJS ES2022. Para cada tamaño y frecuencia se ejecutó primero la referencia y luego el cambio, con un calentamiento y 20 muestras por versión. Se comparó la serie completa fuera del tramo cronometrado y se verificó el valor final. Mediana de las posiciones 10 y 11 y p95 de la 19. El benchmark salió con código 0. Los tiempos dependen del equipo. Para repetir la medición de la implementación actual en Vitest, usar `$env:PORTFOLIO_RUNTIME_BENCH="1"; pnpm test:run src/__tests__/calculations/portfolio-runtime.test.ts --maxWorkers=1 -t "mide series sintéticas" --silent=false --reporter=verbose` en PowerShell.

### Cierres COP

PGlite en memoria con ventanas [2026-04-23, 2026-05-01) y [2026-05-24, 2026-06-01). Por corte, 10/40/100 solicitudes pasan a una con 8/32/80 filas válidas idénticas. EXPLAIN (ANALYZE, BUFFERS) dio 28/112/280 bloques raíz en ambos planes, tanto en primera ejecución como en caliente. Todos fueron hits, sin caché fría física reproducible. El plan individual usa Limit e Index Scan Backward por monthly_cop_prices_pkey. El agrupado usa Aggregate, Nested Loop, jsonb_to_recordset y el mismo acceso por índice. Se descartó una función sin integración en el plan que consumía 215 bloques para 10 parejas en primera ejecución.

Aplicar [0024](../supabase/migrations/0024_monthly_cop_closes.sql) antes del consumidor. Requiere PostgreSQL 14 o posterior. La función usa los permisos del invocador, respeta RLS y deniega acceso anónimo. Para revertir, restaurar primero el consumidor individual. No se aplicó ninguna migración remota.

## Verificación

- El chequeo rápido pasó y se instaló con lockfile congelado en el worktree. La base con dos trabajadores tuvo 838 pruebas aprobadas, 10 fallidas y 13 omitidas. Los 10 fallos de schema y el hook de auth agotaron el plazo en PGlite. Salida local en `%TEMP%\perf-runtime-base.log`. El diagnóstico original había registrado 839 aprobadas, 9 fallidas y 13 omitidas en esos mismos archivos.
- Tipo comprobado con `pnpm exec tsc --noEmit`. Pruebas focalizadas de API y agregado 66/66, cálculos 88/88 con medición opcional y pantalla 13/13 en la primera pasada.
- Base git `581ea2389d646c277b6792e00d09f8a3ed9627ce` en la rama `perf/runtime`, con cambios locales sin commit.

- El 25 de diciembre la revisión independiente encontró dos regresiones. Se reprodujeron antes de corregirlas en [las pruebas de filtros](../src/__tests__/dashboard/date-filters.test.tsx) y [las rutas](../src/__tests__/api/dashboard.test.ts). Si cambia el portafolio en otra pestaña, las lecturas autenticadas de evolución y agregado rechazan el identificador discrepante antes de leer operaciones. Si falla el tercer rango tras un segundo válido, el gráfico conserva el segundo. Las cinco pruebas de filtros pasaron, con un solo render del resumen durante carga, fallo y limpieza.
- Pasaron la compilación de producción, tipos y lint focal. El lint global informó dos advertencias previas por símbolos sin uso en secrets-check.mjs. Las pruebas de UI, sincronización y alertas pasaron 30/30 antes de añadir las dos regresiones. El smoke de migraciones y consumidor pasó 65 pruebas y el hook de auth agotó su plazo. Las otras 13 pasaron en una ejecución diagnóstica de auth con PGlite en memoria y 90 s de plazo.
- Playwright con Chrome en producción local (127.0.0.1, Next 3197 y Supabase ficticio 35481). Una compra sintética, 45.284 bytes de HTML, 16.154 bytes de argumentos RSC integrados medidos sobre el HTML sin comprimir. El HTML contenía las métricas. Una lectura inicial de operaciones, sin repetición al hidratar. Las dos respuestas de filtro demo ocuparon 1.340 y 1.244 bytes. Se mantuvieron el parámetro tab y el nodo de resumen, se limpió el filtro, se simuló un error 503 de lectura y se conservó el período anterior hasta reintentar. Al recargar se restauró 2025-03-01. Con sesión ficticia se observaron dos lecturas iniciales de cierres y un disparo de sincronización interceptado localmente. Filtrar devolvió 200 sin repetir cierres ni sincronización. Simular un cambio de portafolio devolvió 400 sin otra lectura de operaciones. Salida en %TEMP%\runtime-browser2.log. No se ejecutaron flujos contra servicios reales.

## Revisión y cierre

El 25 de diciembre de 2026 el revisor independiente aprobó R1–R8 tras verificar las dos correcciones. Ejecutó node init-full.mjs con VITEST_MAX_WORKERS=1 y código 0. Pasaron entorno, arnés, catálogo, especificaciones, escaneo de secretos y suite completa. Los tiempos de espera de la base no se reprodujeron en el cierre.

Las huellas SHA-256 coincidieron antes y después sobre la base indicada arriba, antes de marcar el catálogo y de añadir la entrada de cierre al historial. Se excluyeron la nota y el checklist de esta feature.

- git diff --binary HEAD → f1aef6b1ed55b4a23891a25498866390955e9385949f4663c0ffbdf2a1e34a24
- Manifiesto de los 13 archivos nuevos → 94e1421ef982ff7ce7ed7e377ee759b472307035b610a4471c8d807563ac326e. UTF-8 por ruta en orden lexicográfico, con el SHA-256 de los bytes, dos espacios y la ruta git de cada archivo, líneas separadas por LF sin salto final.
