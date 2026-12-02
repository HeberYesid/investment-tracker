## 1. Moneda del histórico y protección del legado

- [x] 1.1 Escribir regresiones de USD, COP 40.000 → USD 10, moneda incompatible y tasa ausente, vencida o futura; adaptar el parser y la sincronización hasta que pasen. Cubre: R1.
- [x] 1.2 Verificar en PostgreSQL local dos sincronizaciones concurrentes y la recuperación de una fecha con una fila legada existente; implementar persistencia idempotente sin sobrescribirla. Cubre: R1–R2.
- [x] 1.3 Probar que un precio legado de COP mal etiquetado nunca gana frente a una cotización válida ni llega a Evolución, Resumen mensual o Distribución; conservar la lectura para los roles actuales y comprobar un histórico USD elegible. Cubre: R2.

## 2. Evolución y rentabilidad

- [x] 2.1 Implementar la valoración por corte con el libro conciliado; añadir regresiones para meses sin operaciones, mes actual, rangos, cero tras liquidación y operación borrada. Cubre: R3–R4.
- [x] 2.2 Verificar paginación, antigüedad de precios, estimación frente a ausencia y consistencia entre la serie del agregado y la ruta de compatibilidad en las pruebas de carga/API. Cubre: R2–R4.
- [x] 2.3 Implementar la fórmula compartida de rentabilidad y probar compras, ventas, transferencias, dividendos, comisiones y denominador inválido. Comprobar que el modo anual consume la misma proyección y conserva el formato anterior de sus importes. Cubre: R5.
- [x] 2.4 Alinear ambas series y los resúmenes comparativos, con pruebas de cobertura completa y parcial, cierres en festivo, cero o una observación común, huecos y años con finales distintos. Cubre: R5–R6.

## 3. Gráficas y exportaciones

- [x] 3.1 Aplicar ejes legibles, fecha civil, estados y trazos desconectados; verificar en Chromium, escritorio y 390 px, un valor superior al millón, fecha en Colombia y navegación por teclado. Cubre: R4, R6–R7.
- [x] 3.2 Corregir el exportador y verificar en Chromium los tres PNG: dimensiones, contenido de la gráfica y leyenda donde aplique, incluido el caso de los iconos del S&P 500. Cubre: R8.
- [x] 3.3 Canonicalizar categorías conocidas y probar USD 75 + USD 25 para alias de país, alias de sector, dato ausente, precedencia de cotización y cambios de dimensión en la interfaz. Cubre: R9.

## 4. Verificación de entrega

- [x] 4.1 Recorrer `/` y `/avanzado` con una cartera sintética; comparar los puntos con los datos esperados y comprobar que compras sin cambio de precio no provocan rentabilidad. Documentar en `progress/impl_fix-portfolio-charts.md` la evidencia por requisito, capturas, resultados y límites. Cubre: R1–R9.
- [x] 4.2 Ejecutar lint, tipos, build y las pruebas aplicables, realizar la revisión independiente del cálculo y filtros compartidos y obtener un `node init-full.mjs` válido para la versión revisada antes del cierre. Cubre: R1–R9.
