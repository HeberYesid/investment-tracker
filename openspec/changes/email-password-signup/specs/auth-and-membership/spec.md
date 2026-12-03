# Delta de registro con contraseña

## ADDED Requirements

### Requirement: Registro con correo y contraseña

El sistema MUST permitir que un visitante sin sesión se registre desde `/auth/signup`, con un formulario en español accesible desde `/login`. MUST respetar la política de alta y confirmación de Supabase Auth.

#### Scenario: Alta con confirmación de correo
- **WHEN** un visitante usa «Crear cuenta» con un correo nuevo, y Auth exige confirmación
- **THEN** se muestra una confirmación sin iniciar sesión; el enlace válido completa el alta y dirige al destino interno seguro o a `/`

#### Scenario: Auth permite sesión inmediata
- **WHEN** Auth acepta el alta de un correo nuevo y emite una sesión sin exigir confirmación
- **THEN** se establece esa sesión y la redirección mantiene un destino interno seguro

### Requirement: Protección del endpoint de registro

El endpoint MUST aceptar las credenciales en un `POST` del mismo origen, aplicar los límites vigentes de Auth y preservar la cuenta cuando el correo ya existe. El inicio de sesión, el enlace mágico y la recuperación MUST conservar su comportamiento.

#### Scenario: Alta repetida
- **WHEN** Auth indica que el correo ya existe
- **THEN** la respuesta pública es la misma confirmación neutra que en un alta a la espera de correo y la contraseña anterior sigue funcionando

#### Scenario: Solicitud inválida o fuera de política
- **WHEN** el origen o los datos son inválidos, se supera el límite o Auth deshabilita el alta
- **THEN** se rechaza la solicitud sin establecer sesión ni publicar credenciales o detalles internos
