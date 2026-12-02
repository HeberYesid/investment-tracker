## ADDED Requirements

### Requirement: Distribution groups canonical metadata

La distribución por país o sector MUST sumar posiciones de alias conocidos de la misma categoría y conservar separadas las categorías distintas o desconocidas. El total, el recuento y la calificación más desfavorable de cotización MUST conservarse al agrupar.

#### Scenario: Dos nombres del mismo país
- **WHEN** posiciones de USD 75 y USD 25 usan `US` y `United States`
- **THEN** una porción «Estados Unidos» suma USD 100 con dos posiciones y 100 %

#### Scenario: Sector conocido, desconocido y ausente
- **WHEN** hay dos alias de tecnología, una etiqueta desconocida y un dato ausente
- **THEN** las dos primeras posiciones comparten porción, la etiqueta desconocida conserva la suya y el dato ausente queda «Sin clasificar»; el total se conserva
