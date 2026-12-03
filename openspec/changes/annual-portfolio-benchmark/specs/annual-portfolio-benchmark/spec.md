# Comparación anual del portafolio con índices

## Purpose

Comparar el rendimiento de las posiciones del portafolio activo en USD con dos índices de retorno total usando el mismo período por fila. Hacer visibles las fechas, los períodos parciales y los datos insuficientes.

## ADDED Requirements

### Requirement: Tabla anual única

`/avanzado` MUST mostrar una tabla semántica con `Año`, `Mi portafolio`, `S&P 500` y `Nasdaq-100`, con una fila por año desde el primer año registrado hasta el vigente. Los rendimientos MUST ser porcentajes legibles en español y conservar su asociación con el año y la columna en móvil.

#### Scenario: Hay años sin operaciones o con posiciones liquidadas
- **WHEN** el historial empieza en 2023, todas las posiciones se liquidan en 2024 y la fecha es de 2026
- **THEN** la única tabla contiene 2023, 2024, 2025 y 2026; no se muestran tarjetas de resumen, gráficas, una columna delta ni tablas secundarias

#### Scenario: Lectura en móvil
- **WHEN** se abre la vista a 320 px de ancho
- **THEN** las cuatro columnas permanecen en la misma tabla, con sus encabezados y fechas legibles y sin desbordamiento horizontal de la página

### Requirement: Un intervalo de cierres en USD por fila

La comparación MUST usar el mismo par de fechas para cada cifra publicada. Los años completos usan las últimas sesiones comunes de esos años como cortes. La fila vigente MUST usar el último cierre de ese año verificable para las tres series, sin incluir sesiones abiertas ni precios de otra fecha.

#### Scenario: Fin de año en domingo
- **WHEN** el 31 de diciembre cae en domingo y la última sesión común verificada fue el viernes 29
- **THEN** el intervalo de ese año termina el 29 y el siguiente año completo empieza el 29

#### Scenario: Sesión vigente todavía abierta
- **WHEN** el reloj indica que la sesión actual sigue abierta y el proveedor ya publica una vela para esa fecha
- **THEN** la fila vigente excluye esa vela y muestra la fecha de la última sesión común terminada

#### Scenario: Un dato del año vigente llega con retraso
- **WHEN** todos tienen cierre del viernes y una serie aún no publica su cierre del lunes
- **THEN** los tres porcentajes terminan el viernes y la fila vigente identifica esa fecha como corte

### Requirement: Fecha e inicio parcial visibles

La tabla MUST mostrar el intervalo de cada fila cuando esté verificado y marcar `Parcial` cuando la exposición inicial empiece después del inicio anual. El primer corte parcial MUST corresponder a una sesión verificable que delimite el inicio de esa exposición, sin dar a los índices un período anterior.

#### Scenario: Primera compra en abril
- **WHEN** el historial completo confirma que la primera exposición del portafolio comienza con una compra el 15 de abril y el último cierre común anterior fue el 14 de abril
- **THEN** la fila figura como `Parcial`, identifica el 14 de abril como corte inicial inmediatamente anterior a la primera exposición y usa esa fecha para ambas series de índices

### Requirement: Movimientos de capital separados del rendimiento

El rendimiento anual de las posiciones en USD MUST neutralizar compras y ventas por el importe bruto ejecutado y las transferencias de títulos por su valor de cierre. MUST encadenar los rendimientos del período sin inferir saldos de efectivo, aportes o retiros de las cuentas del bróker.

#### Scenario: Compra sin cambio de precio
- **WHEN** una posición de USD 100 recibe una compra de USD 100 al mismo precio de cierre y no hay cambios de precio, divisa, dividendos ni costes
- **THEN** `Mi portafolio` muestra `0 %`, aunque el valor de las posiciones suba a USD 200

#### Scenario: Transferencia y cierre de una posición
- **WHEN** una posición se transfiere parcialmente y el saldo se vende al precio de cierre sin costes ni variación de precio
- **THEN** el período con capital invertido termina con `0 %`, sin contabilizar la reducción de posiciones como pérdida

### Requirement: Dividendos registrados y comisiones

El rendimiento del portafolio MUST incorporar los dividendos registrados y las comisiones una sola vez, con cotizaciones sin dividendos y cantidades en una base compatible con los precios. MUST utilizar importes normalizados en USD para las operaciones y FX histórico verificable para cotizaciones en COP.

