## ADDED Requirements

### Requirement: Incomplete dashboard data is not rendered as definitive

Las páginas del dashboard y sus recargas DEBEN (MUST) indicar explícitamente el error o la indisponibilidad de los datos afectados cuando la lectura no sea verificable. Se conserva el estado vacío cuando se comprueba que no hay operaciones vigentes.

#### Scenario: El libro no pudo leerse por completo
- **WHEN** `/`, `/avanzado` o su recarga solicitan datos cuyo libro no se puede leer de forma completa
- **THEN** no aparecen KPI, posiciones ni gráficos calculados con un subconjunto, y se muestra el estado de error o de datos no disponibles.

#### Scenario: Resumen mensual separado
- **WHEN** solo falta la lectura de cotizaciones de un corte mensual y las demás entradas están completas
- **THEN** la tarjeta mantiene su comportamiento de corte no disponible sin eliminar los datos verificables del otro corte, de actividad ni del dashboard.
