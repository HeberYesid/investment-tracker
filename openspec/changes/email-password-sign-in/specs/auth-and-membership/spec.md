# Delta de autenticación y membresías

## ADDED Requirements

### Requirement: Inicio de sesión con correo y contraseña
El sistema SHALL autenticar a una cuenta existente con su correo y contraseña y establecer la sesión de la aplicación. El sistema MUST usar la misma identidad, el mismo perfil y las mismas membresías, roles y selección de portafolio que al entrar con enlace mágico (R2–R4).

#### Scenario: Sesión de la misma cuenta visible en servidor y API
- **WHEN** una cuenta con contraseña válida y un portafolio activo inicia sesión con sus credenciales
- **THEN** la siguiente página renderizada en servidor y la API protegida reconocen su identidad y conservan el portafolio activo y los permisos de la cuenta que entra con enlace mágico

#### Scenario: Fallo de credenciales sin revelar cuentas
- **WHEN** se envía una contraseña incorrecta, se intenta entrar en una cuenta que no tiene contraseña o se usa un correo inexistente
- **THEN** el estado HTTP y el mensaje en español son iguales en los tres casos y no se establece una sesión nueva

### Requirement: Destino interno después del inicio de sesión
El sistema SHALL volver al destino interno seguro de `next` después de entrar con contraseña o enlace mágico. El sistema MUST usar `/` cuando no haya un destino inequívoco y seguro (R9).

#### Scenario: Mantener ruta y consulta
- **WHEN** el usuario entra correctamente desde `/login` con `/trades?filter=active` como destino
- **THEN** se le dirige a `/trades?filter=active`

#### Scenario: Fallback para destinos no seguros
- **WHEN** el usuario entra correctamente con `next` ausente, externo o ambiguo (por ejemplo, dos destinos, doble barra o separadores codificados en la ruta)
- **THEN** se le dirige a `/`

### Requirement: Solicitud de configuración o recuperación de contraseña
El sistema SHALL permitir solicitar un enlace por correo para una cuenta existente, con o sin contraseña. La confirmación pública MUST ser la misma para un correo existente y uno inexistente (R5).

#### Scenario: Solicitud sin revelar ni crear una cuenta
- **WHEN** el visitante solicita el enlace para un correo sintácticamente válido
- **THEN** recibe la misma confirmación y el mismo estado HTTP independientemente de si existe la cuenta; para una dirección inexistente no se crea usuario, perfil, portafolio ni membresía

### Requirement: Cambio de contraseña tras verificar el correo
El sistema SHALL autorizar establecer o sustituir la contraseña solo tras verificar un enlace de recuperación válido, mientras la autorización corresponda a la identidad, sesión e intento del formulario. El sistema MUST ofrecer solicitar otro enlace cuando el presentado no se pueda usar (R3, R6–R8).

#### Scenario: Establecer la primera contraseña
- **WHEN** alguien con una cuenta sin contraseña verifica su enlace vigente y guarda una contraseña admitida
- **THEN** puede entrar con esa contraseña o por enlace mágico en el mismo usuario, con su perfil, portafolio y roles

#### Scenario: Sustituir una contraseña
- **WHEN** alguien con una cuenta con contraseña verifica su enlace vigente y guarda una contraseña admitida
- **THEN** puede entrar con la nueva contraseña y la anterior ya no abre una sesión nueva

#### Scenario: Enlace vencido, consumido, inválido o abierto en otro navegador
- **WHEN** llega un enlace que no se puede verificar o un código que no se puede canjear
- **THEN** el usuario puede solicitar otro enlace en español y ese intento no da acceso al formulario ni crea o extiende una autorización

#### Scenario: Sesión ordinaria o autorización que no corresponde
- **WHEN** se accede directamente al formulario, se manipula `next`, se presenta un código de enlace mágico, se envía una autorización ausente, fabricada o vencida, o se envía un formulario anterior tras cambiar la cuenta, la sesión o el intento
- **THEN** se rechaza la operación sin modificar ninguna contraseña; una visita sin autorización vigente no muestra el formulario de cambio

### Requirement: Interacción accesible con credenciales
El sistema SHALL permitir operar los formularios de credenciales en móvil y con teclado, incluyendo etiquetas y foco visibles, autocompletado, pegado, control de visibilidad de la contraseña y anuncio de estados. El sistema MUST aceptar contraseñas en el cuerpo de un POST del mismo origen (R12).

