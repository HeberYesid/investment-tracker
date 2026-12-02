## MODIFIED Requirements

### Requirement: Asset price history backfill

El lote diario `sync-asset-prices-history` (00:30 UTC) DEBE (MUST) sincronizar Yahoo para los activos con símbolo vinculado. Conserva el histórico USD de hasta dos años en `market_prices` con `source = 'PRICE_HISTORY'`. Para activos COP con operaciones vigentes, guarda por separado los cierres ajustados de las dos ventanas del último mes completo, con COP confirmado por Yahoo y el equivalente en USD calculado con la TRM oficial vigente en la fecha de la cotización. Un fallo por símbolo no detiene el lote.

#### Scenario: Backfill inserts historical rows for held assets
- **WHEN** se ejecuta el lote y Yahoo devuelve 520 cierres ajustados en USD para cada uno de dos activos USD con símbolos vinculados
- **THEN** se guardan las filas `PRICE_HISTORY` con los importes y fechas del proveedor en el histórico USD existente.

#### Scenario: Re-running the backfill is a no-op for existing dates
- **WHEN** la sincronización recibe dos veces las mismas cotizaciones, incluidas dos ejecuciones COP concurrentes
- **THEN** cada cierre COP verificable queda guardado una sola vez por activo, símbolo y fecha UTC; la deduplicación USD conserva su comportamiento.

#### Scenario: Single symbol failure does not abort the batch
- **WHEN** Yahoo devuelve 404 para uno de los símbolos y datos válidos para otro
- **THEN** el lote mantiene un diagnóstico del símbolo fallido y sincroniza el símbolo con datos válidos.

#### Scenario: Asset with no yahoo_symbol is skipped
- **WHEN** un activo no tiene vínculo a un símbolo de Yahoo
- **THEN** el lote omite el activo y no busca por ticker ni lo sustituye por otro instrumento.

#### Scenario: Empty portfolio
- **WHEN** no hay activos elegibles para el lote
- **THEN** termina sin guardar cotizaciones.

#### Scenario: Histórico COP anterior y posición ya vendida
- **WHEN** el activo COP tiene operaciones vigentes y estaba abierto al inicio o cierre del último mes, se cerró después de uno de esos cortes y ya hay filas con fuente `PRICE_HISTORY` etiquetadas USD
- **THEN** la sincronización guarda los cierres COP verificados disponibles en las ventanas del mes sin reutilizar ni sobrescribir las filas antiguas.

#### Scenario: El proveedor no confirma moneda o identidad
- **WHEN** la divisa o el símbolo de Yahoo faltan o contradicen el vínculo COP registrado en el catálogo
- **THEN** no se guarda un cierre COP para ese activo.

#### Scenario: TRM faltante, inválida o ambigua
- **WHEN** la fuente oficial no devuelve una TRM COP positiva y no ambigua que cubra la fecha de una cotización
- **THEN** esa cotización no se guarda como convertida a USD y es posible incorporarla en otra ejecución si aparece la tasa válida. Nunca se usa la tasa actual ni se inventa una tasa para cubrir el hueco.
