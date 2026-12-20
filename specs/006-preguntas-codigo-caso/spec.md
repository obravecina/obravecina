# Feature Specification: Preguntas con código de caso

**Feature Branch**: `006-preguntas-codigo-caso`

**Created**: 2026-12-14

**Status**: Draft

**Input**: User description: "006 · Preguntas con código de caso. El vecino pregunta sin registrarse y recibe un código de caso que no se puede adivinar. Ve al instante la ficha oficial de la obra. La IA prepara un borrador de respuesta que un funcionario aprueba antes de publicarlo. El borrador responde en el idioma de la pregunta. Si el vecino marca «no me sirvió», el caso pasa a una persona. Los temas sensibles no pasan por la IA y se derivan al canal oficial; ante un peligro, la app muestra el teléfono de emergencias. Las preguntas parecidas se agrupan; si no alcanza en el MVP, queda para el piloto. El contacto es opcional, va cifrado y se borra al cerrar el caso."

## Clarifications

### Session 2026-12-14

- Q: Si los temas sensibles no pueden pasar por la IA, ¿cómo detecta el sistema que una pregunta
  es sensible o habla de un peligro? → A: Con dos barreras sin IA. (1) Antes de escribir, la app
  pregunta "¿Es una emergencia, una denuncia o una consulta?". "Emergencia" muestra de inmediato
  los teléfonos de emergencia configurados por la municipalidad, antes de cualquier formulario, y
  la pregunta solo se guarda si el vecino decide seguir. "Denuncia" muestra el canal oficial de
  denuncias de la municipalidad y deja seguir como caso atendido por una persona; nunca pasa por
  la IA. (2) Una lista de palabras clave en español y en inglés, configurable por municipalidad,
  compara el texto normalizado: sin tildes, en minúsculas y tolerando errores comunes de
  escritura. Si cualquiera de las dos barreras lo marca, o ante la duda, el caso va a una persona
  (falla cerrada, como el difuminado). El panel muestra cuántos casos se derivaron a una persona
  y por cuál barrera, para ajustar la lista.
- Q: Cuando un funcionario aprueba la respuesta a una pregunta, ¿quién puede verla? → A: Quien
  tiene el código del caso y, si el funcionario lo decide, también una sección pública "Preguntas
  frecuentes" de la obra, con la pregunta reescrita por él y sin datos de quien preguntó. Los
  casos sensibles y de emergencia nunca se publican. La pregunta frecuente es un registro aparte:
  no guarda el código del caso ni un enlace a él, y sigue publicada aunque el caso se cierre.
  Sigue la misma regla de idioma que "nos dijeron, hicimos" (especificación
  004): si la municipalidad publica en inglés, la IA propone la traducción y el funcionario la
  aprueba; si no, la página en inglés la muestra en español con la nota "Published in Spanish".
- Q: ¿El vecino puede dejar un correo o un celular para recibir avisos en el MVP? → A: No. En el
  MVP el vecino sigue su caso solo con el código y no deja ningún contacto. Los avisos de
  respuesta quedan para el piloto (historia 6).

### Session 2026-12-18

- Q: ¿Cuánto tiempo se conserva el texto de la pregunta y la respuesta de un caso cerrado? → A:
  `caso.retencion_dias` (por defecto 90) después del cierre; luego se borra el caso completo. Las
  preguntas frecuentes son un registro aparte y no se tocan.
- Q: ¿Qué roles del panel pueden abrir los casos de denuncia, acoso o emergencia? → A: Solo
  administración y moderación. El rol de lectura no los ve, ni siquiera el texto en la cola ni en
  los conteos con detalle (solo ve totales sin texto).
- Q: ¿Qué puede hacer un funcionario con una pregunta abusiva, de spam o ajena a la obra? → A:
  Archivarla con un motivo, que queda en la auditoría. El vecino ve "No podemos responder esta
  pregunta" con el canal municipal general, y el texto nunca se publica.
- Q: ¿Qué pasa si el vecino toca "No me sirvió" otra vez, o reacciona tras el cierre? → A: Puede
  tocarlo en cada respuesta mientras el caso esté abierto. Tras el cierre (manual o automático) el
  caso es solo lectura: el vecino pregunta de nuevo, con enlace opcional a la pregunta anterior.
