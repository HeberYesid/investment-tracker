# Comparación anual del portafolio con índices

## Why

En `/avanzado`, una comparación basada en la evolución del saldo puede mostrar una compra como ganancia. Una sola tabla de rendimientos en USD permite comparar el portafolio con el S&P 500 y el Nasdaq-100 durante los mismos períodos.

## What Changes

- Mostrar una tabla anual como contenido principal de `/avanzado`, con fechas de corte, períodos parciales y disponibilidad por serie.
- Calcular el rendimiento de las posiciones con dividendos registrados y comisiones, separando los cambios de capital de las ganancias. Compararlo con las variantes de retorno total de ambos índices cuando haya datos verificables. Esta entrega verifica el cálculo con datos sintéticos locales; sin una fuente real integrada, la vista muestra `No disponible`.
- Reemplazar en esa vista las tarjetas, gráficas, tablas secundarias y el botón de carga histórica del benchmark anterior. Conservar el título, la navegación, el acceso y los estados de la ruta.
- La tabla sustituye los escenarios visuales de comparación y distribución en `/avanzado` de [`fix-portfolio-charts`](../fix-portfolio-charts/specs/market-data-ui/spec.md). Conserva la evolución de Inicio y sus exportaciones, y los datos de comparación y distribución de las API.

## Requirements

### R1 — Tabla anual única

CUANDO `/avanzado` dispone de historial del portafolio activo, el sistema DEBE mostrar una única tabla semántica con las columnas `Año`, `Mi portafolio`, `S&P 500` y `Nasdaq-100` y una fila por año del historial hasta el año vigente.

### R2 — Cortes idénticos en USD

El sistema DEBE calcular los tres rendimientos de cada fila en USD sobre un único par de fechas de cierre: para un año completo, desde el último cierre común del año anterior hasta el último cierre común del año de la fila; para el vigente, hasta el último cierre verificable para las tres series.

### R3 — Inicio parcial y fecha vigente visibles

El sistema DEBE identificar el período que empieza después del corte inicial anual como `Parcial`, con sus fechas reales de comparación, y mostrar la fecha de corte común usada para el año vigente.

### R4 — Capital separado del rendimiento

CUANDO se registran compras, ventas o transferencias, el sistema DEBE separar el movimiento de capital de la variación del valor de las posiciones, de forma que una compra a la misma cotización sin variación de precio ni costes arroje `0 %` en un período válido.

### R5 — Dividendos y comisiones del portafolio

CUANDO el período contiene dividendos o comisiones registrados, el sistema DEBE incluirlos una sola vez en el rendimiento de las posiciones, con signo positivo para los dividendos y negativo para los costes.

### R6 — Retorno total de los dos índices

CUANDO el sistema publique rendimientos de índices, DEBE usar únicamente las series de retorno total bruto en USD del S&P 500 y del Nasdaq-100. La nota metodológica aclara la reinversión de dividendos en ambos índices y el tratamiento de los dividendos registrados del portafolio.

### R7 — Datos insuficientes

SI una serie carece de datos verificables o de una base de cálculo válida para el período común de la fila ENTONCES el sistema DEBE mostrar `No disponible` para esa serie sin eliminar la fila ni usar fechas distintas para esa celda.

### R8 — Acceso y estados de la vista

El sistema DEBE conservar en `/avanzado` la navegación, el título, las reglas de acceso al portafolio activo y los estados de carga, error recuperable y vacío con sus acciones existentes.

### R9 — Contratos fuera de la vista

El sistema DEBE preservar el comportamiento de Inicio, los contratos públicos existentes y la sincronización de precios y cambio de moneda que los alimenta.

### R10 — Aislamiento de datos

El sistema DEBE cargar los datos de comparación en servidor, con las operaciones acotadas al portafolio activo y las peticiones externas limitadas a información pública de mercado, sin exponer operaciones ni disparar consultas al proveedor desde el navegador.

## Capabilities

### New Capabilities

- `annual-portfolio-benchmark`: comparación anual en USD de las posiciones del portafolio con el retorno total del S&P 500 y el Nasdaq-100.

### Modified Capabilities

- `market-data-ui`: retirar el requisito del gráfico de benchmark y el estado de sincronización asociado a esa vista.
- `dashboard-server-loading`: entregar la tabla anual desde servidor en `/avanzado` y desacoplar su reintento de la API agregada de Inicio.
- `market-data-sync`: mantener la inclusión de `^GSPC` en el cron para la serie del snapshot existente y retirar la referencia al gráfico eliminado.

## Impact

- Ruta privada `/avanzado`, su cargador y sus estados, cálculo anual y lectura aislada de cierres históricos e índices. No se requiere una migración, una API pública nueva ni un servicio de pago.
- Ruta seria por riesgo de presentar cifras engañosas: pruebas primero, pruebas de contrato y verificación local de la ruta autenticada con datos sintéticos.

## Out of scope

- Gráfica base 100, columna delta, cambios en Inicio, saldo de efectivo, inferencia de aportes a cuentas y datos comerciales de retornos futuros.
- Cambios en endpoints públicos, cron, esquema, registros históricos existentes, credenciales, configuración remota o despliegue.
- Selección e integración de un proveedor real y validación de la comparación de punta a punta con series reales (T1).

## Aprobación

Aprobada por el usuario el 2026-12-01. El 2026-12-02, el usuario retiró T1 del alcance y autorizó cerrar la especificación con la evidencia sintética. Se conserva la regla de mostrar `No disponible` sin datos verificables.
