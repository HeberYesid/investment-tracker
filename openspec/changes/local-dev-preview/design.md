## Context

La frontera de sesión está en `src/proxy.ts` y `src/lib/supabase/middleware.ts`: el flujo normal consulta `auth.getUser()`; cada página conserva sus comprobaciones posteriores. Miembros exige una membresía activa `OWNER` y lista los miembros del portafolio. Edición consulta una operación no borrada por UUID **y** portafolio activo antes de renderizar su formulario.

La fixture `tests/fixtures/portfolio-memberships-browser.test.mjs` ya ejercita esta frontera con un doble HTTP, datos de cartera y cookies en contextos aislados. Su arranque usa `next start`, puertos fijos y mezcla `process.env`; el preview no debe reutilizar ese arranque. `tests/fixtures/public-demo/start-app.mjs` demuestra el patrón de árbol temporal y fuentes locales, no el aislamiento completo de variables.

## Goals / Non-Goals

**Objetivo:** con un comando, abrir la app real como propietario sintético para navegar y ver formularios. Separar su entorno, datos y procesos del desarrollo normal.

**Fuera de alcance:** emular Supabase completo, reemplazar pruebas de RLS o verificar OTP y escrituras de negocio. No añadir rutas, controles visuales, guardas o excepciones de autenticación a la app, ni usar Docker o servicios remotos.

## Decisions

### D1 — Launcher y árbol desechable (R1, R4)

`pnpm dev:preview` invoca un script Node explícito. El launcher arranca primero su doble HTTP y luego un `next dev` dedicado, ambos en `127.0.0.1` con puertos libres asignados a la ejecución. El health check confirma que responde la instancia recién iniciada; una colisión no habilita reutilizar un servidor ajeno. Se abre Chrome solo después de ambos checks y de la precarga de sesión. El terminal muestra que es una vista sintética y cómo salir; no propone abrir la URL en el navegador habitual para obtener la sesión.

Preparar un árbol temporal con lista positiva de fuentes, recursos y configuración no secreta necesarios, reutilizando dependencias ya instaladas. No copiar `.env*`, el repositorio completo, ni artefactos `.next` de la raíz; tampoco enlazar el directorio del proyecto como raíz de Next. La salida y cachés de `cacheComponents: true` quedan en el árbol propio, sin cambiar esa configuración. El árbol es una instantánea del código de trabajo, sin promesa de hot reload desde el original; para refrescarlo basta reiniciar el comando. Frente a arrancar en la raíz sobrescribiendo unas variables, la copia evita la carga automática de `.env*` y la contaminación de artefactos normales.

### D2 — Identidad aceptada solo por el doble (R2, R6)

Abrir Chrome visible con contexto Playwright nuevo y perfil temporal propio, sin perfil personal, configuraciones de login ni importación de estado guardado. Reutilizar el patrón de sesión de la fixture, no su token fijo: emitir material sintético efímero por ejecución, sin firma de un emisor real, e instalar el estado de sesión solo en ese contexto antes de navegar. El doble de Auth reconoce únicamente el valor exacto emitido en esa ejecución; tokens ausentes, alterados o de otra ejecución no autentican. La clave pública sintética no concede membresía. La clave de servidor sintética, si se requiere para el demo anónimo, se limita a sus lecturas en el doble y queda fuera del cliente. No imprimir tokens ni grabar `storageState` o trazas que los contengan. Restringir la navegación/red del contexto a los orígenes de la ejecución y no confiar en el puerto para aislar cookies: el aislamiento efectivo es el perfil dedicado.

Frente a un flag, header o cookie privilegiada reconocida por la app, el flujo de `getUser()` y el resolver de membresías no cambian. El doble no existe en el build normal y el material sintético no es una sesión válida para un Supabase real. El negativo se comprueba en local mediante un backend independiente que no reconoce la identidad, no enviando material sintético a producción.

### D3 — Fixture mínima de lectura (R3)

Extraer o aislar solo los contratos necesarios de la fixture de membresías, evitando importar un archivo que registre hooks de tests, o reimplementar el subconjunto si extraerlo arriesga sus regresiones. Sembrar una identidad `OWNER`, su cartera activa, una fila de miembro, una operación editable con activo y bróker, y precios/series cacheadas sintéticas suficientes para resumen y avanzado. Usar el vínculo existente de edición de la operación semilla para comprobar que la lista y el formulario usan la misma fila. En importación basta el selector de bróker y el formulario de archivo antes de enviar. Autorizar explícitamente los RPC de lectura aunque usen POST; rechazar contratos no previstos y todas las escrituras de negocio. Si aparece una nueva dependencia de datos, añadir solo la respuesta de lectura que desbloquea la pantalla; nunca reenviar al servicio real ni devolver éxitos falsos para operaciones no implementadas.

### D4 — Aislamiento de destinos y control de egreso (R4, R5)

