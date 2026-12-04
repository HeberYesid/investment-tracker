# Revisión y pulido de la UI

## Why

En el panel actual, el resumen mensual y el filtro preceden al valor total de la cartera. El mismo tratamiento de borde y sombra se repite en títulos, controles y datos, lo que dificulta reconocer qué leer primero. El pulido debe dar prioridad al valor y su evolución, y mantener una presentación coherente al pasar a las pantallas de trabajo.

## What Changes

- Comparar dos composiciones del panel con las mismas cifras sintéticas: lectura de estado actual frente a consulta de evolución y cortes.
- Aplicar la dirección aprobada al panel y trasladar sus decisiones de tipografía, espacios, color, controles y foco a Operaciones, Importar, Análisis avanzado, Miembros y Acceso. Nueva operación y Editar operación reutilizarán el mismo marco visual.
- Comprobar los flujos existentes en la vista previa local, con capturas en escritorio, móvil y modo oscuro. El consejo revisará el conjunto final de capturas y la persona solicitante dará la aprobación visual definitiva.

## Requirements

### R1 — Jerarquía de la cartera
MIENTRAS el panel muestra una cartera con operaciones, el sistema DEBE presentar el valor actual, el capital invertido, la ganancia o pérdida y la rentabilidad en un bloque claramente identificable, antes del detalle histórico en el orden de lectura.

### R2 — Lectura de cifras y avisos
SI una valoración es estimada, está desactualizada o no se puede verificar, ENTONCES el sistema DEBE presentar el aviso correspondiente junto a los datos a los que aplica, con texto legible en ambos temas.

### R3 — Adaptación a móvil
CUANDO se abre una pantalla incluida entre 320 px y 1440 px, el sistema DEBE mantener visible el contenido y accesibles sus controles sin desplazamiento horizontal de página; las tablas anchas pueden desplazarse dentro de su propio contenedor.

### R4 — Controles por teclado
CUANDO se recorre una pantalla incluida con el teclado, el sistema DEBE mostrar el foco en un orden coherente con la presentación visual.

### R5 — Continuidad de flujos
El sistema DEBE conservar los destinos, filtros, formularios y condiciones de acceso existentes en las pantallas incluidas.

## Capabilities

### New Capabilities
- `portfolio-screen-presentation`: jerarquía, adaptación a pantallas estrechas y navegación por teclado de las vistas de trabajo.

### Modified Capabilities
- `dashboard-summary`: conservar las cuatro métricas con jerarquía visual diferenciada y una disposición móvil que mantenga el valor principal en primer lugar.

## Impact

Componentes de presentación del panel, gráficos, navegación, primitivas y pantallas existentes. Se reutilizan Geist, los tokens de Tailwind, Recharts y la vista previa del proyecto. No se cambian cálculos, fuentes, contratos, permisos, autenticación ni persistencia. Especificación y opción B aprobadas en la conversación; la aprobación visual de la implementación queda pendiente.
