# Agentic Engineering Loop

La [guía de trabajo](guia-agentes.md) distribuye responsabilidades. Las [reglas del repositorio](../README.md#trabajo-con-agentes) establecen los controles obligatorios para todas las rutas.

## Selección de ruta

| Condición | Ruta | Evidencia esperada |
|---|---|---|
| Riesgo bajo, cambio claro y reversible | **Rápida** | Comprobación puntual y revisión del diff. |
| Riesgo medio y alcance verificable | **Estándar** | Criterios observables, plan breve, pruebas relevantes y revisión. |
| Riesgo alto o crítico y alcance verificable | **Seria** | Contrato aprobado, TDD, Gherkin si hay comportamiento compartido, pruebas del flujo real y revisión independiente. |
| Incertidumbre que impide decidir o verificar, con cualquier riesgo | **Investigación (`spike`)** | Pregunta, límite de tiempo, evidencia y decisión. Si el riesgo es alto o crítico, pide una decisión humana antes de pasar a implementación. |

Si cambia el riesgo o surge una duda que impide verificar el resultado, pausa la parte afectada y vuelve a elegir ruta.

## Ejecución

- Acordar objetivo, exclusiones, permisos, presupuesto, criterios de aceptación y evidencia. En [SDD](specs.md), la propuesta contiene el acuerdo, el diseño justifica las decisiones y las tareas forman el plan.
- Separar en ramas y carpetas de trabajo distintas solo cambios independientes. Resolver antes las dependencias de contratos, migraciones y decisiones.
- Para lógica de negocio, API, permisos, migraciones y defectos reproducibles, confirmar primero que la prueba falla por el motivo previsto. Aplicar la corrección mínima, verificar y refactorizar sin alterar el resultado.
- Para reglas de negocio compartidas, describir el escenario y el efecto observable. Por ejemplo, si un usuario VIEWER intenta editar una operación, la API debe responder 403 y conservar los datos.

## Política de autonomía

Detén la acción afectada y pide una decisión cuando cambie el alcance o la seguridad, falten datos, credenciales o permisos, se agote el presupuesto de tiempo, coste o intentos, o no haya evidencia nueva para continuar. También si hay que debilitar una prueba o garantía, o si la revisión detecta un hallazgo HIGH o BLOCKER.

Respeta los límites del entorno, los permisos efectivos y la protección de ramas.

## Cierre

Contrasta el resultado y las exclusiones con la [evidencia ejecutada](verification.md). Registra los riesgos, la revisión exigida y la decisión. Si falta evidencia, deja en la nota el último resultado comprobado, el bloqueo y la siguiente acción con su autorización.

## Aprendizaje validado

Convierte defectos reproducibles en pruebas de regresión, restricciones críticas en controles automáticos y decisiones duraderas en [registros de arquitectura](adr/README.md). Cada tres a cinco tareas, revisa qué detectó errores, qué pasos sobran y qué documentación quedó obsoleta.
