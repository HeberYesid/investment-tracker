# Revisión y pulido de la UI

## Para retomar

- Rama `feat/ui-polish`, basada en `origin/main` (`3b795aa`). La línea base del worktree pasó 833 pruebas en 88 archivos con `pnpm test:run`.
- [Propuesta, requisitos](../openspec/changes/ui-polish/proposal.md), [opciones de diseño](../openspec/changes/ui-polish/design.md) y [tareas](../openspec/changes/ui-polish/tasks.md).
- Las propuestas son maquetas, no una modificación de la aplicación. Capturas locales: `%LOCALAPPDATA%/Temp/opencode/investment-ui-evidence/`.
- Revisión preliminar de las maquetas: Sol A 8,0/B 8,7; Astra A 8/B 9; Terra A 8/B 8,5. Los tres prefirieron B. Los puntos comunes fueron tamaño de ejes y notas en móvil, fecha exacta del corte parcial y claridad de los filtros. Sol y Terra también pidieron conservar el detalle mensual. Estas notas no corresponden a la app implementada ni al conjunto final.
- Pendiente: aprobación humana del spec y elección de la composición. Tras recibirlas, implementar el panel y extender el lenguaje visual, comprobar en navegador sintético y pasar el mismo conjunto de capturas a los tres revisores solicitados. La aprobación visual final corresponde a la persona solicitante.
