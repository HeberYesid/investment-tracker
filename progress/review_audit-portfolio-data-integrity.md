# Revisión: audit-portfolio-data-integrity (feature 24)

- **Fecha:** 2026-12-03T12:02:10-05:00
- **Resultado:** RECHAZADO
- **Worktree:** `C:/Users/HeberYesid/.herdr/worktrees/investment-tracker/portfolio-data-integrity-pr`, rama `fix/portfolio-data-integrity`. Árbol de trabajo e índice limpios al iniciar la revisión.
- **Versiones:** `b3094d329148a8f6dd43d020cdcf0c1b6188333d` (árbol `76e7ae5ef2eccc31e1ced9fddd65267132fef202`), hijo directo de `5c8976ef665ab20bd73257b9338e3d20a00477fb` (árbol `d0f1d7e4d05b204578581857e620017393f367cf`).

## Hallazgos bloqueantes

1. **Alta · R14–R18 — El cierre COP anterior a `0022` sigue siendo elegible aunque no cumpla la nueva regla de FX.** [`0017_verified_price_history.sql:20–38`](../supabase/migrations/0017_verified_price_history.sql#L20-L38) permitía una tasa de hasta siete días atrás y no guardaba qué tasa aplicó. [`0022_price_history_provenance.sql:24–33`](../supabase/migrations/0022_price_history_provenance.sql#L24-L33) deja esas filas `PRICE_HISTORY_VERIFIED` con `history_fx_rate_id` nulo en la vista; latest y evolución aún pueden valorar con ellas. Además, las prioriza por día y, si el lote posterior obtiene el cierre y una tasa del mismo día, la clave diaria y `DO NOTHING` de [`0022:59–67`](../supabase/migrations/0022_price_history_provenance.sql#L59-L67) mantienen la conversión anterior. El script de recuperación tampoco clasifica esa fuente ([`recover-local-price-history.sql:13–27`](../scripts/recover-local-price-history.sql#L13-L27)). **Corrección mínima:** exigir evidencia de FX aplicable para la variante COP de `PRICE_HISTORY_VERIFIED`, tanto para servirla como para que desplace a otro cierre. Prever revalidación con evidencia, o un reemplazo elegible sin perder la fila original. Añadir una regresión de actualización que siembre el cierre y la tasa de otro día con `0017` antes de aplicar `0022`, y compruebe la exclusión y la recuperación con FX aplicable. La prueba actual de FX inserta sus puntos tras cargar todas las migraciones; no cubre ese estado previo. La serie mensual COP de `0018` usa su propia TRM y no depende de esas filas.

2. **Alta · R21–R22 — Una relación no comprobada de remanente puede borrar de la vista previa una apertura válida.** [`etoro.ts:91–97`](../src/lib/csv/parsers/etoro.ts#L91-L97) registra `ID de posición original` antes de comprobar la fila cerrada. [`etoro.ts:121–133`](../src/lib/csv/parsers/etoro.ts#L121-L133) descarta la apertura de `Actividad` para ese ID. Si luego la fila cerrada falla por fecha o moneda de cierre ausente, solo queda la incidencia de [`etoro.ts:138–145`](../src/lib/csv/parsers/etoro.ts#L138-L145): la compra independiente ya no está en `purchases` para conservarla al final. Esto puede dejar unidades legítimas fuera del libro al confirmar las filas válidas; el flujo base importaba esa apertura desde `Actividad`. **Corrección mínima:** conservar las aperturas de actividad durante la recolección y suprimir una apertura solo cuando la conciliación acredite que es el mismo remanente. Añadir una regresión sintética que conserve una compra válida y emita una incidencia cuando la única fila cerrada que menciona el vínculo no es verificable.

3. **Alta · R14, R18 — El escritor general puede acreditar un cierre del símbolo equivocado.** La rama general de [`_shared/yahoo.ts:156–164`](../supabase/functions/_shared/yahoo.ts#L156-L164) valida moneda, pero descarta `meta.symbol`. [`asset-prices-history.ts:59–71`](../supabase/functions/_shared/asset-prices-history.ts#L59-L71) pasa a la RPC el símbolo solicitado; [`0022:43–48, 61–65`](../supabase/migrations/0022_price_history_provenance.sql#L43-L65) lo compara con catálogo y lo guarda como evidencia, aunque Yahoo haya devuelto un símbolo distinto en la misma moneda. El punto se puede usar para saldo y evolución y reservar el día contra futuros cierres; la omisión de identidad venía de la base, pero `0022` ahora la convierte en evidencia persistida. La rama mensual sí compara el símbolo devuelto ([`monthly-cop.ts:47–57`](../supabase/functions/sync-asset-prices-history/monthly-cop.ts#L47-L57)). **Corrección mínima:** comprobar el símbolo devuelto antes de acreditar el histórico general y registrar la discrepancia como incidencia del activo. Cubrir coincidencia y discrepancia con una respuesta sintética en la misma moneda.

4. **Alta · R20–R21 — Dos cierres de identidad ambigua se convierten silenciosamente en una sola venta.** [`etoro.ts:62–64`](../src/lib/csv/parsers/etoro.ts#L62-L64) usa la fecha civil si no hay ID de cierre ni hora. Cuando dos filas de la misma posición coinciden en esa fecha y en sus importes, [`etoro.ts:155–174`](../src/lib/csv/parsers/etoro.ts#L155-L174) conserva una como duplicado sin corroboración. Por ejemplo, con apertura acreditada de 10 unidades y dos filas iguales de 5 sin ID de cierre, hora ni `Actividad` que permita resolverlas, la vista previa ofrece una venta de 5 sin incidencia, aunque las dos filas también podrían corresponder a ventas distintas. **Corrección mínima:** si la identidad insuficiente impide distinguir una copia de dos eventos, señalar las filas como incidencia y conservar la apertura válida. Probar el caso sin identificadores junto a la cobertura existente de dos IDs distintos.

## C1 — Arnés completo

- [x] `node init-quick.mjs` terminó correctamente: entorno, archivos base, catálogo y specs.
- [ ] `node init-full.mjs` omitido en esta revisión: la solicitud condicionó su ejecución a que no hubiera hallazgos bloqueantes. No se repitió `pnpm test:run`.

## C2 — Estado coherente

- [x] El diff solo agrega la entrada de la feature 24, en `in_progress`. La secuencia añade `0020`–`0022` y deja intactas `0017`–`0019`.
- [x] La comparación anual de `/avanzado` conserva página, lector, cálculo y proveedor. [`annual-benchmark.ts:16–51`](../src/lib/dashboard/annual-benchmark.ts#L16-L51) lee sus propias operaciones y fuentes; no usa el histórico de la vista modificada y ya evita valorar posiciones cuando el libro anual está truncado. Esto es distinto del benchmark de la gráfica del dashboard, que sí cambia su backfill y la selección de legado.

## C3 — Arquitectura e integridad

- [x] `0020` reúne cabecera y filas al guardar; en confirmación conserva cliente de usuario, RLS y el resolvedor existente. Bloquea el encabezado y las filas, compara revisión e identidades y escribe operaciones, estado y auditoría en la misma transacción. `0021` usa lecturas escalares con conteo y validación del resultado; los consumidores del cargador comparten la barrera antes de valorar. La demo usa su cartera fija con el cliente de servicio desde `src/lib`.
- [x] El mensual conserva la consulta USD y la serie COP separada: [`monthly-summary.ts:30–54`](../src/lib/dashboard/monthly-summary.ts#L30-L54), [`loader.ts:258–333`](../src/lib/dashboard/loader.ts#L258-L333) y [`0018`](../supabase/migrations/0018_monthly_cop_prices.sql). El cálculo COP lee por activo, símbolo y ventana, con el USD generado a partir de la TRM oficial; no usa el `price_usd` COP del histórico general. `0019` y su despacho no cambian.
- [ ] La vista y el escritor de `0022` dejan los problemas de procedencia descritos arriba.

## C4 — Verificación real

- [x] Observado directamente: `node init-quick.mjs`, SHA/árbol limpio y `git diff --check 5c8976e b3094d3` (sin incidencias).
- [x] Evidencia previa [registrada por el implementador](impl_audit-portfolio-data-integrity.md#integración-sobre-originmain), sin reejecución independiente: tipos, lint (dos advertencias preexistentes), build, OpenSpec, PostgreSQL/PostgREST con 20 migraciones, piloto mensual (4), piloto de portada/importación (5), navegador de membresías (5), recorrido anual y comprobación Deno. El E2E mensual [`monthly-portfolio-summary.spec.ts:245–315`](../tests/e2e/monthly-portfolio-summary.spec.ts#L245-L315) distingue cierres COP ajustados con TRM de los originales del histórico general. El E2E anual [`annual-benchmark.spec.ts:10–52`](../tests/e2e/annual-benchmark.spec.ts#L10-L52) cubre acceso anónimo, tabla y recuperación de error con un backend sintético.
- [ ] Suite de cierre independiente pendiente para la versión corregida.

## C5 — Entrega de revisión

- [x] Sin archivos sin seguimiento al iniciar ni nuevas llamadas de depuración `console.log`/`console.error` en el código de aplicación. El único artefacto de revisión es este informe. El estado y el historial se dejan a cargo del líder. El catálogo tiene texto dañado en la entrada nueva (`feature_list.json:277–284`); los caracteres incorrectos están en el JSON, no solo en la terminal. Corregir el texto de la entrada 24.

## C6 — Trazabilidad verificada

Los requisitos R1–R22 están numerados en [la propuesta](../openspec/changes/audit-portfolio-data-integrity/proposal.md); las seis tareas están marcadas y enlazan requisitos. El mapa del implementador agrupa los requisitos. Esta tabla separa las garantías comprobadas por las pruebas leídas de las brechas observadas. Los estados se refieren a la inspección del código de prueba, no a una nueva ejecución.

| Requisito | Prueba concreta | Estado |
| --- | --- | --- |
| R1 | [`csv-import-postgres.mjs:314–323`](../tests/integration/csv-import-postgres.mjs#L314-L323): bloquea competidor, un resultado y reintento; HTTP 409 en [`imports-csv.test.ts:184`](../src/__tests__/api/imports-csv.test.ts#L184). | Cubierto |
| R2 | [`csv-import-postgres.mjs:350–368`](../tests/integration/csv-import-postgres.mjs#L350-L368): reversión de dos lotes, catálogo y auditoría, y reintento. | Cubierto |
| R3 | [`csv-import-postgres.mjs:370–387`](../tests/integration/csv-import-postgres.mjs#L370-L387): parcial con ordinal real y `FAILED` terminal. | Cubierto |
| R4 | [`csv-import-postgres.mjs:228–232,303–312`](../tests/integration/csv-import-postgres.mjs#L228-L232): archivos distintos y roles/portafolio ajeno. | Cubierto |
| R5 | [`csv-import-postgres.mjs:290–301`](../tests/integration/csv-import-postgres.mjs#L290-L301): trade legado borrado lógicamente, conflicto y preservación. | Cubierto |
| R6 | [`dashboard-decimal-transport.test.ts:78–87`](../tests/dashboard-decimal-transport.test.ts#L78-L87): USD 100.100; roles y alcance del libro en [`csv-import-postgres.mjs:220–225`](../tests/integration/csv-import-postgres.mjs#L220-L225). | Cubierto |
| R7 | [`dashboard-decimal-transport.test.ts:89–104`](../tests/dashboard-decimal-transport.test.ts#L89-L104): conteo incoherente y error al leer precios. | Cubierto |
| R8 | [`dashboard-decimal-transport.test.ts:89–96`](../tests/dashboard-decimal-transport.test.ts#L89-L96): vacío comprobado. | Cubierto |
| R9 | [`dashboard-decimal-transport.test.ts:78–87`](../tests/dashboard-decimal-transport.test.ts#L78-L87) y [`csv-import-postgres.mjs:442–449`](../tests/integration/csv-import-postgres.mjs#L442-L449): 1.001 cotizaciones y uso del último cierre. | Cubierto |
| R10 | [`csv-import-postgres.mjs:206–216,242–248`](../tests/integration/csv-import-postgres.mjs#L206-L216): UUID, conteos y reversión de la vista previa. | Cubierto |
| R11 | [`csv-import-postgres.mjs:206–215,258–268`](../tests/integration/csv-import-postgres.mjs#L258-L268) y [`imports-csv.test.ts:142`](../src/__tests__/api/imports-csv.test.ts#L142): orden, filas inválidas y detalle legado. | Cubierto |
| R12 | [`csv-import-postgres.mjs:206–232`](../tests/integration/csv-import-postgres.mjs#L206-L232): 1.001 candidatas y decisión faltante. | Cubierto |
| R13 | [`csv-import-postgres.mjs:250–288,325–334`](../tests/integration/csv-import-postgres.mjs#L250-L288): huecos, duplicados, UUID de otro import y edición concurrente. | Cubierto |
| R14 | [`schema.test.ts:380–408`](../src/__tests__/migrations/schema.test.ts#L380-L408) y [`csv-import-postgres.mjs:389–409`](../tests/integration/csv-import-postgres.mjs#L389-L409): COP y FX directa/inversa; falta el caso de identidad de Yahoo en el histórico general. | Parcial |
| R15 | [`schema.test.ts:387–402`](../src/__tests__/migrations/schema.test.ts#L387-L402), [`yahoo-history.test.ts:20–23`](../src/__tests__/market-data/yahoo-history.test.ts#L20-L23) y [`asset-prices-history.test.ts:22–35`](../src/__tests__/market-data/asset-prices-history.test.ts#L22-L35): omisión por FX no aplicable, moneda y diagnóstico. | Cubierto |
| R16 | [`benchmark-backfill.test.ts:23–40`](../src/__tests__/api/benchmark-backfill.test.ts#L23-L40): moneda explícita y escritura administrativa. No encontré una prueba que ejercite el filtro de moneda del fallback de `sync-prices`. La referencia `src/lib/dashboard/asset-prices-history.test.ts` del mapa no existe; `src/__tests__/market-data/asset-prices-history.test.ts` prueba el escritor de activos, no el fallback del benchmark. | Parcial |
| R17 | [`csv-import-postgres.mjs:389–441`](../tests/integration/csv-import-postgres.mjs#L389-L441): exclusión y recuperación repetible de `PRICE_HISTORY`; falta actualizar desde el estado legado de `0017`. | Parcial |
| R18 | [`csv-import-postgres.mjs:418–425`](../tests/integration/csv-import-postgres.mjs#L418-L425), [`monthly-summary-loader.test.ts:118–135`](../tests/unit/dashboard/monthly-summary-loader.test.ts#L118-L135) y [E2E mensual COP](../tests/e2e/monthly-portfolio-summary.spec.ts#L245-L315): latest, histórico y elegibilidad mensual; persisten los hallazgos de histórico general. | Parcial |
| R19 | [`parsers-real.test.ts:93–102,135–141`](../src/__tests__/csv/parsers-real.test.ts#L93-L102): una compra, una venta, saldo cero y fecha intradía preservada. | Prueba sintética en `src/__tests__/` |
| R20 | [`parsers-real.test.ts:104–114,152–177`](../src/__tests__/csv/parsers-real.test.ts#L104-L114): ventas 4 y 6, remanente y eventos distintos. | Prueba sintética en `src/__tests__/` |
| R21 | [`parsers-real.test.ts:116–133,143–150,179–196`](../src/__tests__/csv/parsers-real.test.ts#L179-L196): moneda, campos y continuidad ambiguos; faltan el vínculo inválido que oculta una apertura y dos cierres iguales de identidad indeterminada. | Parcial; pruebas en `src/__tests__/` |
| R22 | [`parsers-real.test.ts:23–37,198–224`](../src/__tests__/csv/parsers-real.test.ts#L23-L37): comisiones y actividad válidas; falta el caso de apertura independiente del hallazgo 2. | Parcial; pruebas en `src/__tests__/` |

La regla de cierre de `docs/verification.md:62–65` pide un test concreto en `tests/` por requisito. El escenario positivo y negativo de R16 y los casos eToro de R19–R22 solo tienen pruebas específicas en `src/__tests__/` en el mapa revisado. Falta completar la trazabilidad de cierre para ellos. También conviene alinear los deltas de OpenSpec (`market-data-sync/spec.md:25–35` y `portfolio-evolution/spec.md:5`) con el plan de integración: hoy nombran solo `PRICE_HISTORY`, mientras el escritor diario y los consumidores integrados operan con `PRICE_HISTORY_VERIFIED`.

## Veredicto

**RECHAZADO — la feature sigue en `in_progress`.** Corregir la elegibilidad y recuperación del legado COP, la acreditación del símbolo y los dos casos de eToro antes de solicitar la verificación de cierre. La revisión fue estática y defensiva, sin reproducción de vulnerabilidades, datos reales ni red. La validación con un XLSX real de eToro queda aplazada por decisión expresa; los hallazgos se deducen del contrato sintético admitido y del código versionado.

## Segunda ronda: `b3094d3..3d81c31`

- **Fecha:** 2026-12-03T12:25:10-05:00.
- **Resultado:** RECHAZADO para el delta de código; no se aprueba el cierre.
- **Versión inspeccionada:** `3d81c31adda5951e064cdd54c950652c6fea589d`, árbol `c790171870b8523ca08fa792965232699ce548e4`, hijo de `b3094d3` sobre `5c8976e`. Se confirmó el mismo worktree y un estado limpio al iniciar la ronda. La futura integración sobre `a6c885f8` y la renumeración a 25 quedan fuera de este veredicto.

### Correcciones comprobadas por inspección

- **COP legado y unicidad diaria (primer hallazgo):** [`0022:24–45,74–81`](../supabase/migrations/0022_price_history_provenance.sql#L24-L45) crea el índice parcial antes de retirar el anterior y usa el mismo predicado en el `ON CONFLICT`. El COP sin evidencia de FX no reserva el día, no se devuelve y no oculta otro cierre verificado del mismo día. Se conserva el USD verificado por `0017`; el histórico general sigue separado del mensual COP con TRM. El [caso de actualización real](../tests/integration/csv-import-postgres.mjs#L451-L485) comprueba la cuarentena, la recuperación por manifiesto, el reintento, la concurrencia de los escritores y la preservación de los dos originales.
- **Identidad de Yahoo (tercer hallazgo, escritor general):** [`_shared/yahoo.ts:156–167`](../supabase/functions/_shared/yahoo.ts#L156-L167) descarta la respuesta si `meta.symbol` no coincide o falta. Cubre el escritor diario y el fallback Edge del benchmark. El lector anual de `/avanzado` conserva sus propias fuentes.
- **eToro (segundo y cuarto hallazgos):** [`etoro.ts:121–131,160–162,177–219`](../src/lib/csv/parsers/etoro.ts#L150-L219) retiene aperturas de `Actividad` hasta conciliar las unidades del remanente y señala el par ambiguo sin registrar venta. Las regresiones incluyen vínculo inválido, unidades contradictorias y dos cierres que no pueden distinguirse; también confirman que un remanente acreditado no se duplica.

### Hallazgos de la segunda ronda

1. **Alta · Procedencia del benchmark (R16–R17, misma garantía del hallazgo 3).** El filtro nuevo solo protege el parser Edge. En la otra vía del mismo histórico, [`src/lib/market-data/yahoo.ts:283–319`](../src/lib/market-data/yahoo.ts#L283-L319) devuelve el `meta.symbol` de Yahoo, o el solicitado si falta. [`src/lib/dashboard/benchmark-backfill.ts:34–49`](../src/lib/dashboard/benchmark-backfill.ts#L34-L49) solo comprueba la moneda y envía a la RPC el símbolo solicitado. Si el proveedor devuelve una serie USD de un símbolo distinto, la ruta administrativa la guarda como evidencia del S&P 500; [`0022:137–146`](../supabase/migrations/0022_price_history_provenance.sql#L137-L146) y [`snapshot.ts:181–192`](../src/lib/dashboard/snapshot.ts#L181-L192) hacen utilizable ese histórico y el backfill posterior puede dar ese día por cubierto. El flujo venía de `b3094d3` y la corrección de esta ronda no lo alcanza. **Corrección mínima:** exigir coincidencia del símbolo explícito en el flujo histórico administrativo, sin sustituirlo por el solicitado si falta, y probar tanto ausencia como discrepancia con USD explícito. Esto afecta a la gráfica del dashboard, no a la comparación anual de `/avanzado`.
2. **Media · R17 — El manifiesto puede dejar de reconocer un reemplazo creado por él mismo.** [`recover-local-price-history.sql:23–30,51–54`](../scripts/recover-local-price-history.sql#L23-L32) acepta el precio acreditado con más de ocho decimales y, al escribir, `market_prices.price` lo redondea a `numeric(20,8)` ([`0001_foundation.sql:94–99`](../supabase/migrations/0001_foundation.sql#L94-L99)). Si el cierre de un manifiesto COP diario tiene una novena cifra decimal no nula y FX aplicable, la primera ejecución lo clasifica como `reemplazable` y lo guarda; repetir el mismo manifiesto compara el valor redondeado guardado con el valor original y lo clasifica como `dudoso`. No duplica filas, pero la clasificación no conserva su justificación al repetir y confunde el valor redondeado con un conflicto real. La prueba de actualización usa un precio entero. **Corrección mínima:** comparar en el diagnóstico el precio y la conversión con la precisión que se persiste, tras verificar que ambos caben en esa escala. Añadir una regresión de reemplazo COP diario con más de ocho decimales que pase de `reemplazable` a `verificado` y conserve el original.

### Trazabilidad R14–R22

| Requisito | Prueba en `tests/` contrastada con el delta |
| --- | --- |
| R14 | [`csv-import-postgres.mjs:401–421,455–484`](../tests/integration/csv-import-postgres.mjs#L401-L421), normalización COP/FX y reemplazo diario; [`asset-catalog-quote-workers.test.ts:128–139`](../tests/asset-catalog-quote-workers.test.ts#L128-L139), respuesta de otro activo. |
| R15 | [`csv-import-postgres.mjs:411–421`](../tests/integration/csv-import-postgres.mjs#L411-L421), tasa ausente y posterior; `src/__tests__/market-data/yahoo-history.test.ts`, moneda o símbolo ausentes/incompatibles. |
| R16 | [`asset-catalog-quote-workers.test.ts:152–170`](../tests/asset-catalog-quote-workers.test.ts#L152-L170), USD/COP/EUR/sin moneda en fallback. [`benchmark-backfill.test.ts:23–40`](../src/__tests__/api/benchmark-backfill.test.ts#L23-L40) cubre la moneda administrativa; falta identidad explícita en esa vía. |
| R17 | [`csv-import-postgres.mjs:423–484`](../tests/integration/csv-import-postgres.mjs#L423-L484), legado, manifiesto, discrepancias, concurrencia y repetición con precio entero. Falta la repetición con redondeo. |
| R18 | [`csv-import-postgres.mjs:436–439,455–484`](../tests/integration/csv-import-postgres.mjs#L455-L484), últimas cotizaciones e histórico usan USD comprobado; [`monthly-summary-loader.test.ts:118–135`](../tests/unit/dashboard/monthly-summary-loader.test.ts#L118-L135) y [E2E mensual COP](../tests/e2e/monthly-portfolio-summary.spec.ts#L245-L315), reglas mensuales separadas. |
| R19 | [`parsers-real.test.ts:93–102,158–164`](../tests/unit/csv/parsers-real.test.ts#L93-L102), una compra y una venta, saldo cero y fecha intradía preservada. |
| R20 | [`parsers-real.test.ts:104–116,175–186`](../tests/unit/csv/parsers-real.test.ts#L104-L116), remanente 6 → 0 e IDs distintos. |
| R21 | [`parsers-real.test.ts:119–155,189–227`](../tests/unit/csv/parsers-real.test.ts#L189-L227), continuidad, moneda e identidad insuficientes como incidencias. |
| R22 | [`parsers-real.test.ts:23–37,119–137,230–255`](../tests/unit/csv/parsers-real.test.ts#L119-L137), comisión una vez, apertura independiente preservada y dividendos. |

### Evidencia y cierre

- **C1/C4:** `init-quick.mjs` ya pasó en esta sesión; `git diff --check 5c8976e 3d81c31` no reportó incidencias. No se inició `node init-full.mjs`: el cierre se hará sobre la futura integración. No se repitió `pnpm test:run`.
- **C2/C3:** `0017`–`0019`, la serie mensual COP y la comparación anual no se modifican en el delta. C3 queda pendiente por los hallazgos arriba. **C5:** esta ronda solo añade al informe. **C6:** se verificó el mapa de pruebas anterior; la cobertura nueva del legado y de eToro está en `tests/` y quedan las brechas señaladas.
- **Evidencia del implementador, no repetida en esta ronda:** siete regresiones rojas y luego 117/117 dirigidas, actualización y concurrencia en PostgreSQL/PostgREST local, `deno check`, tres pruebas Deno, lint sin errores y OpenSpec válido. Los E2E de esta versión estaban en otro proceso y su resultado no forma parte de esta ronda. El XLSX real de eToro sigue aplazado.

**Veredicto sobre `3d81c31`: RECHAZADO.** La revisión de código de este delta terminó. Los hallazgos quedan registrados antes del cambio de base; corresponde repetir la verificación de cierre sobre la futura versión corregida e integrada.