Construir el entorno hijo desde una lista positiva de variables operativas mínimas del sistema. No expandir `process.env` ni importar `.env*`; fijar los valores de Supabase públicos y de servidor, origen de sitio y bases de Yahoo/FX a destinos loopback de la ejecución. No heredar `NODE_OPTIONS`, proxies, secretos técnicos de sync ni variables de despliegue. Validar destinos antes del arranque, sin mostrar valores heredados. El doble no tiene ruta de passthrough. Usar también controles de red del harness del lado servidor, no confiar solo en Playwright: negar salidas de negocio fuera de los orígenes locales antes de enviar datos. La captura/intercepción de Playwright limita peticiones, navegaciones y el WebSocket local de HMR; no se permiten service workers que eludan ese control.

Rechazar fuera de la app las peticiones de sync y backfill al origen de preview antes de invocar los handlers; rechazar OTP y exchange/refresh en el doble. Como defensa adicional, apuntar **ambas** `MARKET_DATA_YAHOO_BASE_URL` y `MARKET_DATA_FX_BASE_URL` al doble que deniega proveedores, siguiendo `playwright.config.ts`, y denegar encolado/Edge Functions en el doble. El handler de `benchmark-backfill` puede alcanzar Yahoo desde el servidor, aunque el navegador intercepte toda salida; la prueba negativa debe cubrir también ese lado. No se cambian guardas ni se requiere ocultar controles de la UI normal.

`next/font/google` en `src/app/layout.tsx` pertenece a la compilación, no al tráfico de negocio. Para evitar descargas de fuentes durante el preview, reutilizar el patrón de respuestas locales de `tests/fixtures/public-demo/fonts.cjs` solo en el proceso dedicado y verificarlo con la versión instalada. Si no es compatible, documentar el bloqueo antes de sustituirlo por un mecanismo local verificado; no tocar el layout normal ni hacer fallback silencioso a Google. Las fuentes pueden ser aproximadas; no usar este modo como referencia obligatoria de fidelidad tipográfica. No descargar navegadores o dependencias desde el launcher. El contrato verificable cubre las peticiones de la app, los procesos del harness y la compilación de fuentes, no tráfico ambiental del sistema ajeno a la ejecución.

### D5 — Ciclo de vida y errores (R7)

Aplicar un timeout de arranque; manejar cierre de la ventana, Ctrl+C y fallo parcial con un cierre idempotente. Registrar PID, hora y puertos propios sin secretos. Intentar cierre normal, esperar hasta 5 s y, si siguen activos, comprobar identidad y terminar solo el árbol de procesos que abrió el launcher. Verificar salida y que ambos puertos quedan sin listener antes de retirar el árbol y perfil temporales. Un fallo de arranque o de limpieza informa la etapa y los recursos propios pendientes con salida no cero; nunca detiene otras instancias de Next o Chrome.

## Archivos creados / modificados

- `scripts/dev-preview.mjs` (nuevo): comando, arranque, controles de aislamiento y cierre.
- `tests/fixtures/local-dev-preview/` (nuevo): fixture de datos y doble HTTP reutilizable; alojar o reutilizar respuestas locales de fuentes.
- `tests/fixtures/local-dev-preview-browser.test.mjs` (nuevo): contrato de navegador, aislamiento y proceso. Si se extrae código compartido de `tests/fixtures/portfolio-memberships-browser.test.mjs`, preservar su comportamiento y volver a ejecutarla.
- `package.json` (modificación futura y acotada): registrar `dev:preview`; no cambiar `dev`, `build` ni `start`.

## Firmas nuevas propuestas

- `startPreviewBackend({ host, session }) → Promise<{ origin, close }>`: doble de alcance limitado con cierre idempotente.
- `createPreviewWorkspace(projectRoot) → Promise<{ directory, dispose }>`: árbol de ejecución aislado, sin archivos de entorno.
- `runPreview({ projectRoot, startupTimeoutMs }) → Promise<void>`: orquesta los recursos propios desde el arranque hasta el cierre.

## Dependencias

Node.js, el CLI Next.js y Playwright ya instalados, más Chrome disponible localmente o Chromium de Playwright ya instalado. Si no hay navegador compatible, fallar con indicación de preparación; sin instalación automática ni dependencias de runtime nuevas.

## Risks / Trade-offs

- Deriva del contrato del doble → comprobar pantallas y valores representativos, y fallar de forma explícita ante un contrato no cubierto.
- Cambios en Next o Playwright → comprobar en navegador y en la plataforma del proyecto el aislamiento, el cierre y la resolución de fuentes, en lugar de asumir compatibilidad con la fixture existente.
- Portafolio sintético con permisos altos → perfil efímero, validación exacta en el doble local y operaciones de escritura rechazadas.

## Migration Plan

No hay migración, publicación ni activación por defecto. Retirar el comando y sus archivos de tooling revierte la capacidad sin alterar datos ni contratos de la aplicación.

## Open Questions

Ninguna que impida revisión. La implementación debe comprobar el mecanismo de fuentes y la separación efectiva de cachés en el entorno instalado.
