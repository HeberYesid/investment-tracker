# Herramientas del proyecto

Consulta solo la sección que necesites. Ejecuta los ejemplos desde la raíz de `investment-tracker`. Sustituye los valores entre `<>` antes de ejecutar un comando.

Para comprobar una CLI, usa `<comando> --version`. Si está instalada como dependencia del proyecto, usa `pnpm exec <comando>`. Si falta, indica qué operación queda pendiente. No instales herramientas ni inicies sesiones como parte de una comprobación rutinaria. Evita copiar tokens, claves, cookies o datos del portafolio en informes y capturas.

## GitHub CLI (`gh`)

Úsala para identificar el repositorio y consultar incidencias o ejecuciones de CI. Si el entorno proporciona herramientas específicas para PR y CI, sigue sus reglas de uso.

```sh
gh auth status
gh repo view --json nameWithOwner,defaultBranchRef
gh issue list --state open --limit 10
gh issue view <numero>
gh pr view <numero>
gh run list --limit 5
```

Comprueba el repositorio de destino antes de publicar comentarios o crear una PR. Una consulta de estado no requiere publicar cambios.

## Supabase CLI (`supabase`)

Para trabajar con la base de datos local, comprueba que Docker esté activo. Lee [las reglas de Supabase](../../supabase/AGENTS.md) antes de cambiar migraciones o funciones.

```sh
supabase status
supabase migration list --local
supabase db lint --local
```

Si el entorno local está detenido y la tarea requiere levantarlo, usa `supabase start`. La salida de inicio o estado puede contener credenciales. Resume solo el estado. Antes de ejecutar `db push` o `db reset`, confirma el destino y que la tarea autoriza modificarlo o borrar datos.

## Context7 CLI (`ctx7`)

Para consultar documentación actual de una biblioteca, busca primero su identificador oficial y usa el resultado en la segunda consulta. Por ejemplo, para revisar la caché de Next.js:

```sh
ctx7 library "Next.js" "App Router cache revalidation"
ctx7 docs /vercel/next.js "App Router revalidatePath after a mutation"
```

Usa el ID devuelto para la versión del proyecto cuando esté disponible. Sigue las instrucciones de Context7 del entorno sobre la ruta del ejecutable. Omite secretos y datos privados en las consultas.

## Vercel CLI (`vercel`)

Para investigar un despliegue, verifica la cuenta, localiza el despliegue del proyecto y consulta sus detalles.

```sh
vercel whoami
vercel list <proyecto>
vercel inspect <url-del-despliegue>
vercel inspect <url-del-despliegue> --logs
```

La última consulta muestra los registros de compilación. Si hay varios equipos, selecciona el correcto con `--scope <equipo>`. Para inspeccionar un despliegue existente evita ejecutar `vercel` sin argumentos, ya que puede iniciar uno nuevo.

## Chrome DevTools MCP

Úsalo para diagnosticar errores de consola, peticiones fallidas o problemas de rendimiento. Los nombres siguientes son acciones del servidor MCP. Comprueba que la sesión las expone antes de usarlas.

1. Localiza la pestaña con `list_pages` y elígela con `select_page`. Verifica la URL antes de interactuar.
2. Obtén la estructura con `take_snapshot` y reproduce el problema usando los identificadores de esa captura.
3. Revisa `list_console_messages` y `list_network_requests`. Usa `get_network_request` para inspeccionar una petición concreta.
4. Informa de la acción que produjo el fallo, la ruta sin parámetros sensibles y el código HTTP o error observado.

## Vercel Agent Browser (`agent-browser`)

Úsalo para recorrer un flujo de usuario y comprobar el resultado visible. Si necesitas iniciar la aplicación local, ejecuta `pnpm dev` en otra terminal y usa la URL que imprima. El puerto 3000 es un ejemplo.

```sh
agent-browser open http://localhost:3000
agent-browser snapshot -i
agent-browser click @e3
agent-browser snapshot -i
agent-browser close
```

Sustituye `@e3` por la referencia real del control que quieras probar. Para escribir en un campo usa `agent-browser fill @e2 "texto de prueba"`. Tras navegar o cambiar la interfaz, vuelve a obtener las referencias y comprueba el resultado antes de cerrar la sesión que abriste.
