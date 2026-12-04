# Resumen del panel

## MODIFIED Requirements

### Requirement: Dashboard summary UI section

El sistema SHALL mostrar en `/` estas métricas en orden de lectura: valor total, capital invertido, ganancia o pérdida y rentabilidad. El valor total destaca antes del detalle histórico. El bloque MUST conservar el aviso «Valores estimados» cuando `isEstimated` sea verdadero y el estado vacío con «Registrar operación» (`/trades/new`) e «Importar CSV» (`/import`) cuando no haya operaciones activas verificadas.

#### Scenario: User with no trades
- **WHEN** el panel carga con un historial completo sin operaciones activas
- **THEN** muestra el estado vacío con ambos destinos y omite las métricas

#### Scenario: User with trades
- **WHEN** el panel carga una cartera con operaciones activas
- **THEN** muestra las cuatro métricas antes del gráfico y del resumen mensual, con las cifras monetarias en USD

#### Scenario: Cartera con valores estimados
- **WHEN** `isEstimated` es verdadero
- **THEN** el aviso de estimación figura junto a las métricas

#### Scenario: Mobile viewport
- **WHEN** el panel se abre con un ancho inferior a 640 px
- **THEN** el valor principal se lee antes de los tres indicadores secundarios y los cuatro valores caben sin recortes
