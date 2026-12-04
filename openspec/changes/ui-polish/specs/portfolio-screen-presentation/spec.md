# Presentación de las pantallas del portafolio

## Purpose

Facilitar la consulta del valor del portafolio y el uso de los flujos existentes con diferentes tamaños de pantalla, temas y dispositivos de entrada.

## ADDED Requirements

### Requirement: El cierre mensual se distingue del rango filtrado
El sistema SHALL mostrar el resumen del último mes completo como una sección diferenciada de las métricas y la evolución que responden al filtro de fechas.

#### Scenario: Cambiar el rango de consulta
- **WHEN** se modifica el rango del panel en una cartera que muestra un resumen mensual
- **THEN** las métricas filtradas se actualizan y el resumen mensual mantiene su fecha de corte, sin aparentar que pertenece al rango filtrado

### Requirement: Los avisos permanecen asociados a los datos
El sistema SHALL mostrar un aviso textual legible junto a las métricas o el gráfico cuando sus cifras sean estimadas, estén desactualizadas o no puedan verificarse.

#### Scenario: Cotizaciones estimadas y tema oscuro
- **WHEN** las métricas se basan en el precio de las operaciones y se activa el tema oscuro
- **THEN** el estado estimado se indica mediante texto legible cerca de las cifras, sin depender del color por sí solo

### Requirement: Los controles principales caben en pantallas estrechas
El sistema SHALL mantener visibles los controles y el contenido entre 320 px y 1440 px sin desplazamiento horizontal de página. El desplazamiento de una tabla ancha se limita a su contenedor.

#### Scenario: Consultar y navegar a 320 px
- **WHEN** se abre la portada, Análisis avanzado, Operaciones, Nueva operación, Editar operación, Importar, Miembros o Acceso a 320 px
- **THEN** no aparece desplazamiento horizontal de página y se puede operar sus controles principales

### Requirement: El foco sigue la composición visual
El sistema SHALL presentar un indicador de foco visible en sus controles, con un orden de tabulación coherente con la lectura de la pantalla.

#### Scenario: Abrir Operaciones desde el panel con teclado
- **WHEN** se usa Tab desde la parte superior del panel
- **THEN** los destinos de la navegación aparecen en un orden predecible y se puede abrir Operaciones pulsando Enter al llegar a ese enlace

### Requirement: Los destinos y controles existentes siguen disponibles
El sistema SHALL conservar los destinos, filtros, formularios y condiciones de acceso existentes al aplicar los cambios de presentación.

#### Scenario: Recorrer las secciones existentes
- **WHEN** se navega desde la portada con una sesión de propietario
- **THEN** se pueden abrir la lista de operaciones, los formularios de una operación, el formulario de importación, el análisis anual y la configuración de miembros

#### Scenario: Visita anónima a una sección privada
- **WHEN** una persona sin sesión abre Operaciones desde la navegación
- **THEN** llega a Acceso sin ver datos privados
