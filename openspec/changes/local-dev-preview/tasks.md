## 1. Entorno y doble sintético

- [x] 1.1 Escribir la prueba `preview_entorno_y_caches_aislados` con señuelos en el entorno y `.env*` y una instancia Next normal concurrente. Preparar el árbol y entorno por lista positiva y asegurar salida y cachés propias. Cubre: R4.
- [x] 1.2 Escribir la prueba `preview_rechaza_sesion_ajena`. Aislar del precedente de membresías un doble con identidad efímera por ejecución, cartera activa `OWNER`, miembro, operación editable y lecturas mínimas de activos, brókeres y mercado. Cubre: R2, R3.
- [x] 1.3 Escribir `preview_rechaza_acciones_fuera_de_alcance` con receptores señuelo en navegador y servidor. Cercar destinos locales, negar sync, backfill, OTP y escrituras, y fijar ambas bases de mercado al doble; verificar también fuentes locales sin instalar ni descargar recursos. Cubre: R4, R5.

## 2. Launcher y ventana dedicada

- [x] 2.1 Escribir `preview_arranque_explicito_loopback` y `preview_perfil_owner_dedicado`. Registrar `pnpm dev:preview`; arrancar doble y Next dev con health checks antes de abrir Chrome visible con estado precargado. Probar además que un contexto limpio del mismo origen no comparte la sesión. Cubre: R1, R2.
- [ ] 2.2 Escribir `preview_cierra_ventana_o_interrupcion` y `preview_limpia_arranque_incompleto`. Implementar cierre idempotente; comprobar los casos cierre de Chrome, Ctrl+C y fallo inducido con recursos iniciados, incluido que no se detiene otra instancia. Cubre: R7. La regresión Win32 real distingue la limpieza del launcher de la salida del comando; el shim `pnpm.cmd` queda en su prompt de lote.

## 3. Recorrido y regresión normal

- [x] 3.1 Ejecutar `preview_muestra_las_siete_pantallas` en Chrome: comprobar datos representativos en resumen y avanzado, formulario nuevo, edición vinculada y precargada desde una fila semilla, formulario de importación previo a envío y administración `OWNER` con listado y formulario. Registrar destinos de red de navegador y servidor en `preview_recorrido_solo_local`. Cubre: R3, R5.
- [x] 3.2 Ejecutar `preview_no_altera_acceso_normal` en un Next sin launcher: `/` muestra demo; `/login` y `/auth/error` son públicas sin enviar OTP; las rutas privadas redirigen y API de operaciones y miembros responden `401`. Cubre: R6.

## 4. Verificación y trazabilidad

- [x] 4.1 Ejecutar `pnpm lint`, `pnpm typecheck`, `pnpm test:run`, los nuevos casos de navegador y las regresiones E2E aplicables; reejecutar la fixture de membresías si se comparte código con ella. Registrar resultados, mapa R→test y cierre de recursos en `progress/impl_local-dev-preview.md`. Cubre: R1–R7.
- [x] 4.2 Ejecutar `pnpm build`, `preview_build_no_acepta_sesion_sintetica` contra el build local con un doble Auth independiente y `node init.mjs`. Revisar el diff para confirmar que no cambia la app normal y validar el cambio con `openspec validate local-dev-preview --strict`. Cubre: R4, R6.
