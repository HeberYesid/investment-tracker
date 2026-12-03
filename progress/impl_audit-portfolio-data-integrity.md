# Integridad de importaciones y valoración del portafolio

## Integración sobre `origin/main`

- Base `5c8976e`, cambio original `15cd437`. Se portaron solo las correcciones de la auditoría; no se incluyeron los commits locales de autenticación ni de CodeGraph.
- La entrada se renumeró a `24` y las migraciones a `0020`–`0022`. Se conservaron la comparación anual y el resumen mensual en COP de `main`, así como el contrato del escritor histórico diario. La evidencia de abajo corresponde al cierre original; las comprobaciones de esta rama se registran aparte.
- La base pasó 785 pruebas en 88 archivos. En la rama adaptada pasaron `node init-full.mjs`, `pnpm typecheck`, `pnpm lint` (dos advertencias preexistentes), OpenSpec y el build de producción. `node tests/integration/csv-import-postgres.mjs` verificó las 20 migraciones, el límite real de PostgREST de 1.000 y la concurrencia y recuperación en PostgreSQL. `node scripts/ci-e2e/run.mjs --monthly-summary` pasó 4 pruebas, incluida la sincronización COP; el piloto sin argumentos pasó otras 5 de portada e importación. Los stacks efímeros se cerraron.
- `node --test --test-timeout=60000 tests/fixtures/portfolio-memberships-browser.test.mjs` pasó 5 pruebas sobre el build adaptado. Comprobó el cambio entre carteras, la comparación anual, la importación y sus permisos. `pnpm test:e2e tests/e2e/annual-benchmark.spec.ts --workers=1` comprobó acceso anónimo, carga de la tabla anual y recuperación de un fallo de lectura. También pasó `deno check` para los dos sincronizadores. Next, el doble HTTP y Docker Desktop se cerraron; los puertos de prueba quedaron libres.

## Revisión de la adaptación

- Primera ronda: [revisión de `b3094d3`](review_audit-portfolio-data-integrity.md) con cuatro hallazgos. En la línea base pasaron 807 pruebas en 87 archivos; siete regresiones nuevas reprodujeron los defectos antes de corregirlos.
- La corrección conserva el cierre COP previo a `0022` sin servirlo ni dejarle reservar el día sin evidencia de FX; se comprobó en PostgreSQL real la actualización desde `0017`, el reemplazo por manifiesto, la repetición y dos escritores concurrentes. El histórico de Yahoo exige el símbolo solicitado. eToro conserva las aperturas de `Actividad` hasta comprobar el remanente y señala los cierres que no puede distinguir. `deno check` de ambos sincronizadores y las tres pruebas Deno de histórico y COP pasaron.
- Pasaron 117 pruebas dirigidas de esquema, eToro, histórico de Yahoo y los sincronizadores. Durante la primera ejecución en paralelo con Docker, una prueba del arnés de migraciones agotó su espera; la ejecución dirigida posterior se hizo sin el stack en paralelo y pasó completa.

### Para retomar

- La feature sigue en `in_progress` hasta que el revisor apruebe la corrección y ejecute `node init-full.mjs` sobre esa versión. Antes de publicar, verificar nuevamente las rutas críticas y que la rama apunte solo a la auditoría. El usuario ya autorizó publicar esta rama y abrir el PR; aplicar migraciones fuera del entorno local requiere autorización aparte.

## Cierre de la entrega

