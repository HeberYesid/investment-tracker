## MODIFIED Requirements

### Requirement: Evolution series uses historical market prices per bucket

El sistema MUST valorar de nuevo las cantidades conciliadas en cada fecha de corte, incluso sin operaciones, con cotizaciones verificadas en USD elegibles para ese corte. Cuando falten, MUST identificar la estimación disponible o dejar el corte sin valor según R4. Dividendos y comisiones nunca proporcionan un precio de títulos.

#### Scenario: Held asset has historical prices for every bucket
- **WHEN** diez acciones valen USD 100 en enero y USD 150 en febrero, sin operaciones en febrero
- **THEN** enero muestra USD 1.000 y febrero muestra USD 1.500

#### Scenario: Asset is bought mid-series
- **WHEN** se compra un activo en febrero
- **THEN** participa desde el cierre de febrero y se revalora en los cierres posteriores sin participar en enero

#### Scenario: Asset has no historical price for some buckets
- **WHEN** falta una cotización elegible en enero y febrero y el histórico verificado empieza en marzo
- **THEN** los primeros cortes se identifican como estimados si hay un precio sustituto válido y marzo usa la cotización histórica

#### Scenario: DIVIDEND does not corrupt the fallback price
- **WHEN** se registra un dividendo con importe por título distinto del último precio elegible
- **THEN** el importe del dividendo no altera el precio usado para estimar las posiciones

#### Scenario: Asset is fully sold mid-series
- **WHEN** se vende el último activo en febrero
- **THEN** los cierres desde febrero muestran cero, aunque el proveedor siga publicando precios

#### Scenario: Cotización legada sin verificar
- **WHEN** una fila histórica legada de un activo COP contiene 40.000 nominales etiquetados como USD
- **THEN** ninguna valoración usa esa fila como dólares y un cierre con sustituto de USD 10 por título se identifica como estimado

### Requirement: EvolutionResponse exposes isEstimated flag

La respuesta MUST marcar `isEstimated` cuando algún punto devuelto use un precio sustituto. MUST identificar también los cortes sin valor verificable o parciales. Una operación fuera del intervalo no altera la calidad de los puntos devueltos.

#### Scenario: All points use historical prices
- **WHEN** todos los cierres devueltos usan cotizaciones elegibles para todas las posiciones
- **THEN** `isEstimated` es falso

#### Scenario: At least one point uses the fallback
- **WHEN** al menos un cierre devuelto usa un precio sustituto
- **THEN** `isEstimated` es verdadero y el punto se identifica como estimado

#### Scenario: Corte con posiciones no conciliables
- **WHEN** una salida supera los títulos registrados para el bróker de ese activo
- **THEN** el corte se identifica como no disponible en vez de presentar un saldo negativo o compensarlo con el saldo de otro bróker

### Requirement: Evolution series skips empty pre-first-trade buckets

El sistema MUST generar cortes diarios o mensuales desde la primera operación activa dentro de los límites solicitados y hasta el corte pedido, con un último punto parcial fechado al día real para el mes en curso. MUST usar el saldo previo al rango para valorar el primer corte visible, sin presentar fechas anteriores a la primera operación activa.

#### Scenario: First trade is in February
- **WHEN** se registran operaciones en febrero y marzo y el último mes cerrado es abril
- **THEN** aparecen febrero, marzo y abril; enero queda fuera y el mes actual se distingue si está en el rango

#### Scenario: Cartera con una compra este mes
- **WHEN** la primera compra activa es este mes y el mes aún no termina
- **THEN** la gráfica muestra un punto parcial fechado hasta hoy, nunca en un cierre futuro
