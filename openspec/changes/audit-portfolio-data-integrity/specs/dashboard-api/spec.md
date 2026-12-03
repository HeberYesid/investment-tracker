## MODIFIED Requirements

### Requirement: Dashboard data loader

El cargador compartido DEBE (MUST) entregar `trades` con todas las operaciones vigentes de un mismo portafolio y sus metadatos de activo y bróker; `latestMarketPrices` con la última cotización elegible por activo sin demora vigente; e histórico elegible completo para el intervalo consultado. Las lecturas necesarias usan el mínimo de consultas compatibles con su completitud y no consultan `portfolio_snapshots`. Si no se puede verificar una entrada, el cálculo afectado no recibe un subconjunto como si fuera definitivo.

#### Scenario: Portfolio with no trades
- **WHEN** la lectura completa de un portafolio confirma cero operaciones vigentes
- **THEN** el bundle contiene operaciones y últimas cotizaciones vacías, y el dashboard conserva la respuesta vacía legítima.

#### Scenario: Portfolio with trades and no market data
- **WHEN** se leen todas las operaciones del portafolio y se confirma que no hay filas de `market_prices` elegibles
- **THEN** el bundle contiene todas las operaciones y cotizaciones vacías; se mantiene el respaldo existente para datos realmente ausentes.

#### Scenario: Operaciones y precios más allá del límite
- **WHEN** hay 1.001 compras vigentes de USD 100, con una cotización elegible de USD 100 por unidad, y más de 1.000 cotizaciones elegibles para evolución
- **THEN** resumen, agregado y otros consumidores reciben las 1.001 compras, la valoración esperada es USD 100.100 y la evolución puede emplear las cotizaciones posteriores al primer bloque.

#### Scenario: Fallo de una lectura o cambios concurrentes
- **WHEN** falla una parte de la lectura o los datos cambian sin que pueda verificarse un conjunto coherente
- **THEN** ningún cálculo afectado publica un subtotal, cero o serie como resultado exitoso; se devuelve el error estándar o el estado no disponible correspondiente.