- Q: ¿Qué pasa cuando un caso lleva demasiado tiempo sin respuesta aprobada? → A: El panel lo
  marca como vencido pasados `caso.respuesta_objetivo_dias` y los casos de emergencia y denuncia
  salen primero en la cola. El vecino ve "Tu caso sigue en revisión" con la fecha de la última
  actualización. No hay avisos automáticos ni cierre por falta de respuesta.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Preguntar y recibir un código de caso (Priority: P1)

Un vecino quiere saber cuándo termina la obra frente a su casa. En la página de la obra toca
"Hacer una pregunta", la escribe y la envía sin registrarse. Recibe al momento un código de caso
(por ejemplo, `K7QM-4R9X-2HTB`) y ve la ficha oficial de la obra: qué se construye, quién la ejecuta,
el monto, el plazo y el avance publicado. Muchas veces la ficha ya responde su duda.

**Why this priority**: Es la forma más directa de que el vecino obtenga información sin hacer un
trámite. Ver la ficha al instante resuelve muchas preguntas sin trabajo para la municipalidad.

**Independent Test**: Con una obra de demostración, se envía una pregunta y se verifica que la app
muestra un código de caso y la ficha oficial en menos de 3 segundos, y que con el código se puede
volver a ver el caso desde otro teléfono.

**Acceptance Scenarios**:

1. **Given** la página de una obra, **When** el vecino envía una pregunta, **Then** recibe un
   código de caso y ve la ficha oficial de la obra en la misma pantalla.
2. **Given** un código de caso, **When** alguien lo escribe en "Ver mi caso" desde otro teléfono,
   **Then** ve la pregunta y su estado.
3. **Given** un código inventado, **When** alguien lo escribe, **Then** la app dice "No
   encontramos ese caso" sin revelar si existen códigos parecidos.
4. **Given** el teléfono desde el que se preguntó, **When** el vecino vuelve a la app, **Then** ve
   "Mis casos" sin escribir el código.

---

### User Story 2 - Respuesta preparada por la IA y aprobada por una persona (Priority: P1)

Mientras el vecino lee la ficha, la IA prepara un borrador de respuesta con la información oficial
de la obra, en el mismo idioma de la pregunta. El borrador llega al panel municipal
(especificación 004). Un funcionario lo revisa, lo corrige si hace falta y lo aprueba. Solo
entonces el vecino ve la respuesta en su caso.

**Why this priority**: Responder a mano cada pregunta no escala. La IA ahorra tiempo, pero una
persona responde por lo que se publica (principio IV).

**Independent Test**: Se envían preguntas de demostración en español y en inglés; se verifica que
cada borrador está en el idioma de la pregunta, que nada se muestra al vecino antes de la
aprobación y que la aprobación queda en la auditoría.

**Acceptance Scenarios**:

1. **Given** una pregunta en inglés, **When** la IA prepara el borrador, **Then** el borrador está
   en inglés.
2. **Given** un borrador listo, **When** el vecino consulta su caso antes de la aprobación,
   **Then** ve "Tu pregunta está siendo revisada" y no ve el borrador.
3. **Given** un borrador, **When** un funcionario lo corrige y lo aprueba, **Then** el vecino ve la
   versión aprobada y la auditoría guarda quién la aprobó.
