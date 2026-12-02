## Why

Las gráficas de Evolución y S&P 500 comparten una valoración que puede omitir cotizaciones, repetir meses y tratar como dólares precios históricos en otra moneda. La comparación también interpreta cambios de capital como rentabilidad; encontramos recortes de cifras, una exportación incorrecta y categorías de distribución duplicadas.

## What Changes

- Valorar las posiciones en cada cierre y mostrar el mes en curso como parcial cuando corresponda, con indicación clara de los datos estimados o no disponibles.
- Verificar moneda y procedencia del histórico, convertir COP con la tasa de la fecha cuando exista y proteger las lecturas de cotizaciones antiguas mal etiquetadas.
- Comparar rentabilidad del portafolio y del S&P 500 en un período común, descontando cambios de capital. Aplicar el mismo criterio a las dos vistas anuales que usan la serie histórica.
- Mostrar importes completos, fechas correctas y exportar el gráfico que se ve. Unificar categorías equivalentes sin modificar las referencias guardadas.

## Requirements

### R1 — Moneda histórica
CUANDO se sincronice una cotización histórica, el sistema DEBE guardar el precio original, su moneda confirmada y el equivalente en USD con una tasa válida de esa fecha si corresponde, o informar que no hay conversión verificable sin guardar un valor falso.

### R2 — Histórico anterior a la corrección
CUANDO una lectura encuentre una cotización histórica legada sin moneda verificable, el sistema DEBE excluirla de la valoración hasta verificarla con el proveedor, conservando el dato original y cualquier cotización elegible independiente.

### R3 — Calendario de evolución
CUANDO se calcule la evolución, el sistema DEBE valorar las posiciones al cierre de cada fecha solicitada dentro del historial activo, incluidos los períodos sin operaciones, con un punto parcial fechado hasta el día de consulta para el mes en curso.

### R4 — Calidad de la valoración
CUANDO falte una cotización elegible o la posición del corte no sea conciliable, el sistema DEBE distinguir una estimación, un valor no disponible y un cero real según las reglas del diseño.

### R5 — Rentabilidad sin confundir capital y ganancia
CUANDO se muestre rentabilidad histórica del portafolio, el sistema DEBE separar el rendimiento de las compras, ventas y transferencias, incluyendo dividendos y comisiones según el criterio del diseño y omitiendo porcentajes sin base fiable.

### R6 — Fechas comunes del S&P 500
CUANDO se compare con el S&P 500, el sistema DEBE usar el mismo inicio y fin para ambas series y para sus resúmenes, sin extender cotizaciones fuera de cobertura ni presentar una comparación si no hay dos fechas comunes válidas.

### R7 — Lectura de las gráficas temporales
CUANDO se rendericen Evolución y S&P 500, el sistema DEBE mostrar fechas civiles correctas, importes legibles y diferencias visibles entre observaciones y huecos, en escritorio y móvil.

### R8 — Exportaciones
CUANDO se use el botón PNG de una gráfica disponible, el sistema DEBE exportar el gráfico con sus ejes o porciones y la leyenda aplicable, con dimensiones acordes al gráfico visible.

### R9 — Categorías de distribución
CUANDO se agrupe por país o sector, el sistema DEBE sumar los valores de los alias equivalentes en una sola porción, mantener los valores desconocidos diferenciados y conservar el total y sus porcentajes.

## Capabilities

### Modified Capabilities

- `market-data-sync`: verificar moneda y normalización al sincronizar el historial y recuperar cotizaciones verificadas sin reescribir las legadas.
- `portfolio-evolution`: calendario completo, calidad de los cierres y lectura segura del histórico.
- `market-data-ui`: comparación con el S&P 500, fechas y ejes legibles, exportación y avisos de calidad.
- `portfolio-returns`: rentabilidad histórica ajustada por cambios de capital.
- `portfolio-distribution`: agrupación de equivalencias por país y sector.

## Impact

Afecta `/`, `/avanzado`, lecturas `GET /api/v1/dashboard/aggregate`, `/evolution`, `/returns` y `/distribution`, consultas del histórico y sincronización de precios. Se mantiene el alcance por portafolio y los formatos monetarios existentes; si se requieren campos de calidad o rentabilidad, serán aditivos. Los valores y porcentajes corregidos cambiarán donde antes eran incorrectos.

La entrega incluye implementación y verificación local. No incluye desplegar, tocar una base remota, reescribir operaciones privadas ni atribuir el pico de las capturas a un activo sin los datos del cierre. Cualquier reparación persistente de filas remotas requiere autorización aparte.