- **Alcance:** hallazgos 1–5 de prioridad alta de la auditoría. La comparación anual con el S&P 500 y el TWR (hallazgo 6) quedan fuera.
- **Seguimiento:** [tareas](../openspec/changes/audit-portfolio-data-integrity/tasks.md) · [requisitos](../openspec/changes/audit-portfolio-data-integrity/proposal.md) · [diseño](../openspec/changes/audit-portfolio-data-integrity/design.md).
- **Línea base:** en `2b5311d`, `pnpm test:run` pasó 784 pruebas en 84 archivos. La auditoría reprodujo los cinco hallazgos con datos sintéticos; no se verificaron extractos del titular ni datos desplegados. Docker volvió a responder (`29.9.3`).
- **Aprobación:** el usuario aprobó la propuesta el 2026-12-01 y el 2026-12-02 pidió finalizar con la evidencia disponible porque no tiene un extracto real de eToro. La validación del formato real queda aplazada.
- **Verificado:** la prueba PostgreSQL/PostgREST y el piloto en Supabase/Mailpit aplicaron las 17 migraciones, incluidas `0017`–`0019`. PostgreSQL comprobó el límite real de 1.000 y la recuperación. El piloto sobre Turbopack pasó 8 pruebas de portada, CSV y resumen mensual. Después del último ajuste de eToro, el build y las 5 pruebas complementarias de Chrome pasaron: seis respuestas privadas del dashboard, cambio de portafolio, importación parcial y auditoría en el doble. `node init-full.mjs`, tipos y lint terminaron sin errores; lint conserva dos advertencias en `secrets-check.mjs`. Las pruebas se ejecutaron con el diff local de `catching-bugs` sobre `2b5311d`; los stacks y procesos de prueba se cerraron.
- **Límite de eToro:** la fixture existente solo incluye `Actividad`. Los cierres totales, parciales y las comisiones se probaron con XLSX sintético que acredita USD y las relaciones de posición. Queda sin verificar cómo un extracto real expresa la moneda del precio de cierre y vincula los IDs de los remanentes. Los cierres ambiguos se muestran como incidencias.
- **Revisión independiente del 2026-12-02:** aprobó técnicamente las correcciones de CSV, recuperación, evolución y consistencia de cierres de eToro tras revisar las regresiones enlazadas abajo. La aprobación cubre el código y las variantes verificadas.

## Trazabilidad

| Requisitos | Evidencia reproducible |
| --- | --- |
| R1–R5, R10–R13 | `node tests/integration/csv-import-postgres.mjs`: concurrencia con dos conexiones, reversión de dos lotes y auditoría, reintento, roles, legado íntegro y con discrepancias, límite real de 1.000, cálculo USD de compra y venta, dos archivos y decisión faltante. `src/__tests__/api/imports-csv.test.ts` verifica los códigos HTTP y que el detalle conserve los UUID y errores; `src/__tests__/imports/csv-commit.test.ts` cubre precedencia de conflictos. |
| R6–R9 | `tests/dashboard-decimal-transport.test.ts`: USD 100.100, consumo de 1.001 precios, vacío real, respuesta incoherente y fallo de precios. `src/__tests__/dashboard/monthly-summary-card.test.tsx` verifica presentación de error y `src/__tests__/dashboard/aggregate.test.ts` cubre cortes independientes. El test PostgreSQL comprueba RLS en el libro y 1.001 cotizaciones verificadas persistidas. |
| R14–R18 | `tests/integration/csv-import-postgres.mjs`: COP 40.000 → USD 10, tasa directa/inversa, tasa posterior o ausente, último precio sin legado dudoso, actualización desde `0017` y recuperación repetible, incluso con precios incompatibles. `tests/asset-catalog-quote-workers.test.ts` comprueba la incidencia por otro símbolo y el filtro USD del fallback; `src/__tests__/api/benchmark-backfill.test.ts` verifica el filtro USD de la ruta administrativa. `src/__tests__/calculations/evolution.test.ts` cubre cortes sin operaciones y respaldo sin transferencias; `tests/unit/dashboard/monthly-summary-loader.test.ts` cubre elegibilidad restrictiva en USD. |
| R19–R22 | `tests/unit/csv/parsers-real.test.ts`: cierre total conservado una vez, remanente 6 → 0, apertura válida ante vínculos sin comprobar, colisión de cierres identificados solo por fecha, conciliación por IDs y hora, empate temporal y tasa de cierre sin moneda. También cubre comisiones y la fixture previa de actividad y dividendos. La [evidencia pública y sus límites](../openspec/changes/audit-portfolio-data-integrity/design.md#t5--reconstrucción-por-posición-de-etoro) no sustituyen la validación con un extracto real. |

## Recuperación y reversión

- En una copia local, cargar en la misma sesión `psql` el manifiesto temporal descrito en [`scripts/recover-local-price-history.sql`](../scripts/recover-local-price-history.sql). Ejecutar primero con `-v apply=false`; `-v apply=true` solo después de revisar la clasificación. El histórico dudoso se preserva y queda fuera de valoración.
- Una reversión debe conservar los trades confirmados y las filas históricas originales. Pausar los escritores o rutas afectados antes de restablecer el código anterior: un retroceso directo reintroduce confirmaciones duplicadas y precios o lecturas incompletos. Las funciones se instalan antes de activar los nuevos consumidores.
- Tras una recuperación COP pueden coexistir el cierre original no elegible y su reemplazo diario acreditado. Mantener el índice parcial y la vista de `0022` en una reversión de la aplicación; el índice único de `0017` no se puede restaurar sobre ambas filas sin reconciliación previa.
