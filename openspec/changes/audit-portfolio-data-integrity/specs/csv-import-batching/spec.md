## ADDED Requirements

### Requirement: Confirmation is atomic per import

La confirmación DEBE (MUST) publicar en conjunto sus operaciones y el estado final de la importación autorizada. La reconfirmación de una `COMMITTED` devuelve 409. El fallo fatal antes del cierre no deja escrituras de confirmación. Autenticación y rol de escritura se aplican en el portafolio de cada importación.

#### Scenario: Confirmaciones simultáneas y respuesta perdida
- **WHEN** dos solicitudes autorizadas confirman el mismo `import_id`, o el cliente reintenta tras perder la respuesta de un cierre `COMMITTED`
- **THEN** solo se registra un resultado duradero, la solicitud que encuentra el cierre devuelve 409 y el reintento no crea operaciones adicionales.

#### Scenario: Fallo fatal al cerrar
- **WHEN** falla el cierre después de escribir uno o más lotes dentro de la confirmación
- **THEN** la importación sigue `PREVIEWED` sin esas escrituras y un reintento válido puede confirmarla una sola vez.

#### Scenario: Rol, aislamiento y archivos distintos
- **WHEN** se intenta confirmar sin rol `OWNER` o `EDITOR`, usando un import o filas de otro portafolio, o se confirman dos archivos autorizados distintos con operaciones de igual contenido
- **THEN** los dos primeros intentos no escriben datos y cada archivo distinto se procesa por su propia identidad.

### Requirement: Legacy partial confirmation requires reconciliation

Una importación `PREVIEWED` con operaciones existentes asociadas por `source_file_id` DEBE (MUST) quedar bloqueada con un conflicto de reconciliación sin modificar estado ni operaciones.

#### Scenario: Confirmación antigua sin estado final
- **WHEN** una importación `PREVIEWED` tiene un trade vinculado por `source_file_id`, incluso si está borrado lógicamente y no hay vínculo a la fila original
- **THEN** confirmar devuelve 409 con una indicación distinta de `COMMITTED`; se preservan los registros para una reconciliación explícita.

### Requirement: Complete import preview and detail

El sistema DEBE (MUST) conservar todo el conjunto de filas producidas antes de publicar `PREVIEWED` y devolver el conjunto completo y ordenado al pedir el detalle, incluido el de previsualizaciones legadas completas.

#### Scenario: Vista previa y detalle de 1.001 filas
- **WHEN** una importación produce 1.001 filas válidas e inválidas y el servidor de datos limita una lectura a 1.000 filas
- **THEN** la respuesta inicial, el almacenamiento y el detalle contienen las mismas 1.001 filas con los mismos identificadores y números, y los conteos de validación coinciden al reabrir una vista previa existente.

#### Scenario: Fallo persistiendo la vista previa
- **WHEN** falla el guardado antes de completar todas las filas de una vista previa nueva
- **THEN** no hay respuesta exitosa ni registro parcial en estado confirmable.

### Requirement: Complete stored candidates before confirmation

Detalle y confirmación DEBEN (MUST) detectar filas o candidatas faltantes, identidades incoherentes y discrepancias de conteo. La confirmación contabiliza cada fila válida almacenada y responde con un conflicto si no puede reconciliar el conjunto antes de cerrar.

#### Scenario: Decisiones de la última fila
- **WHEN** se confirma una previsualización con 1.001 filas válidas mediante 1.001 decisiones correspondientes, o se envían solamente las primeras 1.000 decisiones
- **THEN** el primer caso procesa las 1.001 filas sin rechazar la última decisión y el segundo enumera la fila sin decisión como error recuperable en vez de omitirla silenciosamente.

#### Scenario: Importación previsualizada con almacenamiento incompleto
- **WHEN** el encabezado de una importación registra más filas válidas o totales que las verificadas, o aparecen números de fila repetidos o faltantes
- **THEN** ni el detalle devuelve una colección aparentemente completa ni la confirmación escribe operaciones o cambia a `COMMITTED` o `FAILED`.

## MODIFIED Requirements

### Requirement: Batched asset resolution on CSV commit

La confirmación de CSV DEBE (MUST) resolver las referencias mediante el catálogo vigente en lotes, sin consultas por fila ni escrituras directas al catálogo desde el handler. Una fila cuyo activo no pueda resolverse se excluye del lote de operaciones con su número de fila en `errors`, sin detener las demás filas procesables.

#### Scenario: Import with only known tickers
- **WHEN** se confirma un CSV de 500 filas con referencias existentes válidas
- **THEN** se resuelven las referencias agrupadas, sin una búsqueda por fila ni altas innecesarias.

#### Scenario: Import with new tickers
- **WHEN** un CSV de 500 filas introduce diez referencias distintas con decisiones válidas de alta
- **THEN** las altas se tramitan por el resolvedor de catálogo en lotes acotados y las filas usan los identificadores resueltos.

#### Scenario: A new ticker fails to insert
- **WHEN** una referencia nueva no se puede crear por un error recuperable de ese elemento
- **THEN** las filas que la usan aparecen por número de fila en `errors` y las demás filas procesables se confirman.

### Requirement: Batched trade insert on CSV commit

La confirmación de CSV DEBE (MUST) normalizar y persistir las operaciones procesables en lotes en la misma transacción del cierre. La respuesta HTTP 200 conserva `{import_id, status, imported, errors: string[]}` con el número real de operaciones persistidas.

#### Scenario: All rows valid
- **WHEN** 500 filas se normalizan e insertan correctamente
- **THEN** las operaciones se insertan por lote y la respuesta contiene `status: "COMMITTED"`, `imported: 500` y `errors: []`.

#### Scenario: Mixed valid and invalid rows
- **WHEN** 480 filas se pueden insertar y 20 candidatas tienen errores recuperables de normalización
- **THEN** se guardan las 480 operaciones y la respuesta `COMMITTED` contiene `imported: 480` y errores de las otras 20 por número de fila.

#### Scenario: Response contract unchanged
- **WHEN** se procesa una confirmación y ninguna operación se puede insertar, o falla de forma recuperable uno de varios lotes
- **THEN** la respuesta mantiene los cuatro campos y errores como cadenas; el estado es `FAILED` si `imported` es cero o `COMMITTED` si un lote sí persistió, con la identificación de las filas o lotes rechazados.
