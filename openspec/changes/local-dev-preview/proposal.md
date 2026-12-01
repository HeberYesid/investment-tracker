## Why

Hoy, para inspeccionar las secciones privadas de investment-tracker en desarrollo hay que iniciar sesión manualmente. Un recorrido local con datos sintéticos permite revisar las pantallas y sus formularios sin solicitar credenciales ni relajar la protección de la app normal.

## What Changes

- Proponer `pnpm dev:preview` como comando explícito que arranca Next en desarrollo y un doble HTTP sintético en loopback, y abre una ventana Chrome controlada por Playwright.
- Precargar en esa ventana una sesión de propietario (`OWNER`) de una cartera sintética y proporcionar los datos mínimos para recorrer las secciones actuales.
- Aislar el entorno, los artefactos y el perfil de navegador del desarrollo normal; cerrar los recursos propios al terminar.

## Requirements

### R1 — Arranque explícito y local
CUANDO el desarrollador ejecuta `pnpm dev:preview`, el sistema DEBE abrir la portada de una instancia dedicada de Next en desarrollo en una ventana visible tras comprobar que Next y su doble HTTP están listos y escuchan exclusivamente en loopback.

### R2 — Sesión precargada en un perfil dedicado
CUANDO se abre la ventana de vista previa, el sistema DEBE precargar exclusivamente en un perfil desechable de Playwright/Chrome una sesión sintética `OWNER` que solo autentica el doble local de esa ejecución, sin pedir correo, contraseña ni otra credencial real.

### R3 — Recorrido de las pantallas existentes
MIENTRAS está activa la sesión sintética, el sistema DEBE mostrar las pantallas reales de resumen (`/`), operaciones (`/trades`), nueva operación (`/trades/new`), edición de una operación semilla (`/trades/[id]/edit`), importación (`/import`), avanzado (`/avanzado`) y administración de miembros (`/settings/members`) con datos sintéticos suficientes para inspeccionar sus formularios y estados principales sin enviar datos.

### R4 — Configuración y cachés aisladas
MIENTRAS se ejecuta la vista previa, el sistema DEBE usar un entorno explícito y artefactos de Next separados de la instancia normal, sin importar archivos `.env*` del proyecto, credenciales, destinos ni proxies reales del entorno heredado.

### R5 — Tráfico de negocio solo local
MIENTRAS se ejecuta la vista previa, el sistema DEBE confinar el tráfico de negocio del navegador y del servidor a los destinos locales sintéticos, sin ejecutar sincronización, backfill ni envío de OTP; cualquier contrato fuera del recorrido se rechaza localmente sin persistencia ni reenvío.

### R6 — Comportamiento anónimo y despliegues normales
MIENTRAS se usa la aplicación fuera del launcher, el sistema DEBE conservar el comportamiento vigente: la portada demo y `/login` y `/auth/error` son públicos, las páginas privadas redirigen al usuario anónimo, las API protegidas representativas devuelven `401` y el artefacto de producción no habilita la identidad sintética.

### R7 — Cierre y diagnóstico
CUANDO se cierra la ventana dedicada, se interrumpe el comando o falla el arranque, el sistema DEBE liberar en tiempo acotado solo sus procesos, listeners y archivos temporales, con diagnóstico accionable en caso de fallo y sin exponer tokens.

## Capabilities

### New Capabilities
- `local-dev-preview`: recorrido local de la aplicación como propietario sintético en una instancia desechable.

### Modified Capabilities
Ninguna.

## Impact

Tooling local y pruebas de navegador; se reutilizan Node.js, Next.js y Playwright/Chrome existentes, sin Docker ni costo adicional. No cambia `pnpm dev`, el runtime desplegado, el código de la app, los contratos de API, `src/proxy.ts`, middleware, autenticación ni RLS.

## Out of scope

Probar login/OTP en la ventana sintética; simular el backend completo; verificar mutaciones de negocio, importaciones enviadas, invitaciones o procesamiento de mercado; tocar datos reales o ejecutar despliegues. La implementación queda pendiente de aprobación humana.
