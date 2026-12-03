## MODIFIED Requirements

### Requirement: Evolution series uses historical market prices per bucket

Por cada activo abierto al corte, la evolución DEBE (MUST) usar el `price_usd` del cierre elegible más reciente (`PRICE_HISTORY_VERIFIED` o `PRICE_HISTORY`) con `observed_at <= bucketDate`. El valor del corte es la suma de cantidad abierta por ese precio. Sin histórico elegible al corte, se conserva el último precio de operación `BUY` o `SELL` vigente hasta esa fecha; `DIVIDEND`, `FEE`, `TRANSFER_IN` y `TRANSFER_OUT` no aportan precio de respaldo. El histórico legado sin moneda acreditada o sin evidencia de FX aplicable para COP se excluye de la selección.

#### Scenario: Held asset has historical prices for every bucket
- **WHEN** un activo comprado antes de enero se mantiene hasta abril y existe un cierre histórico elegible de fin de mes en cada corte
- **THEN** cada punto usa el `price_usd` de su cierre histórico correspondiente.

#### Scenario: Asset is bought mid-series
- **WHEN** se compra X el 15 de febrero y hay cierres elegibles para X desde febrero
- **THEN** enero no incluye X; febrero, marzo y abril valoran las unidades abiertas de X con sus respectivos cierres.

#### Scenario: Asset has no historical price for some buckets
- **WHEN** no hay cierres elegibles para enero y febrero y sí para marzo y abril
- **THEN** enero y febrero usan el respaldo por última compra o venta y marzo y abril usan sus precios históricos.

#### Scenario: DIVIDEND does not corrupt the fallback price
- **WHEN** la última compra fue a USD 100 y después hay un dividendo con `price_usd = 0`, sin histórico elegible
- **THEN** el respaldo usa USD 100 por unidad, sin tomar el precio del dividendo.

#### Scenario: Asset is fully sold mid-series
- **WHEN** se vende todo un activo en febrero
- **THEN** su cantidad no aporta al valor desde marzo, aunque siga habiendo cotizaciones para ese activo.

#### Scenario: Cierre convertido y cierre legado dudoso
- **WHEN** hay un cierre elegible de COP 40.000 convertido a USD 10 y otro posterior sin moneda comprobable dentro del mismo corte
- **THEN** la evolución valora a USD 10 por unidad; si no queda histórico elegible usa el respaldo existente y marca la serie estimada.
