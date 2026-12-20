# Feature Specification: Contrato de API y webhooks

**Feature Branch**: `008-api-webhooks`

**Created**: 2026-12-14

**Status**: Draft

**Input**: User description: "008 · Contrato de API y webhooks. API REST /v1 descrita en OpenAPI 3.1. Entra PUT /v1/obras/{cui}; salen el resumen y el time-lapse por CUI. Webhooks firmados con HMAC-SHA256, marca de tiempo y clave de idempotencia: captura.aprobada, punto.actualizado, resumen.semanal, respuesta.publicada y punto.sin_fotos. ExpedienteCheck es un cliente más; las obras también se pueden cargar por CSV."

## Clarifications

### Session 2026-12-14

- Q: ¿Cómo se identifica un sistema externo ante la interfaz, y la lectura necesita credencial? →
  A: La escritura (`PUT` y suscripciones) usa una clave de cliente por municipalidad que crea una
  administradora en el panel; se muestra una sola vez y se guarda solo como hash. La clave viaja
  solo en el encabezado `Authorization: Bearer`, nunca en la URL. Tiene alcances (escritura de
  obras, suscripción a webhooks), se puede rotar y revocar desde el panel, y cada cambio queda en
  la auditoría. Una clave solo puede escribir obras de su propia municipalidad, con la separación
  garantizada por row-level security. La lectura es pública sin clave, con límites por origen (más
  altos con clave), y devuelve exactamente lo mismo que la página pública: resultados con 10 o más
  opiniones, fotos aprobadas y respuestas publicadas; nunca comentarios ni datos de casos.
- Q: ¿Qué lleva el cuerpo de cada evento? → A: Datos públicos mínimos: tipo, CUI, punto, fecha y
  lo esencial del evento (por ejemplo, el enlace a la versión reducida de la foto aprobada o el
  texto de la respuesta publicada), más un enlace a la lectura completa. Cada evento lleva además
  su identificador único y la versión del esquema (`"schema_version": 1`), para que los receptores
  toleren cambios futuros. El evento nunca lleva nada que no esté en la página pública.

### Session 2026-12-19

- Q: ¿Cómo se valida la dirección del receptor del webhook (riesgo de SSRF)? → A: Solo `https`.
  Se rechazan direcciones IP privadas, de bucle local y de enlace local (incluido el servicio de
  metadatos de la nube). El DNS se resuelve al suscribir y otra vez en cada envío. No se siguen
  redirecciones. Cada envío tiene un tiempo máximo de espera (parámetro nuevo, ver abajo).
- Q: ¿Quién ejecuta los envíos y los reintentos? → A: Una tabla de salida (outbox) en la base de
  datos, escrita en la misma transacción que el hecho que genera el evento. Un puerto
  `ColaDeEnvios` tiene un adaptador por nube (AWS, GCP y Docker), y su worker lee la tabla y
  reintenta con esperas crecientes. Los SDK de nube viven solo en `packages/adapters-*`
  (principio VI), y las pruebas de contrato cubren los tres adaptadores.
- Q: ¿Cómo se aplica RLS a claves de cliente que no son usuarias de Cognito, sin `SECURITY
  DEFINER`? → A: La capa de API verifica el hash de la clave y abre la transacción con un rol de
  base de datos limitado, con la municipalidad de la clave fijada como contexto de sesión
  (`SET LOCAL`). Las políticas RLS por operación (`INSERT`, `UPDATE`, `SELECT`) comparan contra
  ese valor. La lectura pública usa otro rol, que solo ve lo público (vista o políticas
  equivalentes).
- Q: ¿Qué pasa con la municipalidad de demostración y con un CUI de otra municipalidad? → A: La
  demo puede crear claves y suscripciones, pero esas claves solo valen para obras demo y el
  reinicio cada `demo.reinicio_horas` las borra. Cada obra pertenece a una municipalidad desde que
  se crea y un `PUT` nunca la cambia. Si el CUI ya existe en otra municipalidad, la respuesta es
  un `404` genérico, sin revelar que existe.
- Q: ¿Qué formato tienen el área de trabajo y los errores? → A: El área va como geometría GeoJSON
  `Polygon` en WGS84, con máximo de vértices y de superficie (parámetros nuevos). Los errores
  siguen RFC 9457 (`application/problem+json`) con un arreglo `errors[]` por campo; el informe del
  CSV usa el mismo formato por fila. Un `PUT` con `If-Match` (versión de la obra) evita pisar
  cambios concurrentes.

**Parámetros nuevos propuestos** (pendientes: se agregan al catálogo de `008` y al checklist de
`009` en la fase de plan y tareas; no se tocó `specs/009` en esta sesión):

