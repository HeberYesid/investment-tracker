# Verificación — Cómo demostrar que el trabajo funciona

> Regla de oro: **el agente no dice "funciona", lo demuestra**.
> Toda feature termina con evidencia ejecutable, no con afirmaciones.

## Niveles de verificación

### Nivel 1 — Typecheck (obligatorio)

Verifica que el código compila sin errores de tipos:

```bash
pnpm exec tsc --noEmit
```

### Nivel 2 — Lint (obligatorio)

Verifica que el código sigue las convenciones de estilo:

```bash
pnpm lint
```

### Nivel 3 — Tests unitarios (obligatorio)

Toda función pública tiene al menos un test en `tests/` o `src/__tests__/` que:

1. Cubre el camino feliz.
2. Cubre al menos un camino de error si la función puede fallar.

```bash
pnpm test:run
```

Durante el desarrollo, puedes filtrar por carpeta o archivo para verificar solo
lo que estás cambiando. Por ejemplo:

```bash
pnpm test:run src/__tests__/calculations
```

El filtro no sustituye la suite completa: `node init-full.mjs` ejecuta
`pnpm test:run` sin filtros. En el cierre, esa ejecución cubre el nivel 3;
no lances `pnpm test:run` por separado para la misma versión.

### Nivel 4 — Build (obligatorio)

Verifica que el proyecto compila para producción:

```bash
pnpm build
```

### Nivel 5 — Tests E2E (obligatorio para flujos críticos)

Para features que tocan la UI (páginas, formularios, flujos de navegación):

```bash
pnpm test:e2e
```

### Nivel 6 — Trazabilidad de requirements (obligatorio para features con `"sdd": true`)

Cada `R<n>` de `openspec/changes/<name>/proposal.md` debe poder mapearse a al
menos un test concreto en `tests/`. El reviewer rechaza si falta cobertura.

El implementer documenta el mapa en `progress/impl_<name>.md`:

```markdown
## Trazabilidad
- R1 → `test_dashboard_summary_returns_equity`
- R2 → `test_dashboard_summary_empty_portfolio`
- R3 → `test_evolution_chart_daily_grouping`
```

## Verificación de migraciones

Las migraciones se validan con smoke tests en PGlite:

```bash
pnpm test:run src/__tests__/migrations
```

La migración `0001_foundation.sql` es inmutable. Cambios al schema → nueva `000N_*.sql`.

## Anti-patrones (no hacer)

- ❌ "He añadido el componente, debería funcionar." → falta test ejecutable.
- ❌ Test que solo verifica que la función no lanza excepción. → tiene que
  comprobar el resultado concreto.
- ❌ Mock del cliente Supabase sin tipar. → usa datos reales con tipado Zod.
- ❌ Marcar la feature como `done` sin pasar el script de verificación.
- ❌ Dejar `console.log` de debug en el código.

## Verificación final antes de marcar una feature como `done`

Usa el [modelo de revisión](revision-agentes.md). Antes y después de las pruebas
ejecuta `node scripts/review-version.mjs` y compara ambos resultados. Conserva
la huella en el informe externo de revisión o en la conversación. Para comprobar
una huella recibida usa `node scripts/review-version.mjs HUELLA` reemplazando
HUELLA por los 64 caracteres. Un cambio local invalida esa comparación.
La huella identifica el contenido de trabajo y el commit, incluidos archivos
nuevos que Git no ignora. No cubre dependencias instaladas, variables de entorno
ni archivos ignorados. Los finales de línea pueden variar entre equipos.

El chequeo local exige escáner y configuración de Vitest. Incluye las pruebas
del arnés. Para depurarlas por separado usa
`node --test scripts/catalog.test.mjs scripts/harness.test.mjs`.
El catálogo comprueba identificadores, nombres, estados, documentos y tareas
de cierre SDD. El revisor confirma la aprobación humana y que cada prueba
demuestra realmente el requisito correspondiente.

```bash
node init-full.mjs
```

Lo ejecuta el revisor, o quien cierra si no se exige revisión independiente.
Registra el resultado y el SHA verificado en la evidencia de cierre. Si hay
cambios sin commit, identifica también el diff y los archivos nuevos que forman
parte de lo verificado: el SHA por sí solo no identifica ese contenido.

El líder comprueba que el resultado es válido para la versión que va a cerrar
y lo reutiliza. Si falta evidencia o cambian los archivos que el chequeo valida
(incluidos código, pruebas, dependencias o entradas del arnés), repite la
verificación antes de cerrar. Este chequeo no sustituye lint, tipos, build, E2E
ni la revisión que correspondan.

Si falla, **no** marques la feature como `done`. Registra el fallo y la siguiente
acción en `progress/impl_<name>.md`; si no se puede continuar, marca solo la
feature asignada como `blocked` en `feature_list.json`.
