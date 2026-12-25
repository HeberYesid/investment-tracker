# Controles del trabajo con agentes

## Diagnóstico inicial

La [guía práctica](../docs/guia-agentes.md) y el [procedimiento de revisión](../docs/verification.md) explican el flujo. El cambio afecta a las herramientas del repositorio. Conserva las entradas del catálogo y las notas de otras tareas.

Pasaron las pruebas del catálogo, del cierre obligatorio y de la huella. El escáner no detectó secretos. La referencia inicial de Vitest ya registraba fallos de migraciones. El primer cierre reprodujo fallos en los archivos de esquema y autenticación, incluidos límites de cinco segundos en el esquema.

El segundo `node init-full.mjs` pasó 88 de 90 archivos. La preparación de autenticación agotó 10 segundos y tres casos de esquema agotaron 5 segundos. La huella antes y después coincidió. ESLint pasó en los scripts modificados.

Como diagnóstico, `pnpm test:run src/__tests__/migrations/auth.test.ts src/__tests__/migrations/schema.test.ts --maxWorkers=1 --testTimeout=60000 --hookTimeout=60000` pasó 75 de 75 pruebas. Se cambiaron dos variables solo en esa ejecución. Este resultado no sustituye el cierre estándar.

## Verificación tras integrar la mejora de rendimiento

La [integración de las mejoras de pruebas](https://github.com/HeberYesid/investment-tracker/pull/17) acotó el número de trabajadores simultáneos y cambió la preparación de las pruebas de esquema. En la versión local basada en `42b27a9`, `pnpm test:run` pasó las 908 pruebas de 95 archivos en 79,81 segundos. Se usaron Node 22.22.0 y pnpm 11.5.2, sin ampliar tiempos ni excluir casos. El resultado de cierre y la huella del árbol con cambios locales quedan en el informe de la sesión.
