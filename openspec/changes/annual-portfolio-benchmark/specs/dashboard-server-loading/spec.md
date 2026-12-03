# Delta de carga del dashboard en servidor

## MODIFIED Requirements

### Requirement: Dashboard server-rendered with single aggregated data load

La ruta `src/app/page.tsx` MUST ser un Server Component asíncrono que resuelva el usuario y el portafolio en servidor y renderice los datos reales del dashboard en el HTML inicial. MUST llamar una única vez a `loadDashboardAggregate()`, que ejecuta `loadDashboardData` una vez por solicitud y calcula `summary`, `evolution`, `returns` y `snapshot` reutilizando los mismos `holdings`. El HTML inicial MUST mostrar las tarjetas de resumen como contenido principal en lugar de «Cargando…»; los gráficos se montan al hidratar. `/avanzado` MUST cargar el resultado de la comparación anual en servidor mediante un único cargador de esa vista, sin calcular el agregado de Inicio.

#### Scenario: Authenticated user loads the dashboard
- **WHEN** un usuario autenticado solicita `/` y su portafolio tiene operaciones y cotizaciones
- **THEN** el HTML inicial incluye `SummaryCards` con los valores de patrimonio y P/L calculados y no muestra un estado cliente de carga del resumen

#### Scenario: Empty portfolio
- **WHEN** un usuario autenticado sin operaciones solicita `/`
- **THEN** el HTML inicial muestra las acciones de estado vacío sin una cascada de peticiones desde el navegador

#### Scenario: Charts hydrate after JS
- **WHEN** el HTML de Inicio llega con el resumen y carga el JavaScript del cliente
- **THEN** `EvolutionChart` se monta mediante `next/dynamic` con los datos ya disponibles en sus props, sin volver a solicitarlos

#### Scenario: Carga inicial de la comparación anual
- **WHEN** una sesión con portafolio activo solicita `/avanzado` y hay historial
- **THEN** el HTML renderizado en servidor contiene la tabla anual y sus datos, sin esperar una petición del cliente al agregado ni montar los gráficos anteriores de la vista

### Requirement: Aggregated dashboard endpoint for client reload

`GET /api/v1/dashboard/aggregate` MUST servir la recarga de Inicio en una petición y con una sola carga de datos. MUST conservar los campos `summary`, `evolution`, `returns`, `distribution`, `snapshot` y `comparison` del modo completo, el modo `scope=advanced` y la caché vigente (`Cache-Control: private, no-store`). Los endpoints anteriores de resumen, evolución, rentabilidad, distribución y snapshot MUST seguir funcionando.

#### Scenario: Client reload issues one request
- **WHEN** el usuario solicita recargar los datos de Inicio (por ejemplo, con el botón de reintento)
- **THEN** el cliente realiza exactamente una petición a `/api/v1/dashboard/aggregate` y recibe juntos los datos del modo completo

#### Scenario: Aggregate response shape
- **WHEN** un usuario autenticado solicita `/api/v1/dashboard/aggregate`
- **THEN** el JSON conserva `summary`, `evolution`, `returns`, `distribution`, `snapshot` y `comparison` con sus contratos vigentes

#### Scenario: Aggregate in snapshot-only mode
- **WHEN** un usuario autenticado solicita `/api/v1/dashboard/aggregate?scope=advanced`
- **THEN** la respuesta sigue devolviendo solo `snapshot`

## ADDED Requirements

### Requirement: Reintento de la comparación anual

El reintento de `/avanzado` MUST solicitar de nuevo la vista privada y su resultado anual sin usar el endpoint agregado.

#### Scenario: Reintento de la comparación anual
- **WHEN** el usuario reintenta tras un error de carga en `/avanzado`
- **THEN** la vista recupera el resultado anual en servidor sin invocar los endpoints de Inicio
