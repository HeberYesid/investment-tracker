# Registro con correo y contraseña

## Alcance del cierre

- [PR #7](https://github.com/HeberYesid/investment-tracker/pull/7) y [especificación](../openspec/changes/email-password-signup/proposal.md). Aprobación humana el 2026-12-03. Se incorporó el commit local `df6dc5c` como `10901ed`, sobre la base `5c8976e`.
- No se modificó la configuración hospedada. Verificar en el entorno autorizado la política de confirmación, la entrega de correo y los destinos permitidos antes de dar por comprobado ese entorno.

## Evidencia local

- Base: 785 pruebas en 88 archivos. Versión con el registro y la corrección del verificador: 47 pruebas dirigidas de Auth y proxy y 7 pruebas del verificador de CI. La regresión del usuario ofuscado reprodujo la sobrescritura del verificador antes del ajuste.
- `node init-full.mjs`, `pnpm typecheck`, `pnpm lint` y validación estricta de OpenSpec pasaron. Lint conserva dos avisos del escáner de secretos.
- `node scripts/ci-e2e/run.mjs --email-password-sign-in` pasó después del último ajuste: build de producción, 17 migraciones verificadas y 10/10 pruebas con Chromium y Mailpit. El stack `it-ci-8b562902-620` se retiró al terminar. Se revisaron capturas a 320 y 1280 px: campos etiquetados, foco visible y sin desbordamiento en móvil.
- La revisión independiente aprobó R1–R4 tras comprobar la corrección del verificador y su regresión. Esta aprobación fue estática; el E2E de Auth se ejecuta explícitamente porque el CI general ejecuta las pruebas piloto.
- Base de la verificación: `5c8976e`. Huella SHA-256 de las 17 rutas modificadas en `src/`, `tests/` y `scripts/`: `9304f4a0fb6147278364c19557ed63888caa1bd436f23d402b3cca1f74b4963a` (hash Git y ruta, ordenados por ruta).

## Trazabilidad

| Requisito | Pruebas |
| --- | --- |
| R1 | [Playwright de Auth](../tests/e2e/email-password-sign-in.spec.ts): enlace «Crear cuenta», campos con autocompletado, ancho móvil, foco y envío por teclado. |
| R2 | [Vitest de registro](../src/__tests__/auth/signup.test.ts): sesión inmediata y retorno seguro; prueba de correo pendiente y canje. [Playwright](../tests/e2e/email-password-sign-in.spec.ts): envío, ausencia de sesión y confirmación con Supabase y Mailpit. |
| R3 | [Vitest de registro](../src/__tests__/auth/signup.test.ts): respuesta neutra y conservación del verificador previo. [Playwright](../tests/e2e/email-password-sign-in.spec.ts): el alta repetida conserva la cuenta, la contraseña y las membresías. |
| R4 | [Vitest de registro](../src/__tests__/auth/signup.test.ts): origen, validación del cuerpo y política de alta; [pruebas del proxy](../src/__tests__/proxy.test.ts): límite y cookies; [Playwright](../tests/e2e/email-password-sign-in.spec.ts): enlace mágico y recuperación. |
