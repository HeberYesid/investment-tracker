# Delta de datos de mercado en la interfaz

## REMOVED Requirements

### Requirement: S&P 500 benchmark chart

**Reason**: La comparación de `/avanzado` pasa a una única tabla de rendimientos en USD con S&P 500 y Nasdaq-100, en lugar del gráfico base 100 y su estado de sincronización.

**Migration**: Consultar la tabla definida en `annual-portfolio-benchmark`. El campo `benchmark` del snapshot público conserva su contrato.
