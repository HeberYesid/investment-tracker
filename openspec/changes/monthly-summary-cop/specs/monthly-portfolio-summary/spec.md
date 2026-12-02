## MODIFIED Requirements

### Requirement: R3 — Valor de las posiciones en USD
La valoración verificable de cada corte DEBE (MUST) sumar en USD las unidades abiertas por activo y bróker multiplicadas por su cotización histórica elegible en USD o convertida de COP a USD. Excluye efectivo, costo, comisiones, dividendos e ingresos por ventas. Si el libro es válido, tiene historial al corte y no tiene posiciones abiertas, el valor es USD 0.

#### Scenario: Mismo activo en distintos brókeres
- **WHEN** existen tenencias fraccionarias del mismo activo en dos brókeres, y los registros también incluyen dividendos y comisiones
- **THEN** se usan ambas cantidades abiertas y el precio histórico de ese activo con la precisión de los decimales cargados, sin sumar los importes de dividendos o comisiones.

#### Scenario: Posición cerrada
- **WHEN** una posición abierta al inicio se vende por completo durante el mes y únicamente existe una cotización elegible para el inicio
- **THEN** se valora el inicio con dicha cotización y, si no quedan otras posiciones, el cierre muestra USD 0 sin requerir precio del activo vendido ni sumar el importe de la venta. Si ya estaba cerrada antes del mes, no requiere precios en ninguno de los cortes.

#### Scenario: Mes sin operaciones en un portafolio mixto
- **WHEN** se mantienen dos unidades de un activo USD y diez de un activo COP durante todo el mes; en el corte inicial los cierres son USD 100 y COP 4.000 por unidad, y en el final USD 110 y COP 6.000, con TRM de COP 4.000 y COP 3.000 por USD respectivamente
- **THEN** la tarjeta muestra USD 210 de valor inicial, USD 240 de valor final, +USD 30 de cambio y todos los conteos en cero.

### Requirement: R4 — Cotización histórica elegible
El cálculo DEBE (MUST) usar solo la cotización histórica elegible más reciente por activo, con precio positivo y fecha UTC en el día del corte o los siete días calendario anteriores. Para catálogo USD se exige `PRICE_HISTORY_VERIFIED` o `PRICE_HISTORY` legada elegible, en USD; para catálogo COP se exige un cierre ajustado confirmado en COP, vinculado al símbolo del activo y convertido con la TRM vigente en la fecha de la cotización. Se excluyen precios actuales, posteriores al corte, de operación y arrastrados del gráfico.

#### Scenario: Selección y ventana exactas
- **WHEN** hay cotizaciones el día del corte y siete y ocho días antes, y también una cotización a las 00:00 UTC del día posterior
- **THEN** se usa la cotización válida más reciente del día de corte; sin cotización válida posterior dentro de la ventana se admite la de siete días antes, pero nunca la de ocho días ni la del día posterior.

#### Scenario: Historial largo truncado
- **WHEN** el resultado histórico largo del gráfico se trunca antes de los cierres recientes, pero hay cotizaciones elegibles guardadas dentro de las ventanas de ambos cortes
- **THEN** la tarjeta usa los cierres elegibles de las ventanas, sin depender del tramo devuelto al gráfico ni cambiar sus datos o respaldo actual.

#### Scenario: Fin de mes sin negociación
- **WHEN** el corte cae un sábado y la última cotización COP elegible es del viernes anterior, con una TRM del viernes distinta a la del sábado
- **THEN** se usa el precio del viernes convertido con la TRM vigente el viernes.

### Requirement: R5 — Cero, historial insuficiente y errores
Un corte sin historial verificable, con libro inválido o con una posición abierta sin moneda admitida en el catálogo, sin precio elegible o sin conversión verificable DEBE (MUST) figurar como «No disponible», sin total parcial ni cero de reemplazo y sin ocultar un corte verificable o el conteo de actividad disponible.

#### Scenario: Primera operación durante el mes
- **WHEN** la primera operación vigente del portafolio ocurre durante el mes y hay un precio elegible para la posición al cierre
- **THEN** la tarjeta muestra el inicio como no disponible, el cierre calculado y la operación registrada.

#### Scenario: Falta una cotización o falla su lectura
- **WHEN** una posición abierta no tiene precio válido en uno de los cortes (solo hay precios fuera de ventana, otra fuente, otra moneda o datos inválidos), o falla la lectura interna de ese corte
- **THEN** ese corte figura como no disponible, sin sumar solo los activos con precio; el otro corte y la actividad permanecen visibles cuando son verificables.

#### Scenario: Libro inválido en un solo corte
- **WHEN** el libro era válido al inicio y una venta registrada durante el mes supera la cantidad disponible
- **THEN** el inicio conserva su valor, el cierre figura como no disponible y la venta sigue contando en la actividad; una operación inválida con fecha posterior al cierre no afecta esos resultados.

#### Scenario: Cierre COP mal etiquetado o moneda de catálogo desconocida
- **WHEN** el corte inicial contiene solo posiciones USD verificables y durante el mes se abre una posición de catálogo COP para la que solo hay filas antiguas etiquetadas USD, o bien falta su moneda de catálogo
- **THEN** el inicio conserva su valor, el cierre y el cambio figuran como no disponibles y la compra sigue contando; si esa posición se cerró antes del corte, no impide valorarlo. Un bróker o una operación en COP no impide valorar un activo cuyo catálogo indique USD.
