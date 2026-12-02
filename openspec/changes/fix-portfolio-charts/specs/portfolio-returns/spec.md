## ADDED Requirements

### Requirement: Historical performance excludes capital flows

La gráfica comparativa y las tablas anuales MUST usar la rentabilidad histórica ajustada por flujos, según la metodología y cobertura explicadas en pantalla. Los dividendos y las comisiones afectan la rentabilidad; las entradas y salidas de capital no constituyen ganancia. Los porcentajes sin base verificable MUST quedar no disponibles.

#### Scenario: Aporte con precio constante
- **WHEN** una cartera de USD 100 compra otros USD 100 al mismo precio y no hay gastos ni variación de mercado
- **THEN** el valor de posiciones llega a USD 200 y la rentabilidad histórica del período es 0 %

#### Scenario: Venta parcial y actividad de inversión
- **WHEN** se vende a precio constante, se cobra un dividendo USD 5 y se paga una comisión USD 2
- **THEN** la venta no se presenta como pérdida de mercado y los USD 3 netos sí se reflejan en el resultado ajustado

#### Scenario: Comparación anual y acumulada del año
- **WHEN** el último cierre verificable del portafolio y el último dato del índice son de fechas distintas
- **THEN** la tabla comparativa usa cortes comunes o muestra el resultado no disponible, con el fin de período visible

#### Scenario: Cierre sin precio o capital base inválido
- **WHEN** falta una valoración necesaria o no hay capital expuesto positivo
- **THEN** el período no muestra un porcentaje cero inventado ni una diferencia contra el índice
