## MODIFIED Requirements

### Requirement: S&P 500 benchmark chart

La comparación en `/avanzado` MUST representar ambas rentabilidades sobre las mismas fechas y partir de 100 en el primer corte común verificable. El resumen MUST usar el mismo fin de cobertura. Fuera de cobertura o sin dos cortes comunes válidos, la interfaz MUST informar la causa y no prolongar el índice ni inventar diferencias.

#### Scenario: Benchmark series available
- **WHEN** el portafolio y el S&P 500 tienen dos o más cortes comunes válidos
- **THEN** se ven dos líneas con leyenda, una base común de 100 y un resumen calculado para el mismo intervalo

#### Scenario: Benchmark not yet synced
- **WHEN** el S&P 500 no está disponible
- **THEN** se muestra el estado sin historial y se conservan las acciones de carga o sincronización vigentes para el contexto autorizado

#### Scenario: Cobertura parcial o agotada
- **WHEN** el índice empieza después del portafolio o termina antes que este
- **THEN** la comparación se limita al tramo común y el índice no se extiende como línea plana fuera del tramo

#### Scenario: Una observación común
- **WHEN** solo hay un corte común verificable
- **THEN** se informa que la cobertura es insuficiente y se omiten porcentajes y diferencias comparativos

### Requirement: Evolution chart historical-price disclosure

Evolución MUST distinguir cotización de mercado, valor estimado, dato no disponible y mes parcial. Los textos MUST estar en español y el aviso global sobre cotizaciones actuales MUST seguir siendo independiente.

#### Scenario: Series fully backed by historical market prices
- **WHEN** todos los cierres visibles se valoran con cotizaciones verificadas
- **THEN** la gráfica indica que los cierres usan cotizaciones de mercado

#### Scenario: Series still uses trade-price fallback for some points
- **WHEN** al menos un punto visible usa una estimación
- **THEN** la gráfica explica la estimación e identifica los puntos afectados al explorarlos

#### Scenario: Stale data banner remains visible
- **WHEN** una cotización actual está desactualizada aunque la serie histórica sea verificable
- **THEN** el aviso global de cotización desactualizada se mantiene

## ADDED Requirements

### Requirement: Time chart axes and dates

Las gráficas temporales MUST mantener legibles las cifras de los ejes, usar la fecha civil informada y mostrar huecos sin unirlos mediante una curva engañosa.

#### Scenario: Cifras grandes y fecha en Colombia
- **WHEN** una serie contiene importes de más de un millón, un cierre el 31 de enero y un período sin valoración
- **THEN** el eje se lee completo en escritorio y móvil, el detalle conserva el día 31 en Colombia y el hueco no se dibuja como una valoración continua

### Requirement: Chart PNG export

El botón PNG MUST exportar la gráfica disponible con sus datos y leyenda aplicable, usando las dimensiones de la gráfica y manteniendo visibles los textos.

#### Scenario: Se exporta la comparación completa
- **WHEN** se exporta la comparación con dos líneas y dos iconos de leyenda
- **THEN** el PNG contiene el gráfico y su leyenda y no es una imagen de 28 × 28 píxeles de un icono

#### Scenario: Se exportan evolución y distribución
- **WHEN** se usa PNG en Evolución o en una dimensión elegida de Distribución
- **THEN** el archivo refleja los puntos o porciones visibles y sus ejes o leyenda aplicables