- `webhook.timeout_envio_seg`: tiempo máximo de espera por envío a un receptor.
- `obra.area_max_vertices`: máximo de vértices del polígono del área de trabajo.
- `obra.area_max_km2`: superficie máxima del área de trabajo.

## User Scenarios & Testing *(mandatory)*

Los usuarios de esta especificación son los equipos técnicos que integran ObraVecina con otros
sistemas: el área de sistemas de una municipalidad, ExpedienteCheck o cualquier otra herramienta
cívica. Por eso la especificación nombra el contrato (rutas, eventos y firma), que es en sí mismo
el producto que reciben.

### User Story 1 - Cargar o actualizar una obra por su CUI (Priority: P1)

El sistema de una municipalidad envía los datos de una obra identificada por su código único de
inversión (CUI): nombre, descripción, ejecutor, monto, plazo, avance y área de trabajo. Si la obra
no existe, se crea; si existe, se actualiza. Enviar lo mismo dos veces deja la obra igual.

**Why this priority**: Sin obras cargadas no hay puntos, fotos ni página pública. Es la puerta de
entrada de todo lo demás.

**Independent Test**: Con un cliente de demostración se carga una obra nueva, se reenvía el mismo
contenido y luego un cambio de avance; se verifica que la obra existe una sola vez, con los datos
del último envío, y que la ficha oficial de la página pública los muestra.

**Acceptance Scenarios**:

1. **Given** un CUI que no existe, **When** el cliente envía `PUT /v1/obras/{cui}` con datos
   válidos, **Then** la obra se crea en la municipalidad del cliente y la respuesta lo indica.
2. **Given** una obra existente, **When** el cliente envía el mismo contenido otra vez, **Then**
   la obra no cambia y la respuesta indica que no hubo cambios.
3. **Given** datos inválidos (por ejemplo, un área que no forma un polígono), **When** se envían,
   **Then** la respuesta explica cada error por campo y nada se guarda.
4. **Given** un cliente de la municipalidad A, **When** envía un CUI que pertenece a la
   municipalidad B, **Then** se rechaza sin revelar datos de B.
5. **Given** un `PUT` sin clave, con una clave revocada, con la clave en la URL o con una clave
   sin el alcance de escritura de obras, **When** se envía, **Then** se rechaza y nada se guarda.
6. **Given** una administradora en el panel, **When** crea una clave, **Then** la ve una sola vez,
   elige sus alcances, y la creación queda en la auditoría; luego puede rotarla o revocarla, y
   cada cambio también queda en la auditoría.

---

### User Story 2 - Leer el resumen y el time-lapse por CUI (Priority: P1)

ExpedienteCheck, la web municipal o cualquier herramienta consulta el resumen de una obra
(ánimo, temas, metas, respuestas publicadas, puntos y última foto) y el time-lapse de cada punto,
con las mismas reglas de privacidad que la página pública.

**Why this priority**: Permite que otras herramientas muestren la voz del barrio sin copiar datos a
mano, y que ObraVecina sea un plug-in de verdad (principio VI).

**Independent Test**: Con una obra de demostración se consultan el resumen y el time-lapse y se
verifica que coinciden con la página pública, incluida la regla de 10 opiniones.

**Acceptance Scenarios**:

1. **Given** una obra con datos, **When** se consulta su resumen por CUI, **Then** la respuesta
   trae el ánimo con su base, los temas, las metas, las respuestas publicadas y los puntos.
2. **Given** una obra con menos de 10 opiniones, **When** se consulta su resumen, **Then** el ánimo
   viene marcado como "pocas opiniones" sin cifras.
3. **Given** un punto, **When** se consulta el time-lapse, **Then** trae solo las fotos aprobadas,
   en orden, con fecha y enlaces a sus versiones reducidas y completas.
4. **Given** cualquier respuesta, **When** se revisa, **Then** no trae comentarios, códigos de
   caso, contactos ni datos de funcionarios.
5. **Given** muchas consultas seguidas, **When** se superan los límites de uso, **Then** la
   respuesta lo indica y dice cuándo volver a intentar.
6. **Given** una consulta sin clave y otra con clave, **When** se comparan las respuestas,
   **Then** el contenido es idéntico y solo cambian los límites de uso.

---

### User Story 3 - Recibir eventos firmados (Priority: P1)

Un integrador registra una dirección para recibir eventos y elige cuáles le interesan:
`captura.aprobada`, `punto.actualizado`, `resumen.semanal`, `respuesta.publicada` y
`punto.sin_fotos`. Cada envío llega firmado con un secreto compartido, con marca de tiempo y con
una clave de idempotencia, para que el integrador sepa que viene de ObraVecina, que no es una
repetición vieja y que no lo procese dos veces.

