# Guía visual de Investment Tracker

Abre los HTML descargados en tu navegador. Son interactivos y funcionan sin conexión. Selecciona un componente para consultar sus referencias. Los enlaces al código en GitHub sí requieren conexión y acceso al repositorio.

| Pregunta | Diagrama | Fuente editable |
| --- | --- | --- |
| ¿Qué comprueba la API antes de crear una operación? | [Alta manual](operaciones.html) | [JSON](operaciones.json) |
| ¿Qué se guarda antes de confirmar un archivo? | [Importación CSV](csv.html) | [JSON](csv.json) |
| ¿Qué ocurre si falla una cotización? | [Sincronización de precios](precios.html) | [JSON](precios.json) |
| ¿De dónde salen la referencia y el aviso de precios desactualizados? | [Consulta del panel](panel.html) | [JSON](panel.json) |

## Cómo se conectan los flujos

Las altas manuales y las importaciones confirmadas alimentan las operaciones de la cartera en Supabase. La vista previa también persiste datos. El [modo privado en el dispositivo](../adr/013-uso-personal.md) es una dirección futura. Si usas Supabase remoto, abrir la aplicación en localhost sigue enviando datos al servidor.

La [autorización de la API](../../src/lib/api/auth.ts) resuelve la cartera activa. Una escritura con rol VIEWER se rechaza. Si la solicitud identifica una cartera esperada distinta de la activa, debe resolverse el conflicto antes de reintentar. El [control de permisos en PostgreSQL](../../supabase/migrations/0009_role_aware_trades_imports_rls.sql) complementa los controles de la API.

El [cargador del panel](../../src/lib/dashboard/loader.ts) reúne operaciones, activos, brókeres y precios. La [valoración actual](../../src/lib/dashboard/current.ts) construye el libro de posiciones y aplica los precios. La consulta snapshot se ocupa de la referencia y la vigencia. Para investigar diferencias de rentabilidad, revisa también el [histórico](../../src/lib/calculations/historical-performance.ts) y la [rentabilidad ponderada por tiempo](../../src/lib/calculations/twr.ts).

Si faltan precios, comprueba primero los activos fallidos en la sincronización. Para una cotización en COP revisa además el tipo de cambio. El [aviso del panel](../../src/lib/dashboard/snapshot.ts) contempla precios estimados, antiguos y determinados fallos totales posteriores a la última sincronización correcta.

## Mantenimiento

Consulta el [inventario de páginas, API, funciones y tablas](inventario.md), la [arquitectura](../architecture.md), las [decisiones](../adr/README.md) y la [verificación](../verification.md).

Desde la raíz, comprueba la instalación y regenera un diagrama con estos comandos. Sustituye `csv` en ambas rutas para los demás diagramas.

```sh
node .agents/skills/archify/bin/archify.mjs doctor
node .agents/skills/archify/bin/archify.mjs finalize architecture docs/archify/csv.json docs/archify/csv.html --repo-root . --quality showcase --out-dir .archify/revision-csv
```

Cada JSON fija la revisión de Git que respalda sus referencias. Cuando cambie un flujo, revisa las líneas de origen, actualiza las conexiones y la revisión, y usa una carpeta de verificación nueva. Conserva el HTML junto a su JSON. El inventario es una fotografía del código y requiere actualización al añadir o retirar rutas o tablas.
