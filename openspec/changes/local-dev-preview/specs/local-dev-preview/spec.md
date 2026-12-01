## ADDED Requirements

### Requirement: R1 — Arranque explícito y local
El launcher SHALL abrir Chrome visible con la portada de un Next de desarrollo dedicado, después de verificar que Next y el doble HTTP responden exclusivamente en loopback.

#### Scenario: Arranque sano desde el comando propuesto
- **WHEN** el desarrollador ejecuta `pnpm dev:preview` con dependencias y navegador disponibles
- **THEN** se abre la portada en Chrome, ambos servicios escuchan solo en `127.0.0.1` en puertos propios y el terminal identifica el modo sintético y cómo cerrarlo

### Requirement: R2 — Sesión precargada en un perfil dedicado
El launcher SHALL precargar una identidad sintética `OWNER` sin intervención ni credenciales reales exclusivamente en un perfil desechable de Playwright/Chrome; solo el doble de esa ejecución podrá autenticarla.

#### Scenario: El perfil dedicado entra como propietario
- **WHEN** se abre la ventana del launcher
- **THEN** la primera visita muestra cuenta iniciada y cartera sintética sin pantalla de login ni importación de estado del navegador personal

#### Scenario: El doble no concede identidad por defecto
- **WHEN** se visita una ruta privada desde otro contexto limpio o se presenta material de sesión alterado, ausente o de otra ejecución
- **THEN** no se obtiene la identidad de propietario de la vista previa

### Requirement: R3 — Recorrido de las pantallas existentes
La vista previa SHALL mostrar las pantallas reales de resumen, operaciones, nueva operación, edición, importación, avanzado y miembros con datos sintéticos suficientes para revisar su estado y sus formularios sin enviar datos.

#### Scenario: Resumen, avanzado y miembros cargan con datos semilla
- **WHEN** el `OWNER` navega por `/`, `/avanzado` y `/settings/members`
- **THEN** ve una métrica del resumen sintético, el contenido de análisis avanzado con datos semilla y el listado y formulario de administración de miembros sin redirección ni error de carga

#### Scenario: Operaciones y formularios sin envío
- **WHEN** el `OWNER` abre `/trades`, navega a `/trades/new`, abre la edición desde el vínculo de la operación semilla y visita `/import`
- **THEN** ve la operación semilla, el formulario nuevo, el formulario de edición con el valor de esa operación y el selector de bróker y campo de archivo al seleccionar un bróker; no se envían formularios

### Requirement: R4 — Configuración y cachés aisladas
El launcher SHALL usar un entorno de ejecución de lista positiva y artefactos propios de Next, sin cargar archivos `.env*` del proyecto ni heredar credenciales, destinos o proxies reales.

#### Scenario: Variables y archivos señuelo no llegan al runtime
- **WHEN** un proyecto descartable contiene `.env*` señuelo y el proceso padre define destinos, claves y proxies señuelo
- **THEN** el hijo y su cliente usan solo configuración sintética, los señuelos no aparecen en peticiones ni logs y ningún receptor señuelo recibe llamadas

#### Scenario: Instancia de desarrollo simultánea
- **WHEN** ya existe una instancia normal del mismo proyecto en ejecución
- **THEN** el preview arranca con otros puertos y su propia salida y cachés, sin reutilizar ni alterar los procesos o artefactos de aquella instancia

### Requirement: R5 — Tráfico de negocio solo local
La vista previa SHALL confinar el tráfico de negocio de cliente y servidor a los orígenes sintéticos, sin ejecutar sync, backfill ni OTP y rechazando localmente operaciones no admitidas, sin persistencia ni reenvío.

#### Scenario: Recorrido sin egreso de negocio
- **WHEN** se recorren las pantallas de preview, incluidas las lecturas de mercado cacheadas
- **THEN** la inspección de tráfico de navegador y servidor observa solo destinos sintéticos y la compilación resuelve fuentes con la fixture local, sin descargar recursos para el recorrido

#### Scenario: Acciones fuera del alcance
- **WHEN** se intenta invocar sync, backfill, OTP o una escritura no admitida en el entorno de preview
- **THEN** se rechaza localmente sin encolar trabajo, contactar proveedores, enviar correo ni escribir datos de negocio; ambas bases de mercado quedan confinadas aunque el intento se origine del lado servidor

### Requirement: R6 — Comportamiento anónimo y despliegues normales
Fuera del launcher, la aplicación SHALL conservar sus rutas públicas, redirecciones y respuestas de autorización sin habilitar la identidad sintética en el build de producción.

#### Scenario: Navegador anónimo en ejecución normal
- **WHEN** se visita un Next normal con un contexto limpio
- **THEN** `/` presenta el demo público, `/login` y `/auth/error` presentan sus pantallas públicas sin iniciar sesión, las rutas privadas redirigen a `/login` y las API protegidas representativas responden `401`

#### Scenario: El build normal no concede la sesión de la fixture
- **WHEN** se prueba localmente el build de producción con un servicio de Auth independiente que no reconoce la sesión sintética
- **THEN** no existe ruta de arranque o de concesión de sesión preview y la navegación privada y las API siguen denegando el acceso

### Requirement: R7 — Cierre y diagnóstico
El launcher SHALL cerrar de forma acotada sus recursos propios tras el cierre del navegador, interrupción o fallo de arranque, con diagnóstico sin tokens cuando falle.

#### Scenario: Cierre de ventana o interrupción
- **WHEN** se cierra la ventana dedicada o se envía Ctrl+C al launcher
- **THEN** terminan los procesos propios y quedan libres sus puertos; se retiran el perfil y árbol temporales sin cerrar otros procesos

#### Scenario: Arranque incompleto
- **WHEN** el arranque falla tras abrir algún recurso o no queda listo dentro del plazo
- **THEN** el comando sale con código no cero, identifica la etapa sin revelar tokens y comprueba la liberación de sus recursos o informa cuáles siguen pendientes