**Why this priority**: Los eventos permiten que otros sistemas reaccionen al momento (por ejemplo,
avisar a un supervisor cuando un punto se queda sin fotos) sin consultar a cada rato.

**Independent Test**: Con un receptor de prueba se registran los cinco eventos, se provoca cada
uno con datos de demostración y se verifica la firma, la marca de tiempo, la clave de idempotencia
y los reintentos cuando el receptor falla.

**Acceptance Scenarios**:

1. **Given** un receptor suscrito a `captura.aprobada`, **When** un funcionario aprueba una foto,
   **Then** el receptor recibe el evento con firma, marca de tiempo y clave de idempotencia.
2. **Given** un evento recibido, **When** el receptor calcula la firma con su secreto sobre la
   marca de tiempo y el cuerpo, **Then** coincide con la firma enviada.
3. **Given** un receptor que responde con error, **When** se envía un evento, **Then** se reintenta
   con esperas cada vez más largas, siempre con la misma clave de idempotencia.
4. **Given** un punto que cumple 14 días (`panel.punto_sin_fotos_dias`) sin fotos aprobadas, **When** se detecta, **Then** se
   envía `punto.sin_fotos` una sola vez hasta que el punto vuelva a tener fotos.
5. **Given** el inicio de una semana, **When** se arma el resumen, **Then** se envía
   `resumen.semanal` con los datos agregados de la semana anterior.
6. **Given** cualquier evento, **When** el receptor lee el cuerpo, **Then** encuentra su
   identificador único, `"schema_version": 1`, el tipo, el CUI, la fecha, lo esencial del evento y
   un enlace a la lectura completa, y nada que no esté en la página pública.

---

### User Story 4 - Cargar obras por CSV (Priority: P2)

Una administradora de la municipalidad sube un archivo CSV con varias obras desde el panel. El
sistema valida cada fila con las mismas reglas que la carga por la interfaz, muestra un informe
con las filas aceptadas y las rechazadas (con el motivo) y aplica solo las válidas.

**Why this priority**: Muchas municipalidades no tienen un sistema que pueda llamar a una
interfaz, pero sí pueden exportar una hoja de cálculo.

**Independent Test**: Se sube un CSV de demostración con 20 filas, 2 de ellas con errores; se
verifica que se cargan 18, que el informe explica los 2 errores y que volver a subir el mismo
archivo no duplica nada.

**Acceptance Scenarios**:

1. **Given** un CSV válido, **When** se sube, **Then** cada fila crea o actualiza su obra igual que
   `PUT /v1/obras/{cui}`.
2. **Given** un CSV con filas inválidas, **When** se sube, **Then** el informe lista cada fila
   rechazada con su motivo y las válidas se aplican.
3. **Given** el mismo CSV subido dos veces, **When** termina la segunda carga, **Then** no hay
   obras duplicadas.
4. **Given** el panel, **When** la administradora pide la plantilla, **Then** descarga un CSV de
   ejemplo con las columnas y una fila de demostración.

---

### User Story 5 - Contrato publicado y estable (Priority: P2)

El contrato completo de la interfaz y de los eventos está publicado en un documento que se puede
leer y usar para generar clientes. Los cambios que rompen el contrato solo se hacen en una
versión nueva; `/v1` no cambia de forma incompatible.

**Why this priority**: Un integrador necesita saber exactamente qué enviar y qué recibir, y
confiar en que no se le romperá la integración sin aviso.

**Independent Test**: Se valida el documento del contrato con una herramienta estándar y se
corren pruebas de contrato contra cada adaptador de nube (AWS, GCP y Docker).

**Acceptance Scenarios**:

1. **Given** el documento del contrato, **When** se valida, **Then** cumple OpenAPI 3.1 sin
   errores.
2. **Given** cualquier adaptador, **When** se corren las pruebas de contrato, **Then** todas las
   respuestas y los eventos cumplen el documento.
3. **Given** un cambio propuesto que rompe `/v1`, **When** se revisa el pull request, **Then** las
   pruebas de contrato fallan.

---

### Edge Cases

- El receptor de eventos no responde durante horas: los reintentos se detienen después de
  `webhook.reintentos_max_horas` y el evento queda marcado como fallido, visible en el panel.
- El receptor recibe un evento con una marca de tiempo más vieja que
  `webhook.tolerancia_marca_tiempo_min`: debe
  descartarlo como posible repetición; la documentación lo indica.
