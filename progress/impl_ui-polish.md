# Revisión y pulido de la UI

## Para retomar

- Rama `feat/ui-polish`, basada en `origin/main` (`3b795aa`). La línea base del worktree pasó 833 pruebas en 88 archivos con `pnpm test:run`.
- [Propuesta, requisitos](../openspec/changes/ui-polish/proposal.md), [opciones de diseño](../openspec/changes/ui-polish/design.md) y [tareas](../openspec/changes/ui-polish/tasks.md).
- Las propuestas son maquetas, no una modificación de la aplicación. Capturas locales: `%LOCALAPPDATA%/Temp/opencode/investment-ui-evidence/`.
- Revisión preliminar de las maquetas: Sol A 8,0/B 8,7; Astra A 8/B 9; Terra A 8/B 8,5. Los tres prefirieron B. Los puntos comunes fueron tamaño de ejes y notas en móvil, fecha exacta del corte parcial y claridad de los filtros. Sol y Terra también pidieron conservar el detalle mensual. Estas notas no corresponden a la app implementada ni al conjunto final.
- Especificación y opción B aprobadas en la conversación. Publicación: [PR #9](https://github.com/HeberYesid/investment-tracker/pull/9).
- Navegación, tema, operaciones, formularios, importación, análisis anual, miembros y acceso implementados. Pasaron ambos recorridos locales (`preview_muestra_las_siete_pantallas` y `ui_polish_mantiene_pantallas_controles_y_foco_a_320px`).
- Pendiente: integrar el panel con los estilos compartidos, comprobar el conjunto en la vista sintética y enviarlo a los tres revisores. La aprobación visual final corresponde a la persona solicitante.

## Trazabilidad

- R3–R4 → `ui_polish_mantiene_pantallas_controles_y_foco_a_320px`: ancho de página, tema oscuro, foco de la navegación y selección de archivo por teclado.
- R5 → `preview_muestra_las_siete_pantallas` y `ui_polish_mantiene_pantallas_controles_y_foco_a_320px`: destinos, edición con datos precargados, importación, filtro de operaciones y redirección anónima.
