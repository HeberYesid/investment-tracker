# Inicio de sesión con correo y contraseña

## Why

Para entrar hoy hay que abrir el correo y usar un enlace cada vez. La contraseña permite iniciar sesión directamente y conserva el enlace mágico para quienes lo prefieran y para el registro existente.

## What Changes

- En `/login`, mostrar primero «Correo electrónico», «Contraseña» e «Iniciar sesión», seguidos de «Enviar enlace mágico» y «Configurar o recuperar contraseña» (opción A).
- Usar el mismo flujo de verificación por correo para poner la primera contraseña o sustituir una olvidada en una cuenta ya existente.
- Conservar la identidad, el portafolio activo y los permisos de la cuenta, así como la sesión SSR, la portada demo pública y la protección de páginas y API privadas.

## Requirements

### R1 — Orden y operación del formulario
CUANDO un visitante abre `/login`, el sistema DEBE presentar un único campo «Correo electrónico», seguido de «Contraseña», «Iniciar sesión», «Enviar enlace mágico» y «Configurar o recuperar contraseña», en ese orden visual y de navegación.

### R2 — Inicio con contraseña y sesión SSR
CUANDO Supabase Auth acepta las credenciales de una cuenta existente, el sistema DEBE establecer la sesión en las cookies normales, de modo que la siguiente página de servidor y una API protegida reconozcan al usuario.

### R3 — Identidad y permisos compartidos
CUANDO una cuenta existente configura o recupera su contraseña y accede con cualquiera de los métodos, el sistema DEBE conservar su identificador Supabase, su perfil, su portafolio activo y sus membresías y roles.

### R4 — Credenciales rechazadas
SI la contraseña es incorrecta, la cuenta no tiene contraseña o el correo no existe ENTONCES el sistema DEBE devolver el mismo estado y mensaje de credenciales inválidas en español, sin establecer una sesión nueva.

### R5 — Solicitud de configuración o recuperación
CUANDO se solicita un enlace para una dirección sintácticamente válida, el sistema DEBE devolver la misma confirmación pública para una cuenta existente y una inexistente, sin crear una cuenta.

### R6 — Enlace vigente y contraseña nueva
CUANDO el usuario verifica un enlace de recuperación vigente e introduce una nueva contraseña admitida, el sistema DEBE guardarla para esa misma cuenta, ya sea su primera contraseña o el reemplazo de una anterior.

### R7 — Autorización del cambio de contraseña
MIENTRAS falte una autorización de recuperación vigente, obtenida al verificar el correo y vinculada a la identidad, sesión e intento correspondientes, el sistema NO DEBE habilitar el formulario ni efectuar el cambio de contraseña.

### R8 — Enlace no utilizable
SI el enlace o el código de recuperación expira, ya se usó, resulta inválido o se abre sin el verificador del navegador que lo solicitó ENTONCES el sistema DEBE ofrecer solicitar otro enlace sin habilitar el cambio de contraseña con ese enlace.

### R9 — Destino tras autenticarse
CUANDO el inicio con contraseña o enlace mágico termina correctamente, el sistema DEBE dirigir al destino interno seguro de `next`, conservando ruta y consulta, con `/` como destino si falta o resulta ambiguo o externo.

### R10 — Registro y acceso con enlace mágico
CUANDO un visitante elige «Enviar enlace mágico», el sistema DEBE conservar el registro según la política vigente y el acceso por correo para cuentas existentes, con confirmación que no revela si existe la cuenta y errores de callback en español.

### R11 — Sesión cerrada y rutas públicas o privadas
MIENTRAS no haya sesión, incluso después de salir, el sistema DEBE mostrar la portada demo en `/`, mantener accesibles las rutas públicas de autenticación, redirigir las páginas protegidas a `/login` con el destino original cuando proceda y responder a las API protegidas con el `401` JSON vigente.

### R12 — Interacción con credenciales
El sistema DEBE ofrecer formularios en español operables con teclado y en móvil, con etiquetas y foco visibles, autocompletado apropiado, pegado de contraseñas, control para mostrarlas u ocultarlas, errores y confirmaciones anunciados, y envío de contraseñas en el cuerpo de un `POST` del mismo origen.

## Capabilities

### New Capabilities

Ninguna; los dos métodos pertenecen a la misma capacidad.

### Modified Capabilities

- `auth-and-membership`: inicio con contraseña, configuración y recuperación verificadas, destino seguro e interfaz de autenticación. El [delta](specs/auth-and-membership/spec.md) corrige dos escenarios antiguos que describían `/` como privada; la portada demo ya es pública en `src/lib/supabase/middleware.ts` y `tests/e2e/home.spec.ts`.

## Impact

- Pantallas y traducciones de autenticación, callback, validación de destino, Route Handlers de Auth y pruebas. Se reutilizan Supabase Auth, el canal de correo y la sesión SSR existentes.
- Aceptación funcional: Vitest para decisiones de autorización, redirecciones y errores; Playwright contra Supabase y Mailpit efímeros para completar ambos métodos, conservar identidad y permisos, y comprobar los rechazos. Véase [tasks.md](tasks.md).
- Sin cambios de DDL, RLS, membresías iniciales, política de registro, dependencias o costos. No incluye configuración remota, envío a buzones reales ni despliegue. Las condiciones de configuración pendientes se detallan en [design.md](design.md).

## Aprobación

`spec_ready` deja pendiente la aprobación humana de la propuesta, el diseño y las pruebas de aceptación antes de implementar.
