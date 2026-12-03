## MODIFIED Requirements

### Requirement: Efficient latest market prices accessor

El acceso `get_latest_market_prices(p_asset_ids uuid[])` DEBE (MUST) devolver como máximo la cotización elegible más reciente por activo, excluyendo las que tienen demora futura y el histórico sin evidencia suficiente antes de elegir esa última fila. El cargador usa este acceso, que conserva `DISTINCT ON (asset_id)` y el orden por activo y fecha para aprovechar el índice, sin transferir todo el histórico al cliente.

#### Scenario: One price per asset
- **WHEN** se consultan 20 activos con 90 días de histórico elegible por activo
- **THEN** se devuelven exactamente 20 cotizaciones, una por activo.

#### Scenario: Delayed prices are excluded
- **WHEN** la cotización más reciente de un activo tiene demora futura y una anterior es elegible
- **THEN** se devuelve la anterior elegible.

#### Scenario: Empty asset list
- **WHEN** se solicita una lista vacía de activos
- **THEN** el cargador no hace la llamada al acceso de precios y devuelve una lista vacía.

#### Scenario: Histórico legado no verificable
- **WHEN** el precio más reciente de un activo es un histórico legado sin moneda acreditada y existe un precio verificable anterior
- **THEN** se devuelve ese precio anterior con su `price_usd`; si no existe ninguno elegible no se devuelve una cotización de mercado para ese activo.
