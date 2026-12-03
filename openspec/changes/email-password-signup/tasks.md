# Tareas de implementación

## 1. Integrar después de la aprobación

- [x] 1.1 Revisar el commit local `df6dc5c` contra `main`. Integrar el formulario, el límite y el endpoint sin cambiar las políticas vigentes. Cubre R1–R4.
- [x] 1.2 Verificar con Vitest origen y cuerpo inválidos, política deshabilitada, confirmación, sesión inmediata, destino seguro y repetición del alta. Cubre R2–R4.
- [x] 1.3 Ejecutar Playwright con Supabase y Mailpit efímeros: registrar, confirmar el correo, salir, entrar con la contraseña y demostrar que un alta repetida no la cambia. Verificar el enlace mágico y la recuperación, y revisar el formulario con teclado y en móvil. Cubre R1–R4.

## 2. Verificar para revisión

- [x] 2.1 Registrar trazabilidad, ejecutar `node init-full.mjs`, lint, tipos y build, y obtener la revisión independiente. Cubre R1–R4.
