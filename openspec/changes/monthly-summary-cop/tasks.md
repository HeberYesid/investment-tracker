# Tareas: valoración mensual de posiciones en COP

## 1. Cotizaciones COP verificadas

- [x] 1.1 Añadir y probar la migración de la serie mensual COP (R2–R3, R5). En Postgres local, comprobar precios y tasas positivos, vigencias inclusivas, acceso de solo lectura desde una sesión autenticada y rechazo de escrituras web. Con dos conexiones, comprobar que reintentos y escrituras simultáneas de la misma clave dejan una sola cotización.
- [x] 1.2 Implementar el histórico COP en la sincronización `PRICES_HISTORY` (R2–R3). Reproducir con Yahoo y TRM simulados: aceptar el símbolo y moneda confirmados, usar la tasa vigente del día de cotización, rechazar tasas ausentes, inválidas o ambiguas, y completar ambos cortes aunque existan filas `PRICE_HISTORY` en USD. Probar un activo vendido después del primer corte, paginación, reintento tras tasa ausente y continuidad del histórico USD ante fallo COP. Verificar las Edge Functions en el entorno local.

## 2. Lectura y valoración mensual

- [x] 2.1 En la prueba de integración del agregado, reproducir el caso mixto y comprobar primero que hoy devuelve «No disponible». Después incorporar la lectura COP verificada y comprobar USD 210 al inicio, USD 240 al cierre, +USD 30 y cero operaciones (R1, R4–R5). Cubrir la ventana UTC, viernes frente a fin de semana, activo con vínculo cambiado, cotización antigua mal etiquetada, corte sin datos, posiciones cerradas y cartera solo USD. Comprobar que API, demo, filtros y gráfico conservan sus contratos.
- [x] 2.2 Actualizar los textos de disponibilidad de la tarjeta y atribuir la TRM cuando el resumen use conversiones (R1, R4–R5). Verificar en pruebas de componente que se distinguen moneda desconocida y cotización faltante y que se conservan importes y conteos válidos; en Chromium comprobar lectura y teclado en móvil con un corte no disponible.

## 3. Integración y cierre

- [x] 3.1 En un entorno local aislado con carteras y proveedores sintéticos, ejecutar la sincronización histórica y abrir `/` autenticado para comprobar los dos cortes y el cambio, también tras una segunda sincronización (R1–R5). Confirmar que el navegador no hace solicitudes a proveedores ni mezcla carteras.
- [x] 3.2 Ejecutar lint, tipos, build, pruebas aplicables y revisión independiente del cambio; registrar trazabilidad, evidencia de ejecución, límites y recuperación. Ejecutar el chequeo de cierre `node init-full.mjs` para la versión revisada.

## Workflow follow-up

- Antes de archivar este cambio, incorporar a la especificación base el [resumen mensual original](../monthly-portfolio-summary/specs/monthly-portfolio-summary/spec.md), que sigue en su cambio completado, para aplicar este delta en orden y conservar los requisitos restantes.
