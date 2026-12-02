## MODIFIED Requirements

### Requirement: Asset price history backfill

El lote diario `sync-asset-prices-history` (00:30 UTC) DEBE (MUST) sincronizar Yahoo para los activos con símbolo vinculado. El histórico general conserva hasta dos años de cierres originales, su moneda confirmada y su equivalente comprobado en USD en `market_prices` con `source = 'PRICE_HISTORY_VERIFIED'`. Para activos COP con operaciones vigentes, guarda por separado los cierres ajustados de las dos ventanas del último mes completo, con COP confirmado por Yahoo y el equivalente en USD calculado con la TRM oficial vigente en la fecha de la cotización. Un fallo por símbolo no detiene el lote.

#### Scenario: Backfill inserts historical rows for held assets
- **WHEN** se ejecuta el lote y Yahoo devuelve cierres en USD para dos activos USD con símbolos vinculados
- **THEN** cada cierre original elegible se guarda como `PRICE_HISTORY_VERIFIED`, con la moneda y las fechas del proveedor.

#### Scenario: Re-running the backfill is a no-op for existing dates
- **WHEN** la sincronización recibe dos veces las mismas cotizaciones, incluidas dos ejecuciones COP concurrentes
- **THEN** el histórico general mantiene una fila verificada por activo y día UTC sin reescribir las filas legadas; la serie mensual mantiene una fila por activo, símbolo y día UTC.

#### Scenario: Single symbol failure does not abort the batch
- **WHEN** Yahoo devuelve 404 para uno de los símbolos y datos válidos para otro
- **THEN** el lote mantiene un diagnóstico del símbolo fallido y sincroniza el símbolo con datos válidos.

#### Scenario: Asset with no yahoo_symbol is skipped
- **WHEN** un activo no tiene vínculo a un símbolo de Yahoo
- **THEN** el lote omite el activo y no busca por ticker ni lo sustituye por otro instrumento.

#### Scenario: Empty portfolio
- **WHEN** no hay activos elegibles para el lote
- **THEN** termina sin guardar cotizaciones.

#### Scenario: Conversión con tasa histórica válida
- **WHEN** Yahoo devuelve un cierre original de COP 40.000 y el histórico general tiene una tasa elegible de 0,00025 USD por COP
- **THEN** el histórico general guarda COP 40.000 y USD 10; la serie mensual sigue usando el cierre ajustado y la TRM oficial.

#### Scenario: Moneda o conversión desconocida
- **WHEN** falta la moneda confirmada o una tasa COP→USD elegible para el histórico general
- **THEN** el histórico general informa la omisión sin guardar un equivalente no verificable.

#### Scenario: Histórico COP anterior y posición ya vendida
- **WHEN** el activo COP tiene operaciones vigentes y estaba abierto al inicio o cierre del último mes, se cerró después de uno de esos cortes y ya hay filas con fuente `PRICE_HISTORY` etiquetadas USD
- **THEN** la sincronización guarda los cierres COP verificados disponibles en las ventanas del mes sin reutilizar ni sobrescribir las filas antiguas.

#### Scenario: El proveedor no confirma moneda o identidad
- **WHEN** la divisa o el símbolo de Yahoo faltan o contradicen el vínculo COP registrado en el catálogo
- **THEN** no se guarda un cierre COP para ese activo.

#### Scenario: TRM faltante, inválida o ambigua
- **WHEN** la fuente oficial no devuelve una TRM COP positiva y no ambigua que cubra la fecha de una cotización
- **THEN** esa cotización no se guarda como convertida a USD y es posible incorporarla en otra ejecución si aparece la tasa válida. Nunca se usa la tasa actual ni se inventa una tasa para cubrir el hueco.
