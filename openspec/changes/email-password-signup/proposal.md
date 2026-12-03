# Registro con correo y contraseña

## Why

Hoy el alta se hace por enlace mágico y la contraseña se puede configurar después. La nueva opción permite elegir una contraseña al crear la cuenta y conserva el enlace mágico para quien lo prefiera.

## What Changes

- Añadir «Crear cuenta» en `/login` y un formulario público en `/auth/signup`.
- Usar la política de registro y confirmación de correo de Supabase Auth. El alta repetida no cambia la contraseña de una cuenta existente.

## Requirements

### R1 — Alta desde la pantalla de acceso

CUANDO un visitante sin sesión elige «Crear cuenta», el sistema DEBE ofrecer un formulario en español para registrarse con correo y contraseña, usable con teclado y en móvil.

### R2 — Sesión según la política de confirmación

CUANDO Supabase Auth acepta el alta, el sistema DEBE respetar su política de confirmación de correo antes de establecer una sesión, con retorno a un destino interno seguro.

### R3 — Protección de cuentas existentes

CUANDO Auth identifica que el correo ya existe, el sistema DEBE conservar la cuenta y su contraseña y mostrar la misma confirmación pública que para un alta que espera correo.

### R4 — Límites del alta y flujos existentes

El sistema DEBE aceptar credenciales de registro solo en el cuerpo de un `POST` del mismo origen, sujeto al límite vigente de autenticación, y conservar el acceso por contraseña, el enlace mágico y la recuperación.

## Capabilities

### New Capabilities

Ninguna.

### Modified Capabilities

- `auth-and-membership`: añade el registro directo con contraseña a los flujos definidos en [`email-password-sign-in`](../email-password-sign-in/proposal.md).

## Impact

Interfaz de Auth, nuevo endpoint de registro y pruebas. La política de altas, los roles, la base de datos y la configuración remota quedan fuera del cambio. El proveedor decide si exige confirmación antes de emitir una sesión.

## Aprobación

El usuario aprobó incorporar la implementación existente el 2026-12-03, después de revisar su alcance y confirmar que todavía no estaba en `main`.
