# Revisión y pulido de la UI

## Para retomar

- Rama `feat/ui-polish`, basada en `origin/main` (`3b795aa`). La línea base del worktree pasó 833 pruebas en 88 archivos con `pnpm test:run`.
- [Propuesta, requisitos](../openspec/changes/ui-polish/proposal.md), [opciones de diseño](../openspec/changes/ui-polish/design.md) y [tareas](../openspec/changes/ui-polish/tasks.md).
- Las propuestas son maquetas, no una modificación de la aplicación. Capturas locales: `%LOCALAPPDATA%/Temp/opencode/investment-ui-evidence/`.
- Revisión preliminar de las maquetas: Sol A 8,0/B 8,7; Astra A 8/B 9; Terra A 8/B 8,5. Los tres prefirieron B. Los puntos comunes fueron tamaño de ejes y notas en móvil, fecha exacta del corte parcial y claridad de los filtros. Sol y Terra también pidieron conservar el detalle mensual. Estas notas no corresponden a la app implementada ni al conjunto final.
- Especificación y opción B aprobadas en la conversación. Publicación: [PR #9](https://github.com/HeberYesid/investment-tracker/pull/9).
- Navegación, tema, operaciones, formularios, importación, análisis anual, miembros y acceso implementados. Pasaron ambos recorridos locales (`preview_muestra_las_siete_pantallas` y `ui_polish_mantiene_pantallas_controles_y_foco_a_320px`).
- El panel se integró en `1d551be`. En Chromium, aplicar y limpiar fechas cambió la serie y conservó la valoración actual y el cierre mensual. La vista previa sintética comprueba también la exportación PNG y los ejes a 390 px.
- Ronda 1: Sol **8,1/10**, Astra **8,3/10** y Terra **8,2/10**, sobre las mismas 27 capturas reales con datos sintéticos. Señalaron importes partidos en Operaciones móvil, alcance poco visible del rango, densidad en Análisis avanzado móvil y estados ambiguos de Importar. Axe no reportó infracciones en los estados medidos.
- Ronda 2: Sol **8,9/10**, Astra **9,1/10** y Terra **8,5/10**, sobre las mismas 27 capturas de esta versión. Se resolvieron los problemas de composición móvil. Los tres pidieron aclarar qué operaciones oculta el filtro y quitar «CSV» del título de una pantalla que también admite Excel.
- Para la ronda 3 se aclararon ambos textos, se unificó la notación USD en las cifras del panel y se compactó el rango en escritorio. El aspecto de los campos de fecha nativos depende del navegador.
- Ronda 3: Sol **9,8/10**, Terra **10,0/10**; Astra llegó a su límite de uso antes de emitir una nota. Las 27 capturas de esta versión pasaron la comprobación con axe. Sol pidió una presentación de fecha coherente en español. La ronda 4 muestra `dd/mm/aaaa` en reposo y conserva el campo nativo al enfocar o abrir el calendario.
- Ronda 4: Sol **9,2/10**, Astra **9,6/10**, Terra **9,0/10** sobre las mismas 27 capturas, sin infracciones de axe. Los hallazgos pendientes fueron los rótulos del precio unitario, las fechas de corte anual, la TRM antes de importar y la distinción entre valor actual y rango del gráfico. Con `deb405a` pasaron `node init-full.mjs` y [el CI con Supabase efímero](https://github.com/HeberYesid/investment-tracker/actions/runs/47340772072).
- Ronda 5: Sol **9,6/10**, Astra y Terra **10,0/10** sobre las mismas 27 capturas. Sol pidió identificar qué se carga cuando aparece el indicador debajo del formulario de importación. Con `7c63204` pasaron `node init-full.mjs` y [el CI con Supabase efímero](https://github.com/HeberYesid/investment-tracker/actions/runs/47341527479).
- Ronda 6: Sol **9,3/10**, Astra **9,6/10** y Terra **10,0/10** sobre 29 capturas. La carga del historial quedó clara; faltaba identificar la moneda de la comisión y distinguir el tema activo del destino del control. `b3129b1` pasó `node init-full.mjs`, build y los dos recorridos sintéticos.
- Ronda 7: Sol **9,1/10**, Astra **10,0/10** y Terra **8,5/10** sobre las mismas 29 capturas, sin infracciones de axe. Los hallazgos fueron el alcance inicial del rango, cómo incluir operaciones menores de 1 USD, el método de rendimiento anual y la fecha de la TRM de importación. `cfcf045` pasó `node init-full.mjs` y [el CI con Supabase efímero](https://github.com/HeberYesid/investment-tracker/actions/runs/47343063996).
- Pendiente: aplicar y verificar los hallazgos del consejo, volver a capturar, ejecutar el cierre técnico y presentar el conjunto final en el PR. El E2E con Supabase desechable se verifica en GitHub Actions porque Docker Desktop no tiene el motor Linux activo en esta máquina. La aprobación visual final corresponde a la persona solicitante.

## Trazabilidad

- R1 → `aplica el rango a la evolución y presenta las métricas antes del cierre mensual` y `conserva el resumen al aplicar y limpiar filtros`.
- R2 → `conserva centavos y ambos avisos cuando conviven estimaciones y precios antiguos`, `explica los datos incompletos y distingue historial no verificado de ausencia` y `permite reintentar la carga inicial sin mostrar datos internos`.
- R3–R4 → `ui_polish_mantiene_pantallas_controles_y_foco_a_320px`: ancho de página, tema oscuro, foco de la navegación y selección de archivo por teclado.
- R5 → `gráficas con una cartera sintética en Chromium`, `preview_muestra_las_siete_pantallas` y `ui_polish_mantiene_pantallas_controles_y_foco_a_320px`: rango, exportación, destinos, edición con datos precargados, importación, filtro de operaciones y redirección anónima.