- El integrador cambia su secreto: durante `webhook.rotacion_secreto_horas` los eventos se firman con el secreto viejo y
  el nuevo, para que pueda rotarlo sin cortes.
- Un CUI con formato inválido: se rechaza con un error claro.
- Un `PUT` cambia el área de una obra con propuestas pendientes: las propuestas se revisan otra
  vez contra la nueva área (especificación 005).
- Un `PUT` intenta borrar una obra: no existe borrado por la interfaz; la obra se marca como
  terminada o inactiva.
- Un CSV muy grande: se procesa en segundo plano y el panel avisa cuando el informe está listo.
- Una obra de la municipalidad de demostración: sus eventos solo van a receptores de esa
  municipalidad, y su reinicio cada `demo.reinicio_horas` no emite eventos.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: El sistema MUST ofrecer una interfaz REST versionada bajo `/v1`, descrita
  completamente en un documento OpenAPI 3.1 publicado.
- **FR-002**: `PUT /v1/obras/{cui}` MUST crear o actualizar una obra identificada por su CUI con
  nombre, descripción, ejecutor, monto, plazo, avance y área de trabajo. Repetir el mismo envío
  MUST dejar la obra igual.
- **FR-003**: Los datos inválidos MUST rechazarse con un error por campo, sin guardar nada.
- **FR-004**: El sistema MUST ofrecer la lectura del resumen de una obra por CUI (ánimo con su
  base, temas, metas, respuestas publicadas y puntos) y del time-lapse de cada punto (fotos
  aprobadas en orden, con fecha y enlaces a sus versiones).
- **FR-005**: Las respuestas de lectura MUST seguir las mismas reglas de privacidad que la página
  pública (especificación 007): regla de `opinion.minimo_publicar`, sin comentarios, códigos de caso,
  contactos ni datos de funcionarios.
- **FR-006**: Las lecturas MUST servirse desde datos guardados, sin consultar la fuente oficial de
  datos por cada pedido.
- **FR-007**: La lectura MUST ser pública sin clave, con límites de uso por origen
  (`api.limite_sin_clave_por_min`); con clave, los límites MUST ser más altos
  (`api.limite_con_clave_por_min`). Al superarlos, la respuesta MUST indicarlo y decir cuándo volver a
  intentar. La lectura con o sin clave MUST devolver el mismo contenido.
- **FR-008**: Una clave MUST poder escribir solo obras de su propia municipalidad, con la
  separación garantizada por row-level security.
- **FR-009**: El sistema MUST emitir los eventos `captura.aprobada`, `punto.actualizado`,
  `resumen.semanal`, `respuesta.publicada` y `punto.sin_fotos` a los receptores suscritos.
- **FR-010**: Cada envío de evento MUST llevar una firma HMAC-SHA256, calculada con el secreto del
  receptor sobre la marca de tiempo y el cuerpo, la marca de tiempo y una clave de idempotencia
  única por evento.
- **FR-011**: Si el receptor falla, el envío MUST reintentarse con esperas crecientes durante
  `webhook.reintentos_max_horas` como máximo, con la misma clave de idempotencia. Los envíos fallidos MUST verse en el
  panel.
- **FR-012**: `punto.sin_fotos` MUST enviarse una sola vez cuando un punto cumple
  `panel.punto_sin_fotos_dias` días sin fotos aprobadas, y no otra vez hasta que el punto vuelva a tener fotos.
- **FR-013**: `resumen.semanal` MUST enviarse al inicio de cada semana con los datos agregados de
  la semana anterior.
- **FR-014**: Ningún evento MUST llevar nada que no esté en la página pública: ni comentarios,
  ni códigos de caso, ni contactos, ni datos de funcionarios, ni fotos sin aprobar.
- **FR-015**: El receptor MUST poder rotar su secreto; durante `webhook.rotacion_secreto_horas` los eventos MUST firmarse
  con el secreto viejo y el nuevo.
- **FR-016**: Una administradora MUST poder cargar obras con un archivo CSV desde el panel. Cada
  fila MUST validarse y aplicarse con las mismas reglas que `PUT /v1/obras/{cui}`, y el panel
  MUST mostrar un informe con las filas aceptadas y las rechazadas con su motivo.
- **FR-017**: El panel MUST ofrecer una plantilla CSV con las columnas y una fila de
  demostración.
- **FR-018**: ExpedienteCheck MUST usar la misma interfaz, los mismos eventos y los mismos límites
  que cualquier otro cliente, sin rutas ni permisos especiales.
- **FR-019**: Cada adaptador de nube (AWS, GCP y Docker) MUST pasar las mismas pruebas de
  contrato. Un cambio incompatible en `/v1` MUST hacer fallar esas pruebas.
