# Contrato de pantallas: preguntas con código de caso

Rutas de la PWA. Todos los textos salen del catálogo es/en (FR-016). `?lang=es|en` y el selector
valen en todas. Los códigos de error de [casos.openapi.yaml](./casos.openapi.yaml) se traducen
con `errores.casos.<codigo>`. Las pantallas no tocan el backlog diferido de UI/UX ni sus pruebas
E2E.

## Vecinos

| Ruta | Qué garantiza |
|---|---|
| `/obras/:cui/preguntar` (paso 1) | Tres botones: "Emergencia", "Denuncia" y "Consulta" (FR-008). No hay campo de texto antes de elegir. |
| (Emergencia) | Muestra **de inmediato**, sin esperar a la red, los teléfonos del perfil de país empaquetados en la app, más los de la municipalidad si están en caché (D-81). Cada uno lleva un botón `tel:`. No guarda nada. Debajo: "¿Quieres dejar una pregunta?". Solo si el vecino sigue, pasa al formulario con `via = emergencia` (FR-009). |
| (Denuncia) | Muestra el canal oficial de denuncias de la municipalidad. "Seguir" lleva al formulario con `via = denuncia`, y aviso: "Una persona leerá tu caso" (FR-019). |
| (paso 2) Formulario | Contador hasta `caso.pregunta_max_caracteres`. Aviso: "No escribas nombres, DNI ni teléfonos; se ocultan". Explica que el caso se sigue con el código y **no pide ningún contacto** (FR-011). Vacía o solo un enlace: no se envía y dice por qué. Con "Consulta", si la detección local encuentra un peligro, muestra los teléfonos de emergencia antes de enviar; decide el servidor. |
| (paso 3) Enviado | Código en grupos de cuatro, con "Copiar". Se guarda solo en "Mis casos" (IndexedDB). La ficha oficial está en la misma pantalla, con su fecha de datos (FR-004), o "La ficha oficial no está disponible ahora". Si `mostrarEmergencia`, los teléfonos van arriba. Estado: "Tu pregunta está siendo revisada" o "Una persona revisará tu caso". |
| `/casos` | "Mis casos": lista local, que consulta todos los códigos en un solo `POST` (D-73). Los `no_encontrado` ofrecen "Quitar de la lista". Campo "Tengo un código" para ver un caso desde otro teléfono. |
| (detalle de un caso) | Pregunta, estado y, si hay, la respuesta aprobada en su idioma. Con `puedeReaccionar`: botones "Me sirvió" y "No me sirvió". Vencido: "Tu caso sigue en revisión" y la fecha de la última actualización (FR-029). Archivado: "No podemos responder esta pregunta" y el canal general (FR-027). Cerrado: solo lectura y "Hacer una pregunta nueva", que lleva el código como pregunta anterior (FR-012). Código desconocido: "No encontramos ese caso". |
| `/obras/:cui/preguntas-frecuentes` | Preguntas frecuentes publicadas. En inglés: traducción aprobada con "Machine translation approved by the municipality", o el texto en español con "Published in Spanish" (FR-025). Enlace provisional hasta que la 007 lo ponga en la página de la obra. |

## Panel (004, sesión con segundo factor)

| Ruta | Qué garantiza |
|---|---|
| `/panel/obras/:obraId/preguntas` | Reemplaza el contador provisional de `Preguntas.tsx` (004 D-57). Cola por prioridad, con insignias "Emergencia", "Denuncia", "Sensible", "Peligro", "Atención personal", "Vencido" e "Idioma no soportado". El rol de lectura no ve casos sensibles: solo una franja de totales (FR-028). Encima de la cola: "Derivados a una persona: N por botón, M por lista" (FR-022). |
| (detalle del caso) | Ficha, pregunta e historial de respuestas. Si se permite borrador (consulta sin marca ni atención personal): lo prepara al abrir y muestra "Borrador de la IA: revisa antes de aprobar"; si falla, "Sin borrador: escribe la respuesta". Si requiere persona, no hay ningún borrador ni botón de IA. Acciones: "Aprobar y enviar", "Archivar" (motivo obligatorio) y "Publicar como pregunta frecuente" (solo si se permite). |
| (publicar pregunta frecuente) | Campos para reescribir la pregunta y la respuesta, con aviso: "No incluyas nada que identifique a quien preguntó". Si la municipalidad publica en inglés: "Proponer traducción" y "Aprobar inglés", como en 004. |
| `/panel/configuracion/preguntas` | Solo administración. Canales oficiales (emergencia, denuncia, temas sensibles y general) y palabras clave: la lista por defecto en solo lectura y las agregadas con "Agregar" y "Retirar". Cada cambio queda en la auditoría. |
