# Tareas: integridad de importaciones y valoración

El número entre paréntesis identifica el hallazgo de la auditoría. Cada corrección empieza con una regresión que reproduce el fallo. La [propuesta](proposal.md) define los requisitos y el [diseño](design.md) describe cómo aplicarlos.

## 1. Importaciones completas

- [x] 1.1 **Evitar el truncamiento de archivos grandes (#3).** Guardar juntas la vista previa y sus filas, y cargar el conjunto completo en detalle y confirmación. Probar un archivo con 1.001 candidatas bajo un límite de lectura de 1.000, el detalle con filas inválidas, todas las decisiones y solo las primeras 1.000, un fallo de guardado y una vista previa legada con filas faltantes. **R10–R13.**

## 2. Confirmaciones seguras

- [x] 2.1 **Impedir operaciones duplicadas al confirmar (#1).** Bloquear y cerrar cada importación en una transacción con éxito parcial explícito. En PostgreSQL local con dos conexiones, probar confirmaciones simultáneas, fallo fatal antes del cierre, reintento tras perder la respuesta, lotes parciales, aislamiento por rol y portafolio, dos archivos distintos y el bloqueo de un `PREVIEWED` legado con operaciones asociadas. **R1–R5, R12–R13.**

## 3. Saldos completos

- [x] 3.1 **Evitar que el dashboard publique saldos parciales (#2).** Entregar un libro coherente y un histórico completo a sus consumidores, o indicar que los datos no están disponibles. Verificar que 1.001 compras de una unidad a USD 100 valoradas a ese precio suman USD 100.100, que los precios posteriores a la fila 1.000 llegan al gráfico y que un error de lectura se distingue del portafolio realmente vacío. **R6–R9.**

## 4. Moneda del histórico

- [x] 4.1 **Conservar la moneda del proveedor y aplicar FX histórica (#4).** Verificar que COP 40.000 con una tasa aplicable se guarda como COP 40.000 y USD 10; que una tasa ausente o posterior evita guardar el punto; que el benchmark solo acepta USD explícito; y que el legado dudoso queda fuera de la valoración. Probar la recuperación local repetible con evidencia y la elegibilidad del mensual y la evolución. **R14–R18.**

## 5. Cierres de eToro

- [x] 5.1 **Representar cierres totales y parciales una sola vez (#5).** Verificado con extractos sintéticos: apertura y cierre repetidos en ambas hojas, apertura de 10 unidades con ventas de 4 y 6, cierres distintos de importes iguales, cierre sin precio comprobable, dividendos y comisiones. **R19–R22.**

**Validación aplazada por decisión del usuario (2026-12-02):** no hay un extracto real anonimizado con las dos hojas ni una fuente que documente la moneda del precio de cierre y la continuidad del remanente en el XLSX. El cierre de la entrega acepta la cobertura sintética; el importador sigue señalando los cierres ambiguos como incidencias.

## 6. Verificación integrada

- [x] 6.1 **Revisar el flujo completo.** Confirmar el inventario de migraciones en el entorno local, recorrer importación y dashboard con Playwright sobre el build y revisar el diff de forma independiente. Ejecutar `pnpm lint`, `pnpm typecheck`, `pnpm build` y `node init-full.mjs` (incluye Vitest). Registrar pruebas por requisito, bloqueos y condiciones de reversión antes del cierre. **R1–R22.** [Evidencia y límite de eToro](../../../progress/impl_audit-portfolio-data-integrity.md).
