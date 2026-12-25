## Why

En la prueba con una compra diaria durante 360 días, la evolución diaria entregó 64.980 filas acumuladas al libro y la mensual 2.368. El panel también calcula resultados que descarta y puede volver a calcular la serie completa al filtrar. Los tiempos del diagnóstico tienen ruido de otros procesos. Los conteos son reproducibles y sirven como criterio de aceptación.

## What Changes

- Proyectar los datos de la página principal en el servidor y aislar la navegación por fechas.
- Solicitar historial solo cuando el resultado lo utiliza.
- Procesar los movimientos por fecha sin reconstruir cada prefijo.
- Comparar los planes de cierres COP con datos ficticios antes de introducir una RPC.

**Cambio de requisito aprobado por el usuario el 24 de diciembre de 2026.** El [requisito de carga inicial](../../specs/dashboard-server-loading/spec.md) exige calcular también rendimientos y snapshot completo al abrir el panel. Se propone reemplazar esa obligación interna por la [proyección de la página](specs/dashboard-server-loading/spec.md). Se mantienen el HTML inicial, la carga única, la hidratación sin segunda petición y los contratos HTTP vigentes.

## Capabilities

### New Capabilities

- `portfolio-runtime` fija límites al trabajo repetido y garantiza equivalencia de resultados.

### Modified Capabilities

- `dashboard-server-loading` permite una proyección específica para la carga inicial de la página.

## Requirements

### R1 — Carga inicial
CUANDO se abre el panel con operaciones, el sistema DEBE obtener los datos visibles con una lectura de operaciones y una sola serie de evolución para el rango solicitado, sin calcular distribución, comparación, benchmark ni rendimientos desglosados.

### R2 — Datos del cliente
CUANDO se hidrata el panel, el sistema DEBE entregar en `initialPayload` exclusivamente `summary` y `evolution`, sin una segunda petición inicial.

### R3 — Filtros
CUANDO solo cambia el rango en un panel ya cargado, el sistema DEBE actualizar la URL y el gráfico sin volver a cargar el resumen actual ni los cierres mensuales, mostrando únicamente la última selección válida.

### R4 — Lecturas actuales
CUANDO se solicita resumen, distribución, snapshot, agregado avanzado o rendimientos no anuales, el sistema DEBE realizar cero lecturas del historial de precios de los activos del portafolio.

### R5 — Evolución incremental
CUANDO se calcula una serie diaria o mensual de 360 compras válidas en días consecutivos, el sistema DEBE aplicar como máximo 360 movimientos al libro de esa serie.

### R6 — Equivalencia financiera
El sistema DEBE reproducir para el mismo reloj y entradas los saldos, costes, resultados, incidencias y cortes de la implementación de referencia, incluidos los valores parciales, estimados y no disponibles.

### R7 — Compatibilidad y aislamiento
El sistema DEBE conservar contratos HTTP, autorizaciones, separación entre portafolios, demo, estados vacíos y de error, alertas, sincronización y actualización tras mutaciones.

### R8 — Cierres COP
SI el plan agrupado conserva los resultados y permisos y no aumenta los bloques compartidos leídos o encontrados en caché en los casos de referencia ENTONCES el sistema DEBE resolver 40 parejas de activo y símbolo presentes en ambos cortes en un máximo de dos solicitudes COP en total.

## Impact

Afecta al panel, sus rutas de lectura, los cálculos y, solo con evidencia favorable, una migración aditiva. No cambia reglas contables, proveedores, esquema público de respuesta ni permisos. Quedan fuera rediseño, despliegue, servicios de pago y acceso a datos privados. La propuesta no autoriza iniciar Next ni operar sobre una base remota.

La aprobación cubre el cambio de requisito anterior y el [diseño](design.md). La implementación seguirá [las tareas](tasks.md) con TDD, datos sintéticos, trazabilidad y revisión independiente. Si faltan planes o el candidato COP falla, conservar la consulta actual y registrar el resultado. Las verificaciones que necesiten iniciar Next requerirán autorización antes del cierre.
