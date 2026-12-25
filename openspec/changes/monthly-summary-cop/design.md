# Diseño: valoración mensual de posiciones en COP

## Context

El libro de posiciones ya calcula cantidades por activo y bróker en ambos cortes. La restricción USD está en `src/lib/calculations/monthly-portfolio-summary.ts`; `src/lib/dashboard/loader.ts` lee `PRICE_HISTORY` con el cliente de la sesión. El productor de ese histórico descarta `meta.currency` y la columna `currency` de sus filas antiguas no confirma la divisa real.

La [TRM de la Superintendencia Financiera](https://www.datos.gov.co/d/32sa-8pi3) publica COP por USD y fechas civiles de inicio y fin de vigencia, ambas inclusivas. Se comprobó con datos públicos que el endpoint histórico de Yahoo identifica `ECOPETROL.CL` como COP y entrega un cierre ajustado de COP 2.780 el 30 de octubre de 2026 y COP 2.360 el 30 de noviembre de 2026. La TRM oficial para esos días fue 3.166,91 y 3.498,46 respectivamente. Es una comprobación de fuentes, no de las posiciones de la captura.

## Goals / Non-Goals

Recuperar los dos cortes del resumen con una cartera mixta y sin operaciones del mes, manteniendo el comportamiento histórico del cálculo en USD. La sincronización ampliará únicamente los datos que usa la tarjeta: quedan fuera el saneamiento del histórico general, la corrección de referencias del catálogo y el cambio de la tasa vigente.

## Decisions

### 1. Guardar conversiones verificadas aparte (R2–R3)

- Añadir mediante migración una tabla de cotizaciones históricas COP verificadas, con UUID del activo, símbolo vinculado, fecha UTC de la cotización, cierre ajustado original en COP, TRM, fechas de vigencia de la TRM e importe convertido en USD. Guardar los importes en columnas decimales; verificar que valores y vigencia sean válidos. La procedencia queda definida por la serie: cierre ajustado de Yahoo y TRM oficial de la Superintendencia. No incluir datos de operaciones, usuarios ni carteras.
- Una clave única por activo, símbolo y día UTC garantiza deduplicación ante reintentos y ejecuciones concurrentes. Usar inserción con manejo de conflicto por esa clave. El cliente autenticado conserva solo lectura de cotizaciones, con RLS; la escritura corresponde a la identidad técnica de la sincronización. El símbolo almacenado se coteja con el vínculo vigente al leer, para que un cambio de vínculo no habilite cotizaciones del instrumento anterior.
- Se descarta reinterpretar filas antiguas según la moneda actual del catálogo: el dato bruto no permite verificar el símbolo y la moneda de origen. Una serie separada evita que las filas mensuales se incorporen a `get_latest_market_prices`, al cálculo de frescura o al gráfico. Se conserva el [histórico general de las gráficas](../fix-portfolio-charts/design.md#d1--moneda-procedencia-y-recuperación-r1r2): usa cierres originales y distingue las filas verificadas de las legadas.

### 2. Recuperar ambos cortes con la sincronización histórica existente (R2–R3)

- En `supabase/functions/sync-asset-prices-history`, incorporar la serie COP como parte de la tarea diaria y de sus reintentos. Mantener su implementación Deno bajo `supabase/functions/`. Obtener con acceso técnico los activos COP con un símbolo vinculado que tengan alguna operación no eliminada con fecha hasta el corte final; paginar con orden estable y deduplicar activos. Esto incluye posiciones que ya no están abiertas hoy pero sí en uno de los cortes. No ampliar la regla de vínculo ni inferir correspondencias por ticker.
- Conservar `enqueue_sync_run` como entrada del cron y del endpoint de propietarios. PostgreSQL serializa la creación por tipo de trabajo. Para `PRICES_HISTORY` deja la autorización en la fila pendiente. El aviso público `history-ready` permite despertar al worker, que reclama una única fila vigente mediante `claim_price_history_run()` antes de llamar a proveedores. Ambas funciones quedan fuera del alcance de los roles web. Dos avisos concurrentes no pueden consumir la misma autorización. `PRICES` y `FX` mantienen el identificador en el cuerpo.
- Leer los cierres ajustados de Yahoo sin reutilizar un valor etiquetado `priceUsd`. Exigir `meta.currency = COP` y coincidencia de `meta.symbol` con el símbolo del catálogo. Limitar la serie verificada a las dos ventanas UTC del último mes completo. Reusar una sola descarga por símbolo dentro del lote cuando la consulta existente cubra las ventanas. Una fila del histórico general no cuenta como una fila verificada ni impide su recuperación.
- Consultar la TRM oficial una vez por las ventanas del lote, con plazo máximo y respuesta acotada. En cada día de cotización debe existir un valor decimal positivo, no ambiguo y vigente para esa fecha civil, a partir de `vigenciadesde` y `vigenciahasta`. Calcular `precio COP / TRM` con aritmética decimal y guardar hasta ocho decimales en USD, consistente con los precios que consume el libro. Si hay un hueco, no publicar esa fila y permitir reintento. No usar la tasa de hoy ni la registrada en una operación. Un fallo COP no impide la sincronización histórica USD ni el resto de activos verificables.

### 3. Aplicar las cotizaciones por corte (R1, R4–R5)

- En `src/lib/calculations/monthly-portfolio-summary.ts`, admitir catálogo USD o COP, conservar el error de moneda ausente o no admitida, e incluir la moneda de la posición al preparar el corte. Mantener las cantidades y la diferencia con la aritmética decimal del libro. En `src/lib/dashboard/monthly-summary.ts` y `loader.ts`, reutilizar la lectura histórica USD; para COP leer la serie verificada en la misma ventana UTC, filtrar por el vínculo vigente y seleccionar el precio positivo más reciente. Consultar exclusivamente IDs del corte del portafolio activo.
- Un precio COP ya convertido entra al cálculo en USD una sola vez. Un corte sin cobertura completa conserva el motivo de no disponibilidad; el otro corte y la actividad se calculan de forma independiente. Ajustar únicamente los mensajes de la tarjeta que hoy afirman que todo activo debe cotizar en USD.

## Risks / Trade-offs

- Si falta un vínculo de Yahoo, una cotización elegible o la TRM de un día, la tarjeta sigue sin poder valorar ese corte. Una ausencia del proveedor se puede recuperar con la próxima sincronización histórica del mismo mes; no se fabrican valores. El botón de la captura encola `PRICES`, que actualiza precios vigentes; la serie mensual se recupera con el trabajo existente `PRICES_HISTORY`.
- La nueva serie se limita al último mes completo y la tarjeta conserva su alcance. La fuente de TRM se atribuye en la documentación y en la nota de la tarjeta conforme a la [publicación oficial](https://www.datos.gov.co/d/32sa-8pi3).

## Migration Plan

Verificar la tabla, las consultas, la concurrencia y las reglas de acceso en Postgres local representativo. Un eventual despliegue autorizado aplica primero las migraciones, luego la sincronización histórica actualizada y finalmente la lectura de la tarjeta. Validar que haya filas de los dos cortes antes de considerar el incidente resuelto. Para retirar la valoración, restaurar el lector anterior y conservar la tabla para diagnóstico. Si también se retira la ingesta COP, mantener la autorización del despacho histórico. El despliegue o la ejecución contra un entorno remoto requieren autorización específica.

La cola administrada de `pg_net` puede conceder lectura a `PUBLIC`. Se retira la credencial de un solo uso de la cola porque el migrador ordinario no controla esos permisos. Un tercero puede repetir el aviso y adelantar la recogida de un trabajo ya autorizado, pero no elegir su identificador, crear trabajo ni obtener el resultado por HTTP. El aviso y la ausencia de trabajo reciben la misma respuesta vacía. La autorización pendiente vence a los cinco minutos. Una cola alterada o un aviso perdido aún pueden afectar la disponibilidad. [Despliegue y recuperación](../../../docs/solucion-de-problemas-local.md#despliegue-de-la-sincronización-histórica).
