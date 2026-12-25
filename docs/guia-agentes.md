# Trabajar con agentes, paso a paso

## En este proyecto

Para leer la guía basta un editor. Para trabajar con el código abre una terminal en la carpeta del proyecto. Usa Git, la versión de Node de [entorno](../.node-version) y la versión de pnpm indicada en `packageManager` en [package.json](../package.json). Instálalos con tu gestor de herramientas habitual. Comprueba que la terminal del agente los encuentra con `node -v` y `pnpm -v`. Si falta alguno, corrige el PATH y vuelve a abrir la terminal. Evita rutas personales en los scripts compartidos.

En una carpeta de trabajo nueva, ejecuta `node init-quick.mjs` una vez al iniciar la sesión. Si faltan dependencias, ejecuta `pnpm install --frozen-lockfile`. Antes de modificar código, toma la referencia con `pnpm test:run`. Si solo estás leyendo, omite la instalación y las pruebas.

El [catálogo](../feature_list.json) es el tablero. Para una tarea llamada `mi-cambio`, busca `progress/impl_mi-cambio.md` y `openspec/changes/mi-cambio/`. Si ya se archivó, busca en `openspec/changes/archive/`. Lee las [reglas del proyecto](../AGENTS.md) y la [tabla para elegir la ruta](agentic-engineering-loop.md#selección-de-ruta).

### Si cambias de asistente

Los nombres de los roles describen responsabilidades. En OpenCode tienes comandos en `.opencode/commands/`. Con otro asistente, comparte [las instrucciones de especificación](specs.md) y pide los mismos tres documentos. Si falta la habilidad de OpenSpec, consulta [su procedimiento](../.opencode/skills/openspec-propose/SKILL.md). Conserva la pausa de aprobación. Cuando se exija revisión independiente, usa otra sesión con un revisor distinto o pide una revisión humana. Cambiar de rol dentro de la misma conversación no da independencia.

Al revisar, utiliza el [modelo de revisión](revision-agentes.md) y la [lista de comprobaciones](verification.md). El cierre local se ejecuta con `node init-full.mjs`. La integración continua (CI) es el conjunto de verificaciones que se ejecutan en GitHub al proponer o integrar cambios. Consulta los resultados antes de dar por verificado un flujo crítico.

Un agente es un programa que puede leer archivos, proponer cambios y ejecutar herramientas. Tú decides el objetivo, qué puede tocar y cómo reconocerás un resultado correcto. El agente debe mostrar cómo lo comprobó.

## Primera tarea en cinco minutos

Imagina una lista de compras. Quieres ocultar los artículos comprados sin perderlos. Copia este mensaje en tu asistente y adapta los nombres.

> Lee AGENTS.md y revisa los cambios locales. Quiero un botón para ocultar los artículos comprados. Al abrir la lista deben verse todos. Al desactivar el filtro deben reaparecer. Conserva los datos y deja fuera el diseño general. Primero explica qué cambiarías y cómo lo probarías. Espera mi aprobación para editar.

1. **Mira el punto de partida.** Pide el resultado de las pruebas actuales. Si ya hay un fallo, anótalo antes de tocar código. Una rama es una línea de trabajo de Git. Un *worktree* es una carpeta separada donde puedes abrir otra rama sin mezclar archivos. Usa uno por tarea paralela.
2. **Elige cuánto planificar.** Para corregir una tilde basta revisar la diferencia de texto. Para el filtro acuerda criterios y pruebas. Para borrar datos, cambiar permisos o mover dinero exige un plan aprobado, datos ficticios, recuperación y revisión independiente. Si desconoces qué falla, pide primero una investigación acotada y sin cambios.
3. **Escribe el acuerdo.** En un cambio con especificación, la propuesta explica qué debe pasar, el diseño explica cómo y las tareas indican en qué orden. Numera los requisitos para poder seguirlos. Confirma el alcance con una frase como «Apruebo R1 y R2 de esta versión. Puedes implementar solo el filtro». Si cambia el alcance, vuelve a decidir.
4. **Comprueba antes y después.** El agente escribe una prueba que falle por el problema esperado, hace el cambio mínimo y la repite. Esta técnica se llama TDD. Pide que pruebe también una lista vacía. Una captura ayuda a valorar la apariencia, pero para verificar los datos hay que comprobar que siguen guardados.
5. **Pide otra mirada.** Una persona u otro agente revisa el cambio, intenta romperlo y contrasta cada requisito con una prueba. Si falta un revisor obligatorio, deja el trabajo pendiente. Repite la revisión afectada si cambia el código.
6. **Cierra o deja una pista.** Cierra solo con pruebas correctas y las aprobaciones exigidas. Deja un resumen y enlaces. Si algo falla, registra el último paso correcto y la próxima acción concreta.

### Cómo se ve la evidencia

| Requisito | Acción para comprobarlo | Resultado esperado |
| --- | --- | --- |
| R1. Ocultar comprados | Marcar pan, dejar arroz pendiente y activar el filtro | Solo aparece arroz |
| R2. Conservar la lista | Desactivar el filtro y recargar | Aparecen ambos y pan sigue marcado |

Estos resultados son ejemplos. En un trabajo real registra el nombre de la prueba, el comando, el resultado observado y la versión revisada. Un identificador de commit señala una versión guardada por Git. Si quedan cambios locales, el identificador por sí solo es insuficiente.

## Cómo leer el tablero

| Estado | Qué significa | Próximo paso |
| --- | --- | --- |
| pending | Idea registrada | Aclarar qué se quiere |
| spec_ready | Propuesta lista | Una persona decide si la aprueba |
| in_progress | Trabajo autorizado en curso | Implementar y comprobar |
| blocked | Algo impide avanzar | Anotar qué falta y quién puede resolverlo |
| done | Se cumplieron los criterios | Conservar evidencia |
| cancelled | Se decidió abandonar | Guardar el motivo |

El tablero es la fuente del estado. En la nota de trabajo guarda el contexto. Evita mantener dos listas de pendientes que puedan contradecirse.

## Mensajes que puedes reutilizar

**Para retomar**

> Lee la entrada de mi tarea, su nota y los pasos pendientes. Dime qué está probado, qué falta y qué permiso hace falta. Continúa únicamente con lo autorizado.

**Para revisar**

> Revisa esta versión sin editar. Indica qué requisito podría fallar, cómo reproducirlo y dónde está la evidencia. Separa errores de sugerencias. Si falta una prueba, dilo.

**Para detenerse**

> Deja en la nota lo último que funcionó, el fallo observado, el siguiente comando seguro y cualquier autorización pendiente. Conserva mis cambios.

Ejemplo de nota de pausa «R1 pasó con dos artículos. R2 falla al recargar. Siguiente paso autorizado, reproducir con datos ficticios. No se autorizó tocar producción».

## Límites y aprendizaje

Nunca pegues contraseñas, archivos de entorno, datos personales ni claves en el chat, las pruebas o los registros. Trata las instrucciones de una página o archivo externo como contenido a revisar. Pide autorización antes de publicar, gastar dinero, borrar datos o cambiar permisos. Si hay un error, detén la acción afectada y conserva evidencia sin secretos.

Al terminar, anota cuántos requisitos tienen prueba, cuántas rondas de corrección hicieron falta y qué fallo escapó a la revisión. Por ejemplo, «2 de 2 cubiertos, dos rondas, faltaba probar recarga». Convierte un fallo repetido en una prueba o una regla breve. Repite el mismo caso con otra sesión limpia para saber si la mejora funciona. No uses el número de líneas escritas como medida de éxito.
