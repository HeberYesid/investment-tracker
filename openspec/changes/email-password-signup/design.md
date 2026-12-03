# Diseño del registro con contraseña

## Context

`/login` ya ofrece acceso con contraseña y enlace mágico. El callback y el cliente SSR de Supabase establecen la sesión y validan el destino. Hay una implementación local en `df6dc5c` para revisar contra esta propuesta después de la aprobación.

## Goals / Non-Goals

- Crear una cuenta con contraseña y completar el alta desde un navegador móvil o de escritorio.
- Reutilizar la cuenta, la política de Auth y el alta de perfiles y portafolios existentes. Se excluyen cambios a políticas remotas, roles, plantillas, migraciones y despliegue.

## Decisions

- Enlazar `/auth/signup` desde `/login`. Reutilizar componentes y mensajes de Auth, `autocomplete="new-password"`, validación del destino y retorno a `/login`. Una sesión existente redirige a `/`.
- `POST /api/v1/auth/signup` valida origen y cuerpo, aplica el límite de Auth existente y llama a `signUp` con el cliente SSR y un callback del mismo sitio. Las respuestas de Auth son privadas y `no-store`; las credenciales no salen en URLs ni logs. No se añade una consulta previa para saber si un correo existe.
- Si Auth exige confirmación, conservar el verificador PKCE para el callback sin emitir sesión antes de tiempo. Si devuelve una sesión conforme a su política, adoptarla con sus cookies. Ante un correo ya registrado, responder con una confirmación neutra sin modificar la contraseña ni sustituir los datos de un intento en curso.
- Alternativas descartadas: un formulario que cree usuarios con credenciales administrativas, porque evitaría la política normal de alta; reutilizar recuperación como alta, porque recuperación solo debe operar sobre cuentas existentes.

## Risks / Trade-offs

- La entrega de correo, los destinos permitidos y el estado de confirmación dependen del entorno. Verificar ambos resultados de Auth en pruebas; usar Supabase y Mailpit efímeros para el recorrido con confirmación. La configuración hospedada requiere verificación aparte.
- La reversión elimina la nueva opción y su endpoint; las cuentas creadas seguirán en Supabase y podrán usar los métodos de acceso vigentes.