- **FR-020**: Las pruebas automáticas de la firma de eventos, de la idempotencia y de los permisos
  por municipalidad MUST escribirse antes de implementarlas (principio VIII).
- **FR-021**: Las cargas, las suscripciones, los cambios de secreto y los envíos fallidos MUST
  quedar en el registro de auditoría (especificación 004).
- **FR-022**: Los mensajes de error y los textos del panel de integración MUST existir en español
  e inglés (principio IX).
- **FR-023**: La escritura de obras y la suscripción a eventos MUST exigir una clave de cliente
  por municipalidad, creada por una administradora en el panel. La clave MUST mostrarse una sola
  vez y guardarse solo como hash.
- **FR-024**: La clave MUST viajar solo en el encabezado `Authorization: Bearer`. Un pedido con la
  clave en la URL MUST rechazarse.
- **FR-025**: Cada clave MUST tener alcances (escritura de obras, suscripción a eventos) y MUST
  poder rotarse y revocarse desde el panel. La creación, la rotación y la revocación MUST quedar
  en la auditoría. Una clave revocada MUST dejar de funcionar de inmediato.
- **FR-026**: El cuerpo de cada evento MUST llevar su identificador único, la versión del esquema
  (`"schema_version": 1`), el tipo, el CUI, el punto si corresponde, la fecha, lo esencial del
  evento (por ejemplo, el enlace a la versión reducida de la foto aprobada o el texto de la
  respuesta publicada) y un enlace a la lectura completa.
- **FR-027**: Un cambio en el cuerpo de un evento que no sea solo agregar campos MUST subir la
  versión del esquema, y el documento del contrato MUST describir cada versión vigente.

### Key Entities

- **Clave de cliente**: nombre, municipalidad, hash de la clave, alcances (escritura de obras,
  suscripción a eventos), estado (activa, rotada o revocada), quién la creó y límites de uso.
  Los lectores sin clave no se registran.
- **Obra**: CUI, municipalidad, nombre, descripción, ejecutor, monto, plazo, avance, área de
  trabajo, estado (activa, terminada o inactiva) y fecha de la última carga.
- **Suscripción a eventos**: dirección del receptor, eventos elegidos, secreto (y secreto anterior
  durante la rotación) y estado.
- **Envío de evento**: identificador único, tipo, versión del esquema, clave de idempotencia, marca de tiempo, intentos, resultado y
  próximo reintento.
- **Carga CSV**: archivo, quién la hizo, filas aceptadas, filas rechazadas con motivo y estado.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: El documento del contrato pasa la validación OpenAPI 3.1 sin errores.
- **SC-002**: Los tres adaptadores (AWS, GCP y Docker) pasan el 100% de las pruebas de contrato.
- **SC-003**: El 100% de los eventos enviados lleva una firma válida, marca de tiempo y clave de
  idempotencia (verificado con un receptor de prueba).
- **SC-004**: El 99% de los eventos llega al receptor en menos de 1 minuto cuando el receptor está
  disponible.
- **SC-005**: Un integrador nuevo carga una obra y recibe su primer evento en menos de 30 minutos
  usando solo la documentación.
- **SC-006**: Un CSV de 500 obras se procesa y muestra su informe en menos de 2 minutos.
- **SC-007**: Ninguna respuesta ni evento contiene datos excluidos por FR-005 o FR-014
  (verificado con pruebas automáticas).
- **SC-008**: El 100% de los intentos de escribir con una clave de otra municipalidad, revocada,
  sin el alcance necesario o enviada en la URL falla (verificado con pruebas automáticas).

## Assumptions

- Los números de comportamiento se citan por su clave del catálogo de parámetros (principio
  XIII). El valor por defecto, el rango y el nivel que puede cambiar cada clave están en el
  inventario de la especificación 009. Los ejemplos de los escenarios usan los valores por
  defecto.
- El CUI es el código único de inversión de cada obra pública en Perú y sirve como identificador
  estable.
- La ficha oficial de la página pública (especificaciones 006 y 007) sale de las cargas por esta
  interfaz o por CSV; si se agrega una consulta programada a una fuente oficial de datos, también
  pasa por esta misma validación.
- El área de trabajo se envía como un polígono en coordenadas geográficas estándar.
- La lectura del resumen y del time-lapse expone solo datos que ya son públicos en la página.
- La semana va de lunes a domingo en la zona horaria del perfil de país, como en la
  especificación 003. En Perú es America/Lima (UTC−5).
- Solo se usan obras, CUI y clientes de demostración (principio X).
