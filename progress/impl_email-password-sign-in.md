# Inicio de sesión con correo y contraseña

- **Especificación:** [propuesta](../openspec/changes/email-password-sign-in/proposal.md), [diseño](../openspec/changes/email-password-sign-in/design.md) y [tareas](../openspec/changes/email-password-sign-in/tasks.md).

## Cierre y puesta en producción

- Se eligió la opción A: formulario de correo y contraseña primero, con enlace mágico y recuperación por correo disponibles debajo.
- Revisión independiente y chequeo de cierre aprobados tras corregir el origen del callback en loopback y aislar las escrituras de sesión del proxy. La repetición de ambas suites Playwright pasó sobre el código corregido; las 11 tareas quedaron completas.
- La configuración de Auth y correo del entorno hospedado requiere autorización aparte; los prerrequisitos están en [diseño](../openspec/changes/email-password-sign-in/design.md#risks--trade-offs).

## Evidencia local — 2026-12-01

- Base `7b5ecf6` más cambios locales de esta feature: formularios y rutas `auth`/`login`, `src/lib/supabase` e i18n/validaciones, configuración de cabeceras, pruebas Auth y runner local. No depende de migraciones nuevas.
- Línea base: 763 pruebas Vitest aprobadas. `pnpm test:run src/__tests__/auth/ src/__tests__/proxy.test.ts`: 30 aprobadas, incluidas las regresiones encontradas en revisión (origen `127.0.0.1` y cookies de sesión previas). `pnpm lint` pasó con dos advertencias preexistentes; `pnpm typecheck` y `openspec validate email-password-sign-in --strict` pasaron. Verificador de reportes: 7/7 pruebas.
- `node init-full.mjs` pasó (arnés, secretos y suite Vitest completa) sobre `7b5ecf6` más el diff de la feature tras la revisión. Se compararon los hashes de los 37 archivos de código, pruebas y runner con su copia efímera para Playwright. SHA-256 del índice de evidencia (rutas ordenadas, espacio, hash de cada archivo y salto LF entre entradas): `4428ed50d59e719cd607102410c2118ace2a970cf9c920d5a1795a7fee293835`.
- `node scripts/ci-e2e/run.mjs --email-password-sign-in`: build de producción y 9/9 Playwright, sin omisiones; incluyó correo real de Mailpit, sesión revocada, recuperación inicial y posterior, conservación de identidad y rol `VIEWER`, y teclado, pegado y atributos de autocompletado en móvil. La regresión revisada conservó el verificador mágico con una sesión anterior pendiente de renovación y comprobó las cabeceras HTTP finales. El gestor de contraseñas del navegador no se probó.
- `node scripts/ci-e2e/run.mjs`: build de producción y 5/5 del piloto, sin omisiones. Ambos modos corrieron en un checkout sin `.env.local`, sobre Supabase y Mailpit efímeros, y confirmaron la limpieza de sus proyectos. El runner conserva el límite real del proxy y espera que haya presupuesto antes de un caso cuando la IP de loopback lo agota.
- Se revisaron capturas de escritorio y móvil de los formularios y el foco en Chromium. Con los colores del tema, el contraste calculado de texto principal/secundario, botón primario e indicador de foco supera 10:1 tanto en claro como en oscuro. Se cerraron las sesiones de navegador y el servidor visual temporal; los puertos de prueba quedaron libres.
- Para repetir los recorridos, usar un checkout sin credenciales locales y la [guía del piloto](../docs/cicd.md#repetir-el-piloto-en-un-checkout-limpio). Para revertir, retirar el cambio de aplicación; las contraseñas establecidas en Supabase se conservan, como se describe en [diseño](../openspec/changes/email-password-sign-in/design.md#migration-plan).

## Trazabilidad

| Requisito | Pruebas |
| --- | --- |
| R1 | E2E «entra con contraseña y el servidor y API ven la cuenta» y «los formularios móviles funcionan con teclado y envían contraseñas solo por POST». |
| R2 | Vitest «escribe cookies en la respuesta de acceso y rechaza POST de otro origen» y E2E «entra con contraseña y el servidor y API ven la cuenta». |
| R3 | E2E «establece y reemplaza una contraseña conservando identidad y permisos». |
| R4 | Vitest «responde igual ante credenciales inválidas y no crea sesión» y E2E «establece y reemplaza una contraseña conservando identidad y permisos». |
| R5 | Vitest «la solicitud es indistinguible y no habilita cambios» y E2E «la recuperación de un correo inexistente no crea una cuenta». |
| R6 | Vitest «actualiza solo con el JWT verificado en el POST» y E2E «establece y reemplaza una contraseña conservando identidad y permisos». |
| R7 | Vitest «el permiso se emite solo al canjear con el indicador y verificador de recuperación», «la vista pide a Auth el usuario del mismo JWT antes de mostrar el formulario», «rechaza autorización fabricada, vencida, ausente o de otra sesión o intento» y las regresiones de paso al handler en `proxy.test.ts`; E2E «un formulario anterior no puede modificar otra cuenta o sesión». |
| R8 | E2E «ofrece otro enlace si está vencido, reutilizado o se abre en otro navegador». |
| R9 | Vitest «conserva ruta y consulta y rechaza destinos ambiguos»; E2E «entra con contraseña y el servidor y API ven la cuenta» y «el enlace mágico conserva el registro y acceso existentes». |
| R10 | Vitest «conserva el origen externo de loopback aunque Next normalice la URL»; E2E «el enlace mágico conserva el registro y acceso existentes» y «el correo vuelve al callback de recuperación y la Site URL conserva solo el flujo ordinario», que también comprueba las cookies de las respuestas HTTP finales. |
| R11 | E2E «mantiene portada demo y protección web y API después de salir». |
| R12 | E2E «los formularios móviles funcionan con teclado y envían contraseñas solo por POST»; Vitest para el origen de los tres POST y la ausencia de cookies ante rechazos. |

Fuentes: [Vitest](../src/__tests__/auth/) y [Playwright](../tests/e2e/email-password-sign-in.spec.ts).
