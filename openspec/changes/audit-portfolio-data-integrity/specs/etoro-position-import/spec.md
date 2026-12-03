## Purpose

Representar aperturas y cierres comprobables de posiciones de eToro y mostrar los casos que no pueden reconstruirse con la información del extracto.

## ADDED Requirements

### Requirement: Cierre total de posición larga en eToro

El importador DEBE (MUST) registrar una sola compra y una sola venta cuando el extracto verifica la identidad, fechas, unidades y valores de ambas operaciones, incluso si el mismo evento aparece en varias hojas.

#### Scenario: Apertura y cierre en ambas hojas
- **WHEN** `Actividad` y `Posiciones cerradas` documentan la misma posición larga por ID, con apertura y cierre en fechas civiles distintas y evidencia de ambos precios en USD
- **THEN** la vista previa contiene una compra y una venta por las unidades acreditadas, con las fechas y precios de cada operación, y la confirmación deja cero unidades abiertas.

#### Scenario: Apertura y cierre en la misma fecha civil
- **WHEN** una compra y un cierre de la misma fecha civil se pueden verificar por separado
- **THEN** la importación conserva ambos eventos con su fecha real y el libro mantiene su tratamiento vigente de orden intradía ambiguo.

### Requirement: Cierre parcial de posición larga en eToro

El importador DEBE (MUST) registrar únicamente las unidades efectivamente cerradas de cada evento comprobable y conservar su remanente sin una nueva compra cuando su continuidad esté demostrada.

#### Scenario: Cierre parcial seguido por el cierre del remanente
- **WHEN** se abren diez unidades y, en fechas civiles distintas, se verifican cierres sucesivos de cuatro y seis unidades, incluido el vínculo si el remanente cambia de ID
- **THEN** hay una compra por diez y dos ventas por cuatro y seis, quedan seis unidades entre los cierres y cero al final; reflejar los eventos en dos hojas no los duplica.

#### Scenario: Cierres distintos con los mismos datos económicos
- **WHEN** el extracto distingue dos eventos de cierre con el mismo día, símbolo, unidades y precio mediante su identidad comprobada
- **THEN** se conservan los dos eventos sin duplicar las copias del mismo evento presentes en distintas hojas.

### Requirement: Incidencia de cierre de eToro no reconstruible

El importador DEBE (MUST) mostrar como incidencia el cierre con información incompleta, incompatible o no verificable, sin producir una venta ni inferir una compra adicional de ese cierre.

#### Scenario: Actividad sin precio verificable
- **WHEN** `Actividad` informa un cierre con `Importe` o `Cambio de capital realizado` sin evidencia de que sea precio unitario o importe bruto de venta
- **THEN** la vista previa y el detalle muestran una incidencia identificable y el cierre no genera una operación al confirmar.

#### Scenario: Cierre con fecha, moneda o continuidad ambigua
- **WHEN** una fila cerrada no tiene fecha de cierre válida, la moneda del precio no se puede demostrar, las hojas discrepan o un posible remanente tiene ID nuevo sin relación verificable
- **THEN** se informa la incidencia sin asignar fecha actual, asumir USD ni tratar ese remanente dudoso como nueva compra.

#### Scenario: Cierres de la misma posición que no se pueden distinguir
- **WHEN** los datos no permiten distinguir una copia del mismo cierre de dos cierres distintos
- **THEN** se señalan las filas y se conserva la apertura comprobable sin registrar una venta ambigua.

### Requirement: Actividad y comisiones existentes de eToro

El importador DEBE (MUST) conservar las aperturas y dividendos verificables y las comisiones asociadas comprobables una sola vez.

#### Scenario: Apertura, cierre, dividendos y comisiones
- **WHEN** el extracto tiene una apertura acreditada, un dividendo, una posición cerrada con apertura y cierre completos y una comisión asociada también listada como cargo suelto
- **THEN** se conservan las operaciones válidas y la comisión asociada una sola vez, y no se registra otro cargo por la misma comisión.

#### Scenario: Una fila inválida declara un remanente
- **WHEN** una fila de cierre no verificable declara que otra apertura válida de `Actividad` es un remanente
- **THEN** la relación dudosa se señala sin descartar la apertura acreditada en `Actividad`.