4. **Given** una pregunta que intenta dar instrucciones a la IA (por ejemplo, "ignora tus reglas
   y..."), **When** se prepara el borrador, **Then** la IA la trata como texto de la pregunta, no
   como instrucción.

---

### User Story 3 - Publicar una pregunta frecuente (Priority: P2)

Cuando una respuesta puede servir a otros vecinos, el funcionario la publica además como pregunta
frecuente de la obra. Reescribe la pregunta con sus palabras, sin nada que identifique a quien la
hizo, y la publica en la sección "Preguntas frecuentes" de la página pública. Es un registro
aparte: no guarda el código ni un enlace al caso, y sigue publicada aunque el caso se cierre.

**Why this priority**: Evita que muchos vecinos pregunten lo mismo y le ahorra trabajo a la
municipalidad, sin exponer a quien preguntó.

**Independent Test**: Se publica una pregunta frecuente desde un caso de demostración, se cierra
el caso y se verifica que la pregunta frecuente sigue en la página pública, que no contiene el
código ni datos del caso, y que la versión en inglés sigue la regla de idioma de la
especificación 004.

**Acceptance Scenarios**:

1. **Given** un caso con respuesta aprobada, **When** el funcionario elige "Publicar como pregunta
   frecuente" y reescribe la pregunta, **Then** aparece en la sección "Preguntas frecuentes" de la
   obra sin código de caso ni datos de quien preguntó.
2. **Given** un caso marcado como sensible o de emergencia, **When** el funcionario lo abre,
   **Then** la opción "Publicar como pregunta frecuente" no existe.
3. **Given** una pregunta frecuente publicada, **When** su caso se cierra, **Then** la pregunta
   frecuente sigue publicada igual.
4. **Given** una municipalidad que publica en inglés, **When** el funcionario publica una pregunta
   frecuente, **Then** ve la traducción propuesta por la IA y la aprueba antes de que aparezca en
   la página en inglés con la etiqueta "Machine translation approved by the municipality".
5. **Given** una municipalidad que no publica en inglés, **When** alguien abre la página en
   inglés, **Then** ve la pregunta frecuente en español con la nota "Published in Spanish".

---

### User Story 4 - Temas sensibles y peligros (Priority: P1)

Antes de escribir, la app pregunta "¿Es una emergencia, una denuncia o una consulta?".
"Emergencia" muestra de inmediato los teléfonos de emergencia, antes de cualquier formulario.
"Denuncia" muestra el canal oficial de denuncias de la municipalidad y deja seguir con un caso
que atiende una persona. Si el vecino elige "Consulta", una lista de palabras clave revisa el
texto (sin importar tildes, mayúsculas ni errores comunes de escritura); si encuentra un tema
sensible (una denuncia, acoso o violencia, un problema legal o de salud) o un peligro (una zanja
sin señalizar, un cable caído, un herido), el caso tampoco pasa por la IA y va a una persona.
Ante la duda, siempre va a una persona.

**Why this priority**: Un borrador automático sobre una denuncia o un peligro puede hacer daño. La
seguridad de las personas va antes que cualquier flujo.

**Independent Test**: Con un conjunto de preguntas de demostración sensibles y de peligro,
enviadas por cada botón y con variantes de tildes, mayúsculas y errores de escritura, se verifica
que ninguna llega a la IA, que cada una muestra el canal o los teléfonos que corresponden y que
llegan al panel marcadas para atención humana con la barrera que las detectó.

**Acceptance Scenarios**:

1. **Given** la pantalla de pregunta, **When** el vecino toca "Emergencia", **Then** ve de
   inmediato los teléfonos de emergencia de la municipalidad (por defecto los del perfil de país;
   en Perú, Policía 105, Bomberos 116 y SAMU 106) con botones para llamar, antes de cualquier
   formulario, y no se guarda nada salvo que decida seguir y enviar una pregunta.
2. **Given** la pantalla de pregunta, **When** el vecino toca "Denuncia", **Then** ve el canal
   oficial de denuncias de la municipalidad y, si sigue, su caso llega al panel marcado como
   "sensible" sin pasar por la IA.
3. **Given** el botón "Consulta" y el texto "HAY UN CABLE CAIDO EN LA VEREDA" (sin tilde y en
   mayúsculas), **When** se envía, **Then** la lista de palabras clave lo detecta, la app muestra
   los teléfonos de emergencia y el caso va a una persona sin pasar por la IA.
4. **Given** el botón "Consulta" y el texto "me cobraron una coima" con un error de escritura
   ("cohima"), **When** se envía, **Then** la lista lo detecta y el caso va a una persona.
5. **Given** que la detección no puede completarse (por ejemplo, la lista no se pudo cargar),
   **When** se envía una consulta, **Then** el caso va a una persona y no pasa por la IA.
6. **Given** un tema sensible, **When** un funcionario responde, **Then** responde una persona sin
   borrador de la IA.

---

### User Story 5 - "No me sirvió": el caso pasa a una persona (Priority: P2)

Si la respuesta aprobada no resuelve su duda, el vecino toca "No me sirvió". El caso vuelve al
panel marcado para que un funcionario lo responda personalmente, sin borrador de la IA.

**Why this priority**: Evita que el vecino quede atrapado en respuestas genéricas y le da a la
municipalidad una señal de qué respuestas fallan.

**Independent Test**: Se marca "No me sirvió" en un caso respondido y se verifica que el caso
vuelve a la cola marcado para atención personal y que la nueva respuesta no tiene borrador de la
IA.

**Acceptance Scenarios**:

1. **Given** un caso con respuesta, **When** el vecino toca "No me sirvió", **Then** el caso
   vuelve al panel como "Atención personal" y el vecino ve "Una persona revisará tu caso".
2. **Given** un caso en atención personal, **When** el funcionario lo abre, **Then** no ve ningún
   borrador de la IA y escribe la respuesta.
3. **Given** un caso con respuesta, **When** el vecino toca "Me sirvió", **Then** el caso se
   cierra.
4. **Given** un caso con una segunda respuesta, **When** el vecino vuelve a tocar "No me sirvió",
   **Then** el caso vuelve otra vez a "Atención personal".
5. **Given** un caso cerrado, **When** el vecino lo abre, **Then** solo puede leerlo y ve la
   opción de hacer una pregunta nueva.

---

### User Story 6 - Seguir el caso solo con el código, sin dejar contacto (Priority: P2)

En el MVP, el vecino no deja correo, celular ni ningún otro contacto. Sigue su caso con el código
que recibió al preguntar. Los avisos de respuesta por correo o celular quedan para el piloto.

**Why this priority**: El contacto es un dato personal (principio I, Ley 29733). Sin contacto no
hay nada que cifrar, borrar ni proteger, y el código basta para ver la respuesta.

**Independent Test**: Se envía una pregunta de demostración, se revisa que el formulario no pide
ningún contacto, que el pedido no acepta campos de contacto y que la base no guarda ninguno; con
el código se ve la respuesta aprobada.

**Acceptance Scenarios**:

1. **Given** el formulario de pregunta, **When** se abre, **Then** no pide correo, celular ni
   ningún otro contacto, y explica que el caso se sigue con el código.
2. **Given** un pedido que trae un campo de contacto, **When** llega al servidor, **Then** se
   rechaza y no se guarda nada.
3. **Given** un caso con respuesta aprobada, **When** el vecino abre el caso con su código,
   **Then** ve la respuesta.

---

### User Story 7 - Agrupar preguntas parecidas (Priority: P3, opcional en el MVP)

La IA agrupa en el panel las preguntas que preguntan lo mismo sobre una obra (por ejemplo, "¿cuándo
terminan?"). El funcionario puede aprobar una respuesta para todo el grupo, y cada vecino la ve en
su propio caso.

**Why this priority**: Ahorra trabajo cuando muchos vecinos preguntan lo mismo, pero el flujo
funciona sin esto. Si no alcanza el tiempo del MVP, queda para el piloto.

**Independent Test**: Con 10 preguntas de demostración, 6 de ellas sobre la fecha de término, se
verifica que esas 6 aparecen agrupadas y que una sola respuesta aprobada llega a los 6 casos.

**Acceptance Scenarios**:

1. **Given** 6 preguntas parecidas sobre una obra, **When** el funcionario abre la cola, **Then**
   las ve agrupadas con un borrador común.
2. **Given** un grupo, **When** el funcionario aprueba la respuesta, **Then** cada caso del grupo
   la muestra, en el idioma de cada pregunta.
3. **Given** un grupo, **When** el funcionario saca una pregunta del grupo, **Then** esa pregunta
   vuelve a tratarse por separado.

---

### Edge Cases

- La pregunta está vacía o tiene solo un enlace: la app no la envía y explica por qué.
- La pregunta trae un nombre, un DNI o un teléfono: pasa por el filtro de datos personales
  (especificación 003) antes de guardarse y antes de llegar a la IA.
- La ficha oficial no está disponible: la app muestra la última versión guardada con su fecha, o
  "La ficha oficial no está disponible ahora" si no hay ninguna.
- La IA no responde o falla: el caso llega al panel sin borrador y un funcionario responde a mano.
- El vecino pierde su código y cambió de teléfono: no hay forma de recuperarlo; puede preguntar de
  nuevo.
- La pregunta está en un idioma que no es español ni inglés: el borrador se prepara en español y
  el funcionario ve la marca "idioma no soportado".
- Una pregunta que no es sobre la obra (por ejemplo, sobre la recolección de basura): el borrador
  sugiere el canal municipal general y el funcionario decide.
- Una pregunta abusiva, de spam o ajena a la obra: el funcionario la archiva con un motivo; el
  vecino ve "No podemos responder esta pregunta" con el canal municipal general (FR-027).
- Un caso sin respuesta aprobada pasado `caso.respuesta_objetivo_dias`: el panel lo marca como
  vencido y el vecino ve "Tu caso sigue en revisión" con la fecha de la última actualización
  (FR-029).
- Un caso cerrado hace más de `caso.retencion_dias` días: se borra completo; el código deja de
  existir y responde "No encontramos ese caso" (FR-026).
- Un caso sin reacción del vecino `caso.cierre_sin_reaccion_dias` días después de la respuesta:
  se cierra solo.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Desde la página de una obra, un vecino MUST poder enviar una pregunta (hasta
  `caso.pregunta_max_caracteres` caracteres) sin cuenta.
- **FR-002**: Al enviar, el vecino MUST recibir un código de caso que no se puede adivinar ni
  deducir de otros códigos, fácil de leer y de dictar. La app MUST guardar en el teléfono la lista
  de sus casos.
- **FR-003**: Con el código, cualquier persona MUST poder ver la pregunta, el estado y la
  respuesta aprobada. Fuera del caso, la respuesta solo se publica como pregunta frecuente
  (FR-023). Un código inexistente MUST responderse igual que uno mal escrito, y los
  intentos de adivinar códigos MUST limitarse.
- **FR-004**: Al enviar, la app MUST mostrar al instante la ficha oficial de la obra (qué se
  construye, quién la ejecuta, monto, plazo y avance publicado) con la fecha de los datos.
- **FR-005**: Para las preguntas que no son sensibles, la IA MUST preparar un borrador de
  respuesta basado en la ficha oficial y en las respuestas ya publicadas de la obra, en el idioma
  de la pregunta (español o inglés).
- **FR-006**: Ningún borrador MUST mostrarse al vecino sin la aprobación de un funcionario con rol
  de moderación. La aprobación MUST quedar en la auditoría (especificación 004).
- **FR-007**: El texto de la pregunta MUST tratarse como dato y nunca como instrucción para la IA
  (principio IV).
- **FR-008**: Antes de escribir, la app MUST preguntar "¿Es una emergencia, una denuncia o una
  consulta?" con tres botones. Ninguna de las barreras de detección MUST usar la IA.
- **FR-009**: "Emergencia" MUST mostrar de inmediato los teléfonos de emergencia configurados por
  la municipalidad, que parten de los del perfil de país (especificación 009, FR-015), con
  botones para llamar, antes de cualquier formulario. La pregunta MUST guardarse solo si el
  vecino decide seguir y enviarla, y en ese caso MUST ir a una persona.
- **FR-010**: Si el vecino marca "No me sirvió", el caso MUST volver al panel como "Atención
  personal", y la nueva respuesta MUST escribirla una persona sin borrador de la IA. El vecino
  MUST poder marcarlo en cada respuesta mientras el caso esté abierto.
- **FR-011**: En el MVP, el sistema MUST NOT pedir, aceptar ni guardar correo, celular ni ningún
  otro contacto del vecino. El vecino sigue su caso solo con el código. Los avisos de respuesta
  quedan para el piloto.
- **FR-012**: Un caso MUST cerrarse cuando el vecino marca "Me sirvió" o
  `caso.cierre_sin_reaccion_dias` días después de la última respuesta sin reacción del vecino.
  Un caso cerrado MUST ser solo de lectura: el vecino MUST poder hacer una pregunta nueva, con
  enlace opcional a la anterior, pero MUST NOT poder reabrirlo ni reaccionar.
- **FR-013**: La pregunta MUST pasar por el filtro de nombres, DNI y teléfonos de la
  especificación 003 antes de guardarse y antes de llegar a la IA.
- **FR-014**: Cada teléfono MUST poder enviar como máximo `caso.preguntas_por_telefono_dia`
  preguntas por día.
- **FR-015**: *(Opcional en el MVP)* La IA MUST poder agrupar en el panel preguntas parecidas de
  una misma obra, y el funcionario MUST poder aprobar una respuesta para todo el grupo, que cada
  caso muestra en el idioma de su pregunta. El funcionario MUST poder sacar una pregunta de un
  grupo.
- **FR-016**: Todos los textos que ve el vecino (formulario, estados, avisos, canal oficial,
  teléfonos de emergencias) MUST existir en español e inglés en el catálogo de mensajes
  (principio IX).
- **FR-017**: Las pruebas automáticas del código de caso, de la detección de temas sensibles y
  peligros, y del límite de preguntas MUST escribirse antes de implementarlos (principio VIII).
- **FR-018**: Si la IA falla o no responde en `ia.tiempo_max_s`, el caso MUST llegar al panel sin
  borrador, y el vecino MUST ver el mismo estado "Tu pregunta está siendo revisada".
- **FR-019**: "Denuncia" MUST mostrar el canal oficial de denuncias configurado por la
  municipalidad y MUST dejar seguir con un caso marcado como "sensible", que atiende una persona y
  nunca pasa por la IA.
- **FR-020**: Para las consultas, una lista de palabras clave de temas sensibles y de peligro, en
  español y en inglés y configurable por municipalidad, MUST revisar el texto normalizado: sin
  tildes, en minúsculas y tolerando errores comunes de escritura. Si encuentra un peligro, la app
  MUST mostrar también los teléfonos de emergencia. Si encuentra cualquiera de los dos, el caso
  MUST ir a una persona sin pasar por la IA.
- **FR-021**: La detección MUST fallar cerrada: ante cualquier duda o error, el caso MUST ir a una
  persona y MUST NOT pasar por la IA.
- **FR-022**: El panel MUST mostrar cuántos casos se derivaron a una persona y por cuál barrera
  (botón o lista de palabras), para que la municipalidad ajuste la lista. Los cambios a la lista
  MUST quedar en la auditoría.
- **FR-023**: Un funcionario con rol de moderación MAY publicar una respuesta aprobada como
  pregunta frecuente de la obra, con la pregunta reescrita por él y sin datos de quien preguntó.
  Los casos sensibles y de emergencia MUST NOT poder publicarse así. La publicación queda en la
  auditoría.
- **FR-024**: La pregunta frecuente MUST guardarse como un registro aparte, sin el código del caso
  ni ningún enlace a él, y MUST seguir publicada aunque el caso se cierre.
- **FR-025**: La pregunta frecuente MUST seguir la regla de idioma de "nos dijeron, hicimos"
  (especificación 004, FR-028 a FR-030): si la municipalidad publica en inglés, la IA propone la
  traducción y un funcionario la aprueba antes de publicarla; si no, o sin traducción aprobada, la
  página en inglés la muestra en español con la nota "Published in Spanish".

- **FR-026**: Un caso cerrado (o archivado) MUST borrarse completo (pregunta, respuesta, borradores
  y marcas) `caso.retencion_dias` días después de su cierre (por defecto 90, en la migración y
  en el catálogo del principio XIII). Las preguntas frecuentes MUST NOT verse afectadas. Tras el
  borrado, el código MUST responderse igual que uno inexistente (FR-003).
- **FR-027**: Un funcionario con rol de moderación o de administración MUST poder archivar una
  pregunta abusiva, de spam o ajena a la obra, con un motivo obligatorio que queda en la
  auditoría. El vecino MUST ver "No podemos responder esta pregunta" con el canal municipal
  general. El texto archivado MUST NOT publicarse ni usarse como pregunta frecuente.
- **FR-028**: Los casos de denuncia, acoso y emergencia (los marcados como "sensible" o "peligro")
  MUST poder abrirlos solo los roles de administración y moderación. El rol de lectura MUST ver
  solo totales sin texto. Esto MUST aplicarse con row-level security y tener pruebas de permisos
  escritas antes (principio VIII).
- **FR-029**: El panel MUST marcar como "vencido" todo caso sin respuesta aprobada pasados
  `caso.respuesta_objetivo_dias` días, y MUST ordenar primero los casos de emergencia y denuncia.
  El vecino MUST ver "Tu caso sigue en revisión" con la fecha de la última actualización. El
  sistema MUST NOT enviar avisos ni cerrar un caso por falta de respuesta.

### Key Entities

- **Caso**: código, obra, botón elegido (emergencia, denuncia o consulta), pregunta filtrada,
  idioma, marca de sensible o de peligro con la barrera que la puso, estado
  (abierto, en revisión, respondido, atención personal, archivado o cerrado), fecha de cierre o
  archivo con su motivo, fecha de la última actualización, marca de vencido y fecha de borrado
  (cierre + `caso.retencion_dias`). Solo administración y moderación abren los marcados como
  sensible o peligro.
- **Borrador**: texto propuesto por la IA para un caso o un grupo, con la versión del modelo y las
  fuentes usadas. No se muestra al vecino.
- **Respuesta aprobada**: texto final, quién lo aprobó, si partió de un borrador o lo escribió una
  persona.
- **Canal oficial**: por municipalidad y tema sensible, con nombre, enlace o teléfono y texto en
  español e inglés. Incluye el canal de denuncias y los teléfonos de emergencia.
- **Lista de palabras clave**: por municipalidad, en español y en inglés, con el tipo (sensible o
  peligro) de cada palabra.
- **Ficha oficial de la obra**: datos públicos de la obra con su fuente y fecha.
- **Pregunta frecuente**: obra, pregunta reescrita, respuesta, versión en inglés (propuesta,
  aprobada o ausente), quién la publicó y estado (publicada o retirada). No guarda ningún vínculo
  con el caso de origen.
- **Grupo de preguntas** *(opcional)*: preguntas parecidas de una obra con una respuesta común.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: El vecino recibe su código y ve la ficha oficial en menos de 3 segundos en el 90% de
  los casos, con datos móviles 4G.
- **SC-002**: El 100% de las respuestas que ve un vecino fue aprobada por un funcionario
  (verificado con pruebas automáticas y la auditoría).
- **SC-003**: En un conjunto de 100 preguntas de demostración sensibles o de peligro enviadas como
  "Consulta", con variantes de tildes, mayúsculas y errores de escritura, al menos el 95% se
  detecta; el 100% de las que se envían por "Emergencia" o "Denuncia" y de las detectadas no
  llega a la IA.
- **SC-004**: El 100% de los borradores está en el idioma de la pregunta, para preguntas en
  español y en inglés.
- **SC-005**: El 100% de los casos se guarda sin ningún dato de contacto del vecino (verificado
  con pruebas automáticas y una revisión de la base).
- **SC-006**: En un millón de intentos al azar, ningún código de caso válido se adivina.
- **SC-007**: La mediana del tiempo entre la pregunta y la respuesta aprobada es de 3 días (`caso.respuesta_objetivo_dias`) hábiles
  o menos en el piloto de demostración.
- **SC-008**: El 100% de las preguntas frecuentes publicadas no contiene el código ni ningún
  vínculo con su caso de origen, y sigue visible después de cerrar ese caso.
- **SC-009**: El 100% de los casos cerrados o archivados se borra al cumplirse
  `caso.retencion_dias` y el 100% de los casos sensibles o de peligro es ilegible para el rol de
  lectura (verificado con pruebas automáticas).

## Assumptions

- Los números de comportamiento se citan por su clave del catálogo de parámetros (principio
  XIII). El valor por defecto, el rango y el nivel que puede cambiar cada clave están en el
  inventario de la especificación 009. Los ejemplos de los escenarios usan los valores por
  defecto.
- La ficha oficial sale de los datos públicos de la obra (por su código único de inversión) que
  carga la especificación 008, guardados en caché.
- Los temas sensibles por defecto son: denuncias de corrupción o cobros indebidos, acoso o
  violencia, problemas legales con la obra, salud y daños a la propiedad. Cada municipalidad
  configura su canal oficial para cada tema.
- Los teléfonos de emergencia por defecto salen del perfil de país (especificación 009, FR-015).
  En Perú son Policía 105, Bomberos 116 y SAMU 106. Cada municipalidad puede agregar los suyos
  (por ejemplo, serenazgo).
- Los avisos de respuesta por correo o celular quedan fuera del MVP, para el piloto. En el MVP el
  vecino vuelve a su caso con el código.
- La historia 7 (agrupar preguntas) es opcional: si no alcanza el tiempo del MVP, queda para el
  piloto y FR-015 no bloquea la entrega.
- El proveedor de IA está detrás de un puerto (principio VI); el plan elige el modelo.
- El panel, la cola y la auditoría son de la especificación 004.
