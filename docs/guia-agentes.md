# Trabajo con agentes en Investment Tracker

| Etapa | El agente | La persona |
| --- | --- | --- |
| Alcance | Consulta el [catálogo](../feature_list.json), la nota y los fallos previos. Elige la [ruta](agentic-engineering-loop.md#selección-de-ruta). | Define el resultado, los límites y los permisos. |
| Especificación | Si la tarea exige [SDD](specs.md), prepara propuesta, diseño y tareas. | Aprueba esa versión o pide ajustes. Un cambio de alcance requiere otra decisión. |
| Implementación | Reproduce el problema, lo corrige y enlaza cada requisito con su prueba. | Puede comprobar el resultado y consultar el avance. |
| Revisión | Un revisor independiente contrasta la versión con los criterios y registra [su decisión](revision-agentes.md). | Recibe hallazgos y riesgos. Puede hacer la revisión si falta otro agente. |
| Cierre | Aplica la [verificación](verification.md) y registra evidencia o bloqueo. | Ve qué se entregó o qué decisión falta. |

**Ejemplo de aceptación.** Si el umbral de una alerta es una pérdida de al menos el 10 %, una compra de 100 debe generar una alerta al bajar a 90 y ninguna a 91.

**Para retomar**, lee la entrada asignada y la sección «Para retomar» de `progress/impl_<name>.md`. Confirma la última prueba válida, el bloqueo y la siguiente acción autorizada. Las [reglas de ejecución](../README.md#trabajo-con-agentes) se mantienen al cambiar de asistente.