#### Scenario: Dividendo y costes a precio plano
- **WHEN** una posición de USD 100 no cambia de precio y en un día se registran USD 5 de dividendos y USD 2 de costes sin cambios de cantidades
- **THEN** el rendimiento del portafolio es `3 %`, aplicando una sola vez el dividendo y los costes

#### Scenario: Cotización en COP
- **WHEN** una acción vale COP 400 000 en ambos cortes, con tasas de 4 000 y 5 000 COP por USD respectivamente, sin otros cambios
- **THEN** el rendimiento en USD es `−20 %`

### Requirement: Retorno total de S&P 500 y Nasdaq-100

Los rendimientos publicados para ambos índices MUST usar niveles de retorno total bruto en USD. La tabla MUST explicar que los índices reinvierten dividendos y que el portafolio se mide con dividendos registrados y comisiones, sin modelar el saldo de efectivo ni crear compras de reinversión.

#### Scenario: La variante de precio diverge del retorno total
- **WHEN** cada índice tiene un retorno de precio del 0 % pero sus niveles de retorno total en los dos cortes son 100 y 105, y 200 y 220, respectivamente
- **THEN** la tabla muestra `5 %` para S&P 500 y `10 %` para Nasdaq-100 junto con la nota metodológica

### Requirement: Datos insuficientes visibles por fila y serie

La vista MUST mostrar `No disponible` para cada serie sin una base o datos verificables en el par de cortes publicado; si el par mismo no se verifica, MUST mostrar la fila sin porcentajes. MUST conservar los años con historial incierto y distinguir faltantes de `0 %` y del portafolio vacío.

#### Scenario: Falta un índice en el cierre anual
- **WHEN** el par de cortes está verificado de forma independiente y la serie del Nasdaq-100 carece del valor de la última sesión del año
- **THEN** la tabla muestra `No disponible` para Nasdaq-100, conserva las cifras elegibles de la fila y no usa un cierre anterior de ese índice

#### Scenario: El último punto disponible no prueba el corte de diciembre
- **WHEN** solo hay datos hasta octubre y no se puede verificar el par de cortes del año
- **THEN** la fila permanece visible con `No disponible` para las tres series, sin indicar octubre como cierre anual

#### Scenario: La entrega no tiene una fuente de mercado integrada
- **WHEN** el portafolio tiene historial y la aplicación se ejecuta sin el proveedor sintético local ni una fuente real
- **THEN** las filas del historial se conservan y las tres series muestran `No disponible` al faltar cortes verificables

#### Scenario: Sin base verificable para posiciones
- **WHEN** el portafolio no tuvo exposición para la fila, la lectura de operaciones es incompleta, falta el FX histórico o un split impide conciliar cotización y cantidad
- **THEN** `Mi portafolio` muestra `No disponible` en los períodos afectados, aun si ambos índices tienen cifras válidas para esos cortes

### Requirement: Acceso y estados de la comparación

`/avanzado` MUST conservar la navegación y el título existentes. MUST enviar las visitas anónimas a `/login` y las sesiones sin portafolio activo a `/`, y conservar los estados de carga, error recuperable y vacío verificado.

#### Scenario: Acceso sin sesión o sin portafolio activo
- **WHEN** se solicita la vista sin sesión o con una sesión sin portafolio activo
- **THEN** la primera visita redirige a `/login` y la segunda a `/`, sin leer operaciones para la comparación

#### Scenario: Error recuperable o portafolio vacío
- **WHEN** la lectura de los datos privados falla o se confirma que el portafolio activo no tiene operaciones
- **THEN** el fallo ofrece reintentar y comunica la carga del reintento, mientras que el vacío ofrece registrar una operación o importar

### Requirement: Aislamiento de datos de comparación

La comparación MUST usar solo las operaciones autorizadas del portafolio activo. Toda consulta de datos de mercado MUST ejecutarse en servidor y MUST excluir operaciones, datos de usuario e identificadores privados de las peticiones al proveedor.

#### Scenario: Dos portafolios comparten instrumentos
- **WHEN** dos portafolios invierten importes distintos en el mismo símbolo y se solicita `/avanzado` para solo uno de ellos
- **THEN** la tabla se calcula con las operaciones del portafolio activo y el navegador no llama al proveedor; las peticiones externas solo contienen símbolos o pares e intervalos públicos
