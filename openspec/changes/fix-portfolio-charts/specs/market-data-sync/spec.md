## MODIFIED Requirements

### Requirement: Asset price history backfill

El proceso diario de historial, programado a las 00:30 UTC, MUST consultar hasta dos años de cotizaciones diarias de Yahoo para activos elegibles con vínculo de cotización. MUST conservar moneda y precio originales y persistir su equivalente comprobado en USD. MUST registrar los fallos por activo sin detener el lote. Una repetición MUST conservar una sola cotización verificada por activo y fecha.

#### Scenario: Backfill inserts historical rows for held assets
- **WHEN** Yahoo devuelve puntos en USD para dos activos elegibles
- **THEN** cada punto elegible se guarda con su precio original y equivalente en USD, identificable como histórico verificado

#### Scenario: Re-running the backfill is a no-op for existing dates
- **WHEN** se repiten o coinciden dos sincronizaciones para las mismas fechas
- **THEN** existe una sola fila verificada por activo y fecha, y las filas legadas no se reescriben

#### Scenario: Single symbol failure does not abort the batch
- **WHEN** un símbolo falla y otro devuelve precios válidos
- **THEN** la ejecución informa el fallo del primero y guarda el historial elegible del segundo

#### Scenario: Asset with no yahoo_symbol is skipped
- **WHEN** un activo carece de vínculo de cotización elegible
- **THEN** la sincronización lo omite sin consultar un símbolo inferido

#### Scenario: Empty portfolio
- **WHEN** el lote no tiene activos elegibles
- **THEN** finaliza con cero cotizaciones nuevas

#### Scenario: Conversión con tasa histórica válida
- **WHEN** Yahoo devuelve COP 40.000 y la tasa elegible para esa fecha es 0,00025 USD por COP
- **THEN** el precio original queda en COP y el equivalente guardado es USD 10

#### Scenario: Moneda o conversión desconocida
- **WHEN** falta la moneda confirmada o falta una tasa COP→USD elegible para la fecha
- **THEN** no se guarda un equivalente histórico falso y se informa el motivo
