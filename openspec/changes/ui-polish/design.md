# Diseño visual y técnico

## Context

La base `3b795aa` usa una navegación compartida, tokens de superficie y dos temas en `globals.css`. La portada renderiza primero el resumen mensual, luego el filtro y, al final, el valor actual y el gráfico. El filtro afecta las métricas y la evolución del panel; el resumen mensual corresponde al último mes completo y no depende de ese filtro.

## Goals / Non-Goals

Que el valor, la moneda y la calidad de la valoración se entiendan antes de examinar los cortes. Dar continuidad a la cabecera, los formularios y la densidad de las pantallas relacionadas. Mantener disponibles las notas que distinguen rentabilidad simple, variación de valor y rendimiento anual. No se incorporan navegación nueva, indicadores calculados, bibliotecas ni fuentes externas.

## Decisions

### Dirección visual

Ambas propuestas muestran una cartera sintética de USD 2.200.000,00 con USD 2.000.000,00 de capital, USD 200.000,00 de ganancia y 10,00 % de rentabilidad simple. Comparten el filtro, las fechas de corte y una línea de evolución dibujada con los mismos puntos. Los importes usan cifras tabulares; se conserva Geist para la app. Paleta clara propuesta: lienzo mineral `#f4f5f8`, papel `#ffffff`, tinta `#17233a`, texto secundario `#53617a`, índigo funcional `#4352c5` y azul noche `#1b2544`. Verde y rojo conservan su función para resultados; los avisos conservan texto explícito.

- **A. Estado de la cartera.** El valor tiene un plano propio y las tres cifras de apoyo se comparan en la misma franja. La evolución ocupa el ancho disponible debajo. Deja más espacio a ejes y fechas a costa de desplazar parte del cierre mensual bajo el primer pantallazo.
- **B. Mesa de análisis (recomendada).** Las cifras se leen en una columna de estado al lado de la evolución. El gráfico dispone de menos ancho, pero queda a la vista junto con las cifras y el cierre mensual en escritorio. En móvil, las dos direcciones apilan primero las cifras y después el gráfico. Los tres revisores preliminares prefirieron B por esa relación entre las cifras y el gráfico.

La persona solicitante aprobó la especificación y eligió B para la implementación en el [PR #9](https://github.com/HeberYesid/investment-tracker/pull/9).

### Implementación prevista

- Reutilizar `MainNavigation`, encabezados y controles existentes. Consolidar los valores visuales compartidos en `src/app/globals.css` y aplicar variantes locales solo cuando cumplan una función clara. Alinear orden DOM, foco y presentación.
- Recomponer `src/app/page.tsx`, `src/features/dashboard/dashboard-data-loader.tsx`, `dashboard-page-client.tsx`, `dashboard-view.tsx` y `monthly-summary-card.tsx`, con `summary-cards.tsx` y `evolution-chart.tsx` como puntos de presentación. Mostrar el alcance del rango junto al gráfico desde el inicio: las fechas no cambian la valoración actual ni el cierre mensual. Mantener la carga inicial, las advertencias, los errores, el caso vacío y la exportación de la serie.
- Identificar el período realmente mostrado por la gráfica y conservar el día exacto del corte parcial. Agrupar fechas de valoración, actividad y nota de fuente con un control de detalle reconocible. Ajustar ejes y filtros para que el texto siga siendo legible en móvil.
- Revisar páginas y componentes de Operaciones, Nueva operación, Edición, Importar, Análisis avanzado, Miembros y Acceso. Aplicar el mismo lenguaje de superficies, títulos y controles, sin sustituir la estructura de los formularios o cambiar los permisos. Cualquier texto nuevo vive en `src/lib/i18n/`.
- Se descartó un cambio exclusivamente de paleta: habría dejado el valor actual bajo el histórico y conservado la jerarquía plana. También se descartó una nueva biblioteca de componentes; las piezas actuales permiten implementar las dos composiciones.

## Risks / Trade-offs

- **Equívoco sobre el alcance de las fechas** → el rango y el cierre mensual tienen encabezados y límites visuales distintos; se comprueba que cada uno mantiene su comportamiento.
- **Cifras largas, nombres y tablas estrechas** → tamaños de columna flexibles, importes comprobados con millones y desplazamiento contenido en la tabla cuando sea necesario.
- **Contraste o pérdida de foco al cambiar de tema** → medir ambos temas y recorrer la navegación, los controles de fecha y las acciones principales con teclado.

## Migration Plan

Cambio de presentación sin migración. La reversión es revertir el PR; no hay estado persistente nuevo que restaurar.
