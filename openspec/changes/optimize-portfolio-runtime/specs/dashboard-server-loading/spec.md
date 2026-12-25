## MODIFIED Requirements

### Requirement: Dashboard server-rendered with single aggregated data load

La ruta principal MUST resolver el contexto en el servidor y usar una sola carga agregada para los datos visibles. La proyección de página MUST entregar HTML inicial con el resumen calculado y la evolución lista para hidratar, sin exigir el cálculo del snapshot completo ni de rendimientos desglosados. La vista avanzada MUST conservar la carga única de su snapshot. El endpoint público de agregado mantiene su contrato.

#### Scenario: Usuario autenticado
- **WHEN** se abre el panel con operaciones y precios
- **THEN** el HTML inicial contiene el patrimonio y resultado calculados, con una sola lectura de operaciones y sin carga posterior del resumen

#### Scenario: Portafolio vacío
- **WHEN** se abre un portafolio sin operaciones
- **THEN** aparece la acción de inicio en el HTML sin peticiones encadenadas del cliente

#### Scenario: Hidratación del gráfico
- **WHEN** se carga el JavaScript del panel
- **THEN** el gráfico diferido usa la serie recibida sin solicitar datos de nuevo

#### Scenario: Vista avanzada
- **WHEN** se solicita el agregado avanzado
- **THEN** una sola carga proporciona su snapshot completo con benchmark cuando está disponible
