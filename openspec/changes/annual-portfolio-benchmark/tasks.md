# Tareas de implementación

Iniciar solo tras la aprobación humana de la [propuesta](proposal.md).

## 1. Preparar la lectura de mercado

- **1.1 (T1) Fuera de alcance por decisión del usuario (2026-12-02):** selección e integración de una fuente real y control de punta a punta con las tres series reales. Los [sondeos públicos](../../../progress/impl_annual-portfolio-benchmark.md#fuentes-revisadas-el-2026-12-01-t1) quedan como antecedente.
- [x] 1.2 (T2) Con TDD, implementar la lectura histórica de servidor aislada con datos sintéticos para validar variante, moneda, fechas, duplicados y elegibilidad de los cierres. Probar la degradación con payload incompleto, tiempo de espera agotado, FX histórico ausente y símbolo no verificado; comprobar que nunca se consulta el RPC de precio actual para esa lectura. Cubre: R2, R5, R6, R7, R9, R10.

## 2. Construir y probar la comparación anual

- [x] 2.1 (T3) Con TDD, construir filas y cortes verificables para años completos, primer año parcial y año vigente. Probar compras tardías, cambio de año en fin de semana, sesión aún abierta, primera fecha truncada, cierre vigente retrasado, cierre anual faltante y un caso con retorno total conocido de `5 %` y `10 %` en ambas variantes frente a `0 %` de precio. Cubre: R1, R2, R3, R6, R7.
- [x] 2.2 (T4) Con TDD, reconstruir posiciones y encadenar los rendimientos en USD. Probar compra plana `0 %`, compra tardía sin dilución de ganancias previas, ventas y transferencias brutas incluyendo liquidación a `0 %`, dividendo de USD 5 y coste de USD 2 sobre USD 100 que deja `3 %`, cotización en COP con resultado `−20 %`, denominador cero, orden ambiguo y splits sin reconciliar. Cubre: R2, R4, R5, R7.
- [x] 2.3 (T5) Conectar el cargador privado y probar el flujo con dos portafolios sobre los mismos instrumentos, incluyendo historial cerrado, completo, parcial y borrado lógico. Comprobar que no se exponen operaciones ni identificadores de usuario al navegador en los datos de la tabla ni al proveedor; verificar que Inicio, agregado, endpoints anteriores, snapshot, invalidación y sincronización conservan sus contratos con las pruebas existentes y regresiones dirigidas. Cubre: R1, R7, R8, R9, R10.

## 3. Integrar la tabla en la vista

- [x] 3.1 (T6) Sustituir los montajes anteriores y la recarga del agregado por el resultado anual renderizado en servidor; conservar navegación, título, acceso, vacío con CTA, carga y error con reintento. Adaptar las pruebas de `/avanzado` para verificar una tabla de cuatro columnas, filas y fechas, `Parcial`, distinción entre `0 %` y `No disponible`, nota, estados y reintento de la vista sin llamadas a los endpoints de Inicio. Cubre: R1, R3, R6, R7, R8, R9, R10.
- [x] 3.2 (T7) Recorrer el flujo real con datos sintéticos y Playwright (`pnpm test:e2e`): acceso anónimo, portafolio activo, render inicial, errores y reintento; revisar capturas a 320 px y en escritorio, legibilidad, teclado, foco y contraste. Comprobar el tráfico del navegador y registrar el resultado en la nota de reanudación. Cubre: R1, R3, R7, R8, R10.
- [x] 3.3 (T8) Adaptar `tests/e2e/fee-quantity.spec.ts` para conservar la comprobación de USD 18 en las agrupaciones `stock` y `broker` de `/api/v1/dashboard/returns`. Adaptar los recorridos `tests/fixtures/portfolio-memberships-browser.test.mjs` y `tests/fixtures/local-dev-preview-browser.test.mjs` a la tabla, preservando el aislamiento entre portafolios y el uso de datos sintéticos locales. Cubre: R1, R8, R9, R10.

## 4. Verificar la entrega

- [x] 4.1 (T9) Mapear R1–R10 a pruebas concretas en `progress/impl_annual-portfolio-benchmark.md`; comprobar alcance y delta, ejecutar `pnpm lint` y `pnpm exec tsc --noEmit`, y registrar sus resultados. Cubre: R1–R10.
- [x] 4.2 (T10) Obtener la revisión independiente y ejecutar `node init-full.mjs` para el cierre (incluye `pnpm test:run`); verificar la misma versión con `pnpm build`. Registrar resultados y revisión según [la guía](../../../docs/verification.md#verificación-final-antes-de-marcar-una-feature-como-done). Cubre: R1–R10.

La [evidencia de T10](../../../progress/impl_annual-portfolio-benchmark.md#verificación-local) cubre la implementación sintética y sus límites de disponibilidad.
