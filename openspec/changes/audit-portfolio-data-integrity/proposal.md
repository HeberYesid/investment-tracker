# Integridad de importaciones y valoración del portafolio

## Why

La auditoría reprodujo cinco fallos de prioridad alta con datos sintéticos: una confirmación puede duplicar operaciones, el límite de lectura puede ocultar operaciones y filas importadas, y el histórico y los cierres de eToro pueden dejar saldos incorrectos. Se requiere que el sistema detecte los datos incompletos o no verificables antes de confirmarlos o usarlos para valorar el portafolio.

## What Changes

- Confirmar cada importación mediante una transacción que conserve el éxito parcial previsto y deje un conflicto explícito cuando una confirmación anterior no pueda reconciliarse automáticamente (#1).
- Completar la lectura del libro y del histórico consumidos por el dashboard, o indicar que los datos afectados no están disponibles (#2).
- Conservar todas las filas producidas en la vista previa y comprobar su integridad en el guardado, el detalle y la confirmación, incluidos los archivos ya previsualizados (#3).
- Conservar la moneda de los cierres de Yahoo, convertir COP con FX de fecha aplicable y excluir del cálculo los precios históricos legados de procedencia dudosa (#4).
- Reconstruir cierres totales y parciales de eToro con evidencia suficiente y exponer los demás como incidencias de importación (#5).

## Requirements (EARS)

### R1 — Una confirmación por importación (#1)

CUANDO dos solicitudes confirman el mismo `import_id` o se reintenta una confirmación `COMMITTED`, el sistema DEBE registrar un único resultado duradero para esa importación, con HTTP 409 para la solicitud que encuentra el cierre confirmado.

### R2 — Reversión del fallo fatal (#1)

SI ocurre un fallo fatal tras persistir un lote y antes de cerrar la confirmación ENTONCES el sistema DEBE revertir las escrituras de la confirmación para permitir un reintento sin duplicados.

### R3 — Éxito parcial con el contrato vigente (#1)

CUANDO concluye una confirmación con filas procesables y errores recuperables, el sistema DEBE responder HTTP 200 con `{import_id, status, imported, errors: string[]}`, con el total realmente persistido, los errores explícitos y estado `COMMITTED` si se insertó al menos una operación o `FAILED` si no se insertó ninguna.

### R4 — Alcance de la confirmación (#1)

MIENTRAS se confirma una importación, el sistema DEBE restringir las escrituras al usuario autenticado con rol de escritura, al portafolio autorizado y a las filas de ese `import_id`, sin deduplicar operaciones de archivos distintos.

### R5 — Importación legada con operaciones parciales (#1)

SI una importación `PREVIEWED` ya tiene operaciones asociadas por `source_file_id` ENTONCES el sistema DEBE bloquear la confirmación con un conflicto explícito que requiera reconciliación y preserve las operaciones y el estado existentes.

### R6 — Libro del dashboard completo y coherente (#2)

CUANDO cualquier consumidor del cargador del dashboard solicita el libro de un portafolio, el sistema DEBE usar todas sus operaciones vigentes de una lectura coherente, aunque haya más de 1.000, y excluir las eliminadas y las de otros portafolios.

### R7 — Lectura no verificable (#2)

SI la lectura necesaria para un cálculo del dashboard falla o no se puede verificar como completa ENTONCES el sistema DEBE mostrar un error o marcar la métrica afectada como no disponible, sin publicar un parcial, una serie aparentemente completa ni un vacío falso.

### R8 — Vacío legítimo (#2)

CUANDO la lectura completa confirma que el portafolio no tiene operaciones vigentes, el sistema DEBE conservar la respuesta y el estado vacío vigentes.

### R9 — Histórico del dashboard completo (#2)

CUANDO el dashboard carga precios históricos para evolución, el sistema DEBE recuperar todas las cotizaciones elegibles del intervalo consultado, incluso las que quedan después del límite de una respuesta.

### R10 — Vista previa íntegra (#3)

CUANDO se genera una vista previa, el sistema DEBE publicar una importación confirmable solo después de persistir el conjunto completo de filas producidas, con números, identificadores y conteos congruentes.

### R11 — Detalle íntegro de la importación (#3)

CUANDO se consulta el detalle de una importación completa, incluso una previsualizada antes del cambio, el sistema DEBE devolver sus filas válidas e inválidas en orden estable y sin omisiones por el límite de lectura.

### R12 — Confirmación de todo el conjunto válido (#3)

CUANDO se confirma una vista previa completa, el sistema DEBE reconciliar las decisiones con todas las filas válidas almacenadas y contabilizar cada candidata como operación insertada o error explícito.

### R13 — Discrepancia en la vista previa almacenada (#3)

SI faltan filas o candidatas, hay duplicados de identidad o el conjunto no coincide con los conteos esperados ENTONCES el sistema DEBE señalar la discrepancia en el detalle o confirmación afectados, sin devolver un detalle completo aparente ni cerrar la importación.

### R14 — Moneda y FX del histórico para activos (#4)

CUANDO Yahoo informa un cierre válido en USD o en COP con una tasa histórica aplicable verificable, el sistema DEBE guardar la moneda y el precio originales junto al equivalente en USD al corte del punto (por ejemplo, COP 40.000 y USD 10 con COP→USD `1/4000`).

### R15 — Histórico sin moneda o FX comprobables (#4)

SI falta la moneda del histórico de Yahoo, no se admite la moneda o no hay una tasa histórica aplicable para COP ENTONCES el sistema DEBE excluir el precio afectado de la persistencia y registrar la incidencia en la sincronización.

### R16 — Benchmark histórico en USD (#4)

CUANDO se rellena el histórico del benchmark de Yahoo, el sistema DEBE aceptar únicamente cotizaciones con moneda USD explícita en el fallback de `sync-prices` y en `POST /api/v1/admin/sync/benchmark-backfill`.

### R17 — Precios históricos legados dudosos (#4)

SI una cotización histórica legada etiquetada USD no tiene evidencia suficiente de moneda y procedencia ENTONCES el sistema DEBE aislarla de las lecturas de valoración, con una recuperación local reproducible basada en evidencia y sin sobreescribir ni borrar por heurística.

### R18 — Consumo de histórico verificado (#4)

CUANDO el dashboard valora una posición con un precio histórico elegible, el sistema DEBE usar el `price_usd` verificado en últimas cotizaciones y evolución, mientras el resumen mensual conserva su elegibilidad más restrictiva de activo y cotización en USD.

### R19 — Cierre total verificable de eToro (#5)

CUANDO el extracto permite verificar la identidad de una posición larga y las fechas, cantidades y valores de su apertura y cierre total, el sistema DEBE representar la posición con una sola apertura y una sola venta por la cantidad cerrada, aunque ambas hojas documenten los mismos eventos.

### R20 — Cierre parcial verificable de eToro (#5)

CUANDO el extracto verifica uno o más cierres parciales y, si cambia el ID, el vínculo de continuidad del remanente, el sistema DEBE registrar una sola apertura original y una venta por cada cantidad efectivamente cerrada, dejando el remanente correcto.

### R21 — Cierre de eToro no reconstruible (#5)

SI faltan datos comprobables de identidad, fecha, unidades, precio o moneda del cierre, o las hojas se contradicen ENTONCES el sistema DEBE producir una incidencia visible asociada a la fila o posición sin emitir una venta inventada ni una compra adicional inferida de ese cierre.

### R22 — Actividad válida de eToro (#5)

CUANDO un extracto contiene aperturas o dividendos verificables y comisiones asociadas representables, el sistema DEBE conservar esa actividad sin duplicarla al cruzar hojas ni sumar otra vez un cargo suelto ya reflejado.

## Capabilities

### New Capabilities

- `etoro-position-import`: reconstrucción comprobable de posiciones y tratamiento de incidencias en extractos eToro.

### Modified Capabilities

- `csv-import-batching`: confirmación transaccional, integridad de filas y contrato real de éxito y errores.
- `dashboard-api`: conjunto completo y coherente de entradas del cargador compartido y respuesta ante fallo de lectura.
- `dashboard-server-loading`: presentación de datos no disponibles en las páginas y recarga del dashboard.
- `market-data-sync`: persistencia de precios históricos con moneda, FX verificable y recuperación de legado; histórico del benchmark en USD.
- `market-prices-latest-query`: exclusión de precios históricos sin evidencia suficiente del acceso a últimas cotizaciones.
- `portfolio-evolution`: selección de cotizaciones históricas elegibles antes del respaldo existente.

## Impact

- Supabase: migraciones nuevas y pruebas locales para la escritura por importación, lecturas completas y elegibilidad del histórico. Se mantienen RLS y roles actuales.
- API y UI: mismos contratos de éxito para CSV y dashboard; conflictos y falta de datos explícitos en los flujos existentes. El resumen mensual mantiene su regla USD-only.
- Edge Functions: cambios acotados a las dos consumidoras del histórico de Yahoo y a la invalidación de precios correspondiente. Sin nuevas dependencias ni servicios de pago.

## Out of scope

- Hallazgo #6 (comparación anual/TWR), cambios a fórmulas y demás hallazgos de prioridad media.
- Cambios generales a permisos, cron y administración de sincronización; soporte nuevo para otros instrumentos o monedas de eToro no representables en el libro actual.
- Despliegue, escritura o saneamiento remoto, correcciones masivas de datos, deduplicación entre archivos distintos y cambio a almacenamiento local.

Esta especificación requiere aprobación humana antes de implementar código, pruebas o migraciones. La comprobación del formato real de eToro y la revisión independiente quedan para las tareas posteriores a la aprobación.
