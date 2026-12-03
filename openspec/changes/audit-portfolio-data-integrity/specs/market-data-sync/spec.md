## ADDED Requirements

### Requirement: Yahoo benchmark history requires explicit USD

El histórico de Yahoo para el benchmark DEBE (MUST) persistir solo puntos con moneda USD explícita en el fallback de `sync-prices` y en `POST /api/v1/admin/sync/benchmark-backfill`.

#### Scenario: Benchmark en USD y moneda inválida
- **WHEN** Yahoo devuelve un punto de benchmark en USD explícito, en COP, en otra moneda o sin moneda
- **THEN** ambos consumidores conservan el punto USD sin conversión y señalan los demás casos sin persistir el punto afectado.

#### Scenario: Benchmark con identidad no confirmada
- **WHEN** Yahoo devuelve una serie en USD sin el símbolo solicitado o con otro símbolo
- **THEN** ninguno de los dos consumidores escribe esa serie como histórico del benchmark.

### Requirement: Unverified legacy historical prices are excluded

Las cotizaciones históricas legadas sin evidencia suficiente de moneda y procedencia DEBEN (MUST) quedar fuera de las lecturas de valoración. La recuperación local preserva las filas originales y solo rehabilita o reemplaza puntos respaldados por evidencia específica.

#### Scenario: Legado marcado USD sin respaldo
- **WHEN** el histórico contiene USD comprobado, COP comprobable con FX aplicable y filas cuya única evidencia es la etiqueta USD que escribió el sincronizador anterior
- **THEN** se conservan los valores válidos, el COP solo se recupera con el importe y FX acreditados, y las filas dudosas se preservan aisladas sin corregirlas por su magnitud o por el ticker.

#### Scenario: Repetición de recuperación local
- **WHEN** se repite la recuperación sobre los mismos datos y evidencia locales
- **THEN** no se duplican cotizaciones elegibles ni se cambian filas sin evidencia, y la clasificación conserva la justificación por punto.

#### Scenario: Actualización de un cierre COP anterior a la evidencia de FX
- **WHEN** ya existe un `PRICE_HISTORY_VERIFIED` en COP sin referencia a la tasa de ese día
- **THEN** se preserva la fila original fuera de la valoración y el día sigue disponible para un cierre con FX aplicable, guardado por el escritor diario o por recuperación local.

## MODIFIED Requirements

### Requirement: Asset price history backfill

El sistema DEBE (MUST) mantener el backfill diario de `sync-asset-prices-history` a las 00:30 UTC para los activos vigentes elegibles con símbolo Yahoo. Cada punto de los últimos dos años con símbolo confirmado, precio y moneda verificables conserva `price`, `currency`, `observed_at` y `source: PRICE_HISTORY_VERIFIED`; `price_usd` coincide con el original en USD o usa FX COP→USD aplicable al corte. La escritura es idempotente por activo y día UTC; las incidencias se informan sin abortar los demás símbolos.

#### Scenario: Backfill inserts historical rows for held assets
- **WHEN** se ejecuta el cron y Yahoo devuelve aproximadamente 520 cierres elegibles en USD para cada uno de AAPL y MSFT
- **THEN** se inserta un `PRICE_HISTORY_VERIFIED` por activo y día UTC, con aproximadamente 1.040 puntos con precio original igual a `price_usd`.

#### Scenario: Re-running the backfill is a no-op for existing dates
- **WHEN** se ejecuta de nuevo para los mismos pares de activo y fecha que ya tienen una cotización elegible
- **THEN** no se duplican filas y el resultado reporta cero inserciones y los puntos omitidos.

#### Scenario: Single symbol failure does not abort the batch
- **WHEN** Yahoo responde 404 para MSFT y devuelve cierres elegibles para AAPL
- **THEN** la incidencia de MSFT se registra en la corrida, se guardan los puntos de AAPL y el fallo individual no convierte en `FAILED` una corrida que concluye.

#### Scenario: Asset with no yahoo_symbol is skipped
- **WHEN** el activo no tiene `yahoo_symbol`
- **THEN** ese activo no genera una consulta a Yahoo ni una incidencia.

#### Scenario: Empty portfolio
- **WHEN** no hay activos elegibles
- **THEN** el backfill guarda cero precios y termina con `status = "SUCCESS"` y `assets_processed = 0`.

#### Scenario: Cierre de COP con FX histórica
- **WHEN** Yahoo devuelve COP 40.000 y el corte dispone de tasa verificable COP→USD `1/4000`
- **THEN** se persiste `price: 40000`, `currency: "COP"` y `price_usd: 10`.

#### Scenario: Símbolo discrepante, FX ausente o moneda no admitida
- **WHEN** Yahoo devuelve otro símbolo o no lo informa, devuelve un cierre COP sin FX aplicable al corte (incluida una tasa únicamente posterior), o devuelve un cierre sin moneda o en moneda no admitida
- **THEN** no se persiste ese punto, se deja una incidencia explícita y se conservan los puntos elegibles de la corrida.
