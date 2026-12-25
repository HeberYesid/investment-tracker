## 1. Referencia y pruebas

- [x] 1.1 Congelar respuestas financieras y de las rutas con reloj fijo y datos sintéticos antes de modificar el cálculo. Cubrir incidencias y permisos del diseño. R4, R6, R7.
- [x] 1.2 Registrar el trabajo de referencia en pruebas de Vitest. Generar 90, 180 y 360 compras con UUID únicos, un activo y broker, una unidad a 10 USD al día desde 2024-01-01, comisión cero, sin cotizaciones y reloj a las 20 UTC del último día. Contar filas aplicadas al libro, llamadas, proyecciones y bytes. R1, R2, R5.
- [x] 1.3 Añadir pruebas que fallen con las lecturas históricas superfluas y la serie duplicada al filtrar. Verificar que evolución y rendimientos anuales conservan sus datos. R1, R4, R7.

## 2. Dashboard

- [x] 2.1 Separar carga actual e histórica, extraer frescura y mantener contratos del agregado y rutas individuales. Verificar lecturas con dobles de Supabase. R1, R4, R7.
- [x] 2.2 Probar primero y luego implementar la proyección de página y la reducción de propiedades en usuario y demo. Comparar bytes con la misma muestra. R1, R2, R7.
- [x] 2.3 Probar cambios rápidos, navegación, error, reintento, borrado de rango y cambio de cuenta. Aislar filtros y comprobar que solo se actualiza la serie hasta una recarga completa. R3, R7.

## 3. Evolución y cierres

- [x] 3.1 Añadir pruebas de equivalencia corte a corte y del límite de aplicaciones, extraer la transición por día y conectar el cursor. Repetir las mediciones con un calentamiento y al menos 20 muestras para mediana y p95, sin procesos concurrentes. R5, R6.
- [x] 3.2 Probar equivalencia COP y permisos en base sintética local. Registrar consultas, filas, planes y bloques para 10, 40 y 100 parejas. R7, R8.
- [x] 3.3 Si los planes cumplen el diseño, probar el límite de dos solicitudes y añadir la migración, pruebas PGlite y consumidor. En caso contrario documentar la decisión de conservar la lectura anterior. R8.

## 4. Verificación

- [x] 4.1 Registrar la trazabilidad de cada requisito a pruebas y adjuntar comparativa antes y después en la nota de la feature. Verificar tipos, lint y las comprobaciones aplicables de docs/verification.md. R1–R8.
- [x] 4.2 Con autorización para iniciar Next, verificar compilación y flujo de navegador con datos ficticios, navegación, hidratación, errores, sincronización y demo. Medir bytes RSC y renderizados. Mantener pendiente el cierre si falta evidencia. R1–R3, R7.
- [x] 4.3 Solicitar revisión independiente de resultados, trazabilidad y permisos, con node init-full.mjs sobre la versión de cierre. R1–R8.
