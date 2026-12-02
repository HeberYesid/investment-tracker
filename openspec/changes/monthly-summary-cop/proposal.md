# Valorar posiciones en COP en el resumen mensual

## Why

Una posición abierta en COP impide mostrar el valor de todo el portafolio al inicio y al cierre del mes, incluso cuando existen cotizaciones. El histórico actual puede guardar un cierre ajustado en COP bajo la etiqueta USD, así que quitar el bloqueo sin verificar la moneda y convertir el precio daría totales incorrectos.

## What Changes

- Admitir portafolios con posiciones en USD y COP en los dos cortes del resumen mensual. Convertir el cierre ajustado en COP con la TRM oficial vigente en la fecha de esa cotización.
- La sincronización histórica existente debe poder recuperar ambos cortes del último mes completo aunque ya haya filas antiguas etiquetadas USD para el mismo activo. Una cotización sin moneda confirmada o sin TRM válida no aporta un importe al resumen.
- Conservar los límites UTC, la ventana de cotizaciones, el cálculo de diferencia y los conteos. El resumen es de solo lectura y no dispara conexiones a proveedores. No se incluye corregir el histórico del gráfico ni sustituir la tasa usada por otros flujos.

## Requirements

### R1 — Valoración mensual mixta
CUANDO todas las posiciones abiertas a un corte tengan una cotización histórica elegible en USD o una cotización elegible en COP convertida de forma verificable, el resumen mensual DEBE mostrar su valor total en USD.

### R2 — Conversión histórica verificable
CUANDO se incorpore una cotización histórica para un activo COP, la sincronización DEBE validar que corresponde al símbolo vinculado del activo y cotiza en COP, y convertir su cierre ajustado dividiéndolo por la TRM oficial en COP por USD vigente en la fecha de la cotización.

### R3 — Cierres del último mes para datos existentes
CUANDO se ejecute la sincronización histórica para un activo COP vinculado, el sistema DEBE poder guardar los cierres verificables de las ventanas del último mes completo sin depender de su histórico anterior, con un solo registro por cotización aunque se repita o coincida con otra ejecución.

### R4 — Datos insuficientes
SI falta moneda de catálogo, cotización elegible o conversión verificable para una posición abierta ENTONCES el resumen DEBE mantener «No disponible» para el corte afectado, sin total parcial, y conservar el otro corte y los conteos cuando se puedan verificar.

### R5 — Alcance de la corrección
CUANDO se abra la portada o se recarguen los filtros del gráfico, el sistema DEBE mantener la valoración mensual dentro del portafolio activo autenticado y leer las cotizaciones ya guardadas, sin solicitar datos a proveedores ni cambiar los contratos públicos, los KPI o las consultas del gráfico.

## Capabilities

### New Capabilities
Ninguna.

### Modified Capabilities
- `monthly-portfolio-summary`: actualizar R3, R4 y R5 del [resumen mensual vigente](../monthly-portfolio-summary/specs/monthly-portfolio-summary/spec.md), que aún no está sincronizado en las especificaciones base. Se conservan sus demás requisitos.
- `market-data-sync`: registrar por separado los cierres históricos COP convertidos y conservar el flujo de histórico USD.

## Impact

Cálculo y lectura privada del resumen, sincronización histórica, nueva persistencia de cotizaciones COP verificadas y pruebas locales con datos sintéticos. Se incorpora la fuente pública de [TRM histórica de la Superintendencia Financiera](https://www.datos.gov.co/d/32sa-8pi3); la sincronización de la tasa vigente conserva su fuente. El alcance cambia una garantía aprobada del resumen mensual y queda pendiente de aprobación antes de implementar. La aprobación del alcance no autoriza despliegue, sincronización ni escrituras remotas.
