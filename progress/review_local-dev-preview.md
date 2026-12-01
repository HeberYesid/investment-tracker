# Revisión: local-dev-preview

- **Fecha:** 2026-11-20 13:38 (UTC−05:00)
- **Resultado:** RECHAZADO — R7 no se cumple con Ctrl+C de consola en Windows.
- **Alcance:** revisión independiente del árbol de trabajo, incluidos los archivos nuevos sin seguimiento, contra el spec aprobado y el informe de implementación. Solo se usaron datos sintéticos y servicios en loopback.

## Hallazgo bloqueante

**R7 / D5 — El comando documentado no se cierra con un evento real de Ctrl+C en Windows.** El caso automatizado existente pasa, pero en Windows llama a `process.emit("SIGINT")` dentro del launcher (`tests/fixtures/local-dev-preview/lifecycle-probe.mjs:4–11`). Eso prueba el manejador, no la entrega del evento al árbol `pnpm` → Node → Next/Chrome. El launcher registra el manejador en `scripts/dev-preview.mjs:292–311` y el README indica pulsar Ctrl+C (`README.md:123–125`).

Ejecuté `pnpm dev:preview` en una consola Win32 nueva y exclusiva (`cmd.exe`, PID 18740, inicio 13:36:56 UTC−05:00). Esperé la ventana lista y envié `CTRL_C_EVENT` por `GenerateConsoleCtrlEvent` solo a esa consola. A los **24 s** el comando seguía activo, no había confirmación de limpieza y el árbol `investment-preview-hqiIJ0` seguía presente. El cierre de emergencia encontró vivos al launcher (19108), Next (6712) y Chrome (13084) y terminó únicamente ese árbol. Confirmé que no quedaban sus procesos ni los listeners 43159/43161, retiré la junction y ese temporal exacto, y repetí la comprobación: **0 listeners de la revisión, 0 procesos de preview y 0 temporales de preview**. La prueba no identifica cuál de los intermediarios impidió el cierre.

**Para cerrar el hallazgo:** verificar el comando documentado bajo el evento real de consola Windows y automatizar una regresión en consola aislada. Debe salir por sí solo en el plazo esperado, sin perfil ni listeners restantes y sin afectar otra instancia. Conservar también las pruebas de cierre de ventana y de arranque parcial. Durante la revisión no se modificó la implementación.

## C1–C6

- [x] **C1 — Arnés:** `node init.mjs` con `VITEST_MAX_WORKERS=1` y `PNPM_CONFIG_VERIFY_DEPS_BEFORE_RUN=false` temporales, timeout 360 s: entorno listo, 707/707 pruebas en 78 archivos y escaneo de secretos limpio.
- [x] **C2 — Estado:** solo `local-dev-preview` figura `in_progress`; la aprobación humana consta en `progress/current.md`. El árbol contiene trabajo concurrente ajeno a esta revisión; no se cambiaron estados, historial ni bitácora activa.
- [x] **C3 — Arquitectura y aislamiento:** registro explícito en `package.json`; `dev`, `build` y `start` conservan sus comandos. La vista previa vive en `scripts/` y `tests/fixtures/`, sin ramas de autenticación, variables o rutas nuevas de preview en la app. `src/proxy.ts` no tiene diff y la excepción técnica de caché preexistente en el árbol no pertenece a esta entrega. La sesión y claves las genera el doble por ejecución; la credencial de servicio es sintética y no pública. La copia excluye `.env*` y `.next`, el entorno hijo no hereda proxies ni secretos, los destinos de Supabase y mercado apuntan al doble, y las guardas de navegador y servidor rechazan destinos ajenos al recorrido. El doble no reenvía ni escribe. Esto se verificó para el tráfico de negocio actual y con receptores señuelo locales; el guard de Node no pretende aislar código arbitrario ni procesos ajenos.
- [x] **C4 — Verificación funcional base:** `pnpm test:run`: 707/707; `pnpm exec tsc --noEmit --incremental false`: correcto; `pnpm lint`: 0 errores y 4 avisos ajenos a la entrega; Node: 3/3. Chrome: 5/5 en el lote de recorrido y negativo de producción (un skip esperado por el flag); el caso de dos Next pasó por separado (1/1). El build independiente se hizo con Webpack en el árbol desechable y Auth local; no repetí `pnpm build` con Turbopack ni la suite E2E pública completa. La prueba adicional del CLI real falló en R7.
- [ ] **C5 — Limpieza:** los casos automatizados normales limpiaron sus recursos y no se encontraron logs de depuración ni archivos temporales atribuibles a la feature en el diff. El `testsprite_tests/tmp/mcp.log` sin seguimiento es ajeno y no se tocó. El CLI no limpió el escenario real de Ctrl+C; fue necesaria la intervención descrita arriba.
- [ ] **C6 — SDD:** propuesta con R1–R7, diseño, delta y 9/9 tareas marcadas con referencias; `openspec validate local-dev-preview --strict` y `git diff --check` correctos. Todos los requisitos están mapeados en el informe de implementación, pero la evidencia de Windows no sostiene la tarea 2.2 ni el cierre de R7.

## Trazabilidad verificada

| Requisito | Prueba en `tests/fixtures/` | Dictamen |
|---|---|---|
| R1 | `preview_arranque_explicito_loopback` y arranque del CLI en consola aislada | Ventana visible y dos orígenes loopback confirmados. |
| R2 | `preview_perfil_owner_dedicado`, `preview_rechaza_sesion_ajena` | OWNER solo en perfil dedicado; sesión ajena, ausente o alterada rechazada. |
| R3 | `preview_muestra_las_siete_pantallas` | Siete pantallas, equity sintético de USD 264 y edición desde la fila semilla, sin enviar formularios. |
| R4 | `preview_entorno_y_caches_aislados` (Node y dos Next) | No se copiaron los señuelos; la caché del Next normal quedó intacta y este siguió respondiendo. |
| R5 | `preview_rechaza_acciones_fuera_de_alcance` (Node y Chrome), `preview_recorrido_solo_local` | Receptores señuelo sin tráfico; sync, backfill, OTP y escrituras rechazados; lecturas y HMR locales. |
| R6 | `preview_no_altera_acceso_normal`, `preview_build_no_acepta_sesion_sintetica` | Demo y páginas públicas accesibles; privadas redirigen; operaciones y miembros devuelven 401; Auth normal no acepta la sesión de preview. |
| R7 | `preview_cierra_ventana_o_interrupcion`, `preview_limpia_arranque_incompleto` y evento real de consola | Cierre de ventana, fallo inducido e interrupción simulada verdes; Ctrl+C real en Windows **falló**. Linux/macOS no evaluados. |

## Veredicto

**RECHAZADO.** No pasar a `done` hasta cerrar R7 y repetir la revisión independiente. No se modificó código, no hubo commits ni se usaron servicios remotos.
