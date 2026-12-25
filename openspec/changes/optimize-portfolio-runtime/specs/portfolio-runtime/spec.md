## ADDED Requirements

### Requirement: Proyección del panel y filtros
El panel MUST limitar el cálculo y los datos de hidratación a los consumidos por la página y aislar los cambios de rango.

#### Scenario: Carga filtrada con posiciones
- **WHEN** se abre un rango con operaciones
- **THEN** se calcula una serie sin distribución, benchmark, comparación ni rendimientos desglosados y solo se entregan summary y evolution en initialPayload

#### Scenario: Dos cambios de rango consecutivos
- **WHEN** la primera respuesta llega después de la segunda
- **THEN** el gráfico corresponde a la última selección de la URL y no se repiten el resumen ni los cierres

### Requirement: Consultas según el resultado
Las lecturas actuales MUST omitir el historial de precios del portafolio y conservar el contrato de cada ruta y sus permisos.

#### Scenario: Valoraciones sin evolución
- **WHEN** se pide distribución, snapshot, agregado avanzado, resumen o rendimientos no anuales
- **THEN** no se solicita read_dashboard_price_history y el resultado coincide con la referencia

#### Scenario: Aislamiento
- **WHEN** se cambia de cuenta o portafolio con una solicitud anterior pendiente
- **THEN** la respuesta anterior no aparece en el nuevo contexto y la demo queda limitada a su portafolio fijo

#### Scenario: Cambios de datos
- **WHEN** termina una sincronización o se modifica una operación
- **THEN** se actualizan los datos afectados con las reglas vigentes de frescura y alertas

### Requirement: Equivalencia de la evolución incremental
El libro de una serie MUST aplicar cada movimiento válido una sola vez y conservar los resultados de cada corte.

#### Scenario: Compras diarias
- **WHEN** se calculan por separado las series diaria y mensual de 360 compras consecutivas de una unidad a 10 USD sin comisiones
- **THEN** cada serie aplica como máximo 360 movimientos y termina en 3.600 USD

#### Scenario: Identificador duplicado posterior
- **WHEN** un identificador se repite en una fecha posterior
- **THEN** los cortes anteriores conservan sus valores y los posteriores reflejan la misma incidencia que el libro de referencia

### Requirement: Cierres COP condicionados al plan
La consulta agrupada MUST superar la comprobación de equivalencia, permisos y bloques compartidos antes de reemplazar las consultas actuales.

#### Scenario: Plan favorable
- **WHEN** el candidato mantiene resultados y permisos sin aumentar bloques en los casos de referencia
- **THEN** se resuelven 40 parejas en apertura y cierre con dos solicitudes COP como máximo

#### Scenario: Plan insuficiente
- **WHEN** faltan planes o falla alguna condición de aceptación
- **THEN** se conserva la consulta por pareja y queda registrada la evidencia