#### Scenario: Entrada con teclado y autocompletado
- **WHEN** el usuario recorre el formulario de inicio de sesión o de contraseña nueva en móvil o con teclado
- **THEN** el campo de correo del login usa `autocomplete="username"`, los campos usan `current-password` o `new-password` según corresponda, y se pueden pegar y mostrar u ocultar contraseñas sin perder etiquetas ni foco

#### Scenario: Estados y envío de datos
- **WHEN** se envían credenciales o se solicita un enlace y se recibe una respuesta
- **THEN** la página anuncia el error o la confirmación en español y las contraseñas enviadas aparecen solo en el cuerpo de un POST del mismo origen

## MODIFIED Requirements

### Requirement: Magic link signup and login
El sistema SHALL conservar el acceso por enlace mágico de Supabase al enviar un correo desde `/login`, incluido el registro con la política vigente. Tras el canje válido del enlace MUST escribir las cookies de sesión y redirigir al destino interno seguro o, por defecto, a `/` (R9–R11).

#### Scenario: Successful sign-in on a fresh visit
- **WHEN** un visitante anónimo abre `/` por primera vez
- **THEN** permanece en la portada demo y puede abrir `/login` para iniciar sesión

#### Scenario: Magic link request accepted
- **WHEN** el visitante envía un correo válido con «Enviar enlace mágico» en `/login`
- **THEN** se confirma la solicitud sin revelar si existe la cuenta y el registro mediante enlace mágico conserva la política vigente

#### Scenario: Magic link callback establishes session
- **WHEN** el usuario abre el enlace mágico y llega a `/auth/callback` con un código válido
- **THEN** el sistema canjea el código, escribe las cookies Supabase y dirige al destino seguro o a `/` si falta

#### Scenario: Expired or invalid magic link
- **WHEN** el usuario llega a `/auth/callback` con un código de enlace mágico vencido o inválido
- **THEN** se le dirige a `/auth/error`, con un mensaje comprensible en español y acceso de regreso a `/login`

#### Scenario: Sign out
- **WHEN** alguien autenticado envía un POST a `/api/v1/auth/signout`
- **THEN** se cierra la sesión y se devuelve una respuesta de éxito; desde la acción «Salir» se vuelve a `/login`, una navegación posterior a una página protegida pide iniciar sesión y `/` vuelve a mostrar la demo

### Requirement: Authenticated route protection
El sistema SHALL bloquear solicitudes anónimas a rutas protegidas. En páginas MUST redirigir a `/login` y preservar la ruta y consulta originales en `next` cuando corresponda. En API protegidas MUST devolver HTTP 401 con `{ error: { code: "UNAUTHORIZED", message: "No autenticado." } }`. `/` y las entradas públicas de autenticación siguen siendo accesibles (R11).

#### Scenario: Protected page without session
- **WHEN** una solicitud anónima llega a `/trades`, `/import` u otra página protegida, con o sin consulta
- **THEN** se redirige a `/login` con el destino original cuando corresponde

#### Scenario: Protected API without session
- **WHEN** una solicitud anónima llega a `/api/v1/trades`, `/api/v1/dashboard/summary` u otra API de aplicación protegida
- **THEN** recibe 401 con el JSON vigente de no autenticación

#### Scenario: Allowlisted routes remain reachable
- **WHEN** una solicitud anónima llega a `/`, `/login`, `/auth/callback`, `/auth/error`, la solicitud de recuperación o el POST de salida
- **THEN** la protección de rutas no bloquea la solicitud; cada ruta de Auth aplica sus validaciones propias

### Requirement: Spanish UI for auth
El sistema SHALL mostrar en español el inicio de sesión, los formularios de recuperación, el menú de usuario, la página de error y los estados en línea. Los textos MUST vivir en el diccionario de Auth `src/lib/i18n/auth.ts` (R1, R10, R12).

#### Scenario: Login page in Spanish
- **WHEN** un visitante abre `/login`
- **THEN** encuentra un único campo «Correo electrónico», seguido de «Contraseña», «Iniciar sesión», «Enviar enlace mágico» y «Configurar o recuperar contraseña» en ese orden, y ve en español la confirmación al solicitar el enlace mágico

#### Scenario: Auth error page in Spanish
- **WHEN** el usuario llega a `/auth/error`
- **THEN** ve una explicación en español y un enlace de regreso a `/login`, con opción de pedir otro enlace si se trata de recuperación
