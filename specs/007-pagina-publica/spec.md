# Feature Specification: Página pública y time-lapse

**Feature Branch**: `007-pagina-publica`

**Created**: 2026-12-14

**Status**: Draft

**Input**: User description: "007 · Página pública y time-lapse. Cada obra tiene una página pública con el time-lapse de cada punto, el ánimo agregado, los temas, las respuestas «nos dijeron, hicimos» y metas del barrio como «la obra ya tiene 12 semanas seguidas de fotos». La página se sirve desde caché para no gastar el cupo de la API de datos. Hay una versión insertable para ExpedienteCheck o la web municipal."

## Clarifications

### Session 2026-12-14

- Q: ¿Cómo se inserta la versión compacta en la web municipal o en ExpedienteCheck? → A: Con un
  marco (iframe) que se pega con una línea, se adapta al ancho, se puede insertar desde cualquier
  web y queda aislado de la página que lo contiene. No usa cookies, no carga nada de terceros y
  acepta `?lang=es|en` para mostrarse en el idioma de la web que la recibe.
- Q: ¿Cómo se arma el time-lapse: como secuencia de fotos en el navegador o como video generado?
  → A: Como secuencia de fotos reducidas que la página pasa una tras otra, cargando primero las
  más recientes; no se genera ningún video. La secuencia no arranca sola si el sistema pide menos
  movimiento, y siempre tiene botones de reproducir y pausar y un control para ir cuadro por
  cuadro (WCAG 2.2.2). Las versiones reducidas se generan una sola vez, al aprobar la foto, en un
  formato liviano (WebP o AVIF).

### Session 2026-12-19

- Q: ¿Cómo llega a la página una foto o respuesta nueva en 5 minutos (`publica.actualizacion_max_min`) si el cron corre cada 6
  horas? → A: Al publicar o retirar algo se regeneran en el momento los datos guardados de esa
  obra; el cron de 6 horas (`cron.intervalo_horas`) queda como respaldo y la ficha oficial se consulta una vez al día.
- Q: ¿Cómo se sirven las fotos reducidas? → A: Con lectura pública y claves no adivinables; al
  retirar una foto se borran sus versiones reducidas y el caché de las imágenes no supera
  `publica.actualizacion_max_min`. (Precisado en el plan, D-95 aprobada: la lectura pública es una
  ruta del mismo origen, `/api/v1/publica/imagenes/…`, con caché de CDN; el bucket sigue privado
  según D-08.)
- Q: ¿Qué datos lee la página pública? → A: Una instantánea pública por obra, ya agregada en
  `packages/domain` (con la regla de 10 opiniones); el rol anónimo solo puede leerla (`SELECT`) y
  solo el servidor la escribe. La crea una migración SQL aditiva, con fechas en UTC y RLS por
  operación, sin `SECURITY DEFINER`.
- Q: ¿Qué es una «semana» para la racha y para «foto esta semana»? → A: Semana de lunes a domingo
  en la zona horaria de la municipalidad (por defecto `America/Lima`, según el perfil de país);
  los instantes se guardan en UTC y solo se agrupan por semana al calcular las metas.
- Q: ¿Qué muestra la versión insertable de una obra con varios puntos? → A: Un solo marco por
  obra con selector de punto; acepta `?punto=<codigo>` (el código público del punto, D-101
  aprobada) para fijar uno y, si no se indica, abre el punto con la foto más reciente.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Ver cómo avanza la obra en el time-lapse (Priority: P1)

Una vecina abre la página pública de la obra desde el QR, el mapa o un enlace compartido. Ve la
lista de puntos de foto y, para cada uno, un time-lapse: las fotos aprobadas en orden, tomadas
siempre desde el mismo lugar, que muestran cómo cambia la obra semana a semana. Puede reproducirlo,
pausarlo y moverse foto por foto, con la fecha de cada una.

**Why this priority**: El time-lapse es lo que hace visible el avance (o el atraso) de la obra.
Es el resultado concreto de cada foto que toman los vecinos.

**Independent Test**: Con una obra de demostración con 3 puntos y 10 semanas de fotos aprobadas,
se abre la página y se verifica que cada punto muestra su time-lapse en orden, con fechas, y que
se puede pausar y avanzar foto por foto.

**Acceptance Scenarios**:

1. **Given** un punto con 10 fotos aprobadas, **When** la vecina abre su time-lapse, **Then** ve
   las 10 fotos en orden de fecha, con la fecha de cada una.
2. **Given** el time-lapse en reproducción, **When** toca "Pausa" o usa las flechas, **Then** se
   detiene o avanza foto por foto.
3. **Given** que el teléfono pide reducir el movimiento, **When** se abre el time-lapse, **Then**
   no se reproduce solo y muestra la última foto con los controles.
4. **Given** un punto sin fotos aprobadas, **When** se abre, **Then** muestra "Todavía no hay
   fotos de este punto" y un enlace para tomar la primera.
5. **Given** solo fotos aprobadas, **When** se arma el time-lapse, **Then** no aparece ninguna foto
   en cuarentena, rechazada o retirada.

---

### User Story 2 - Ánimo del barrio, temas y respuestas (Priority: P1)

En la misma página, la vecina ve cómo califica el barrio la obra (promedio y distribución de 1 a
5 con su base), los temas que más preocupan, las respuestas "nos dijeron, hicimos" de la
municipalidad y las preguntas frecuentes. Todo respeta la regla de 10 opiniones y la regla de
idioma de las especificaciones 003, 004 y 006.

**Why this priority**: Muestra que la voz de los vecinos llega a algún lado y que la municipalidad
responde. Es la otra mitad del valor público del plug-in.

**Independent Test**: Con una obra de demostración con opiniones, respuestas y preguntas
frecuentes, se abre la página en español y en inglés y se verifica cada bloque contra las reglas
de las especificaciones 003, 004 y 006.

**Acceptance Scenarios**:

1. **Given** una obra con 25 opiniones en las últimas 4 semanas (`opinion.ventana_semanas`), **When** se abre la página,
   **Then** ve el promedio, la distribución, los temas más marcados y "25 opiniones en las
   últimas 4 semanas (`opinion.ventana_semanas`)".
2. **Given** una obra con 6 opiniones, **When** se abre la página, **Then** ve "Todavía hay pocas
   opiniones" y ninguna cifra.
3. **Given** respuestas "nos dijeron, hicimos" publicadas, **When** se abre la página, **Then** se
   ven de la más reciente a la más antigua, firmadas por la municipalidad.
4. **Given** la página en inglés y una respuesta sin traducción aprobada, **When** se abre,
   **Then** la respuesta aparece en español con la nota "Published in Spanish".
5. **Given** cualquier versión de la página, **When** se revisa el contenido, **Then** no aparece
   ningún comentario de vecino, ningún código de caso ni ningún motivo de propuesta.

---

### User Story 3 - Metas del barrio (Priority: P2)

La página celebra lo que el barrio logró: "La obra ya tiene 12 semanas seguidas de fotos", "Los 5
puntos tienen foto esta semana", "La municipalidad respondió 8 veces". Las metas son de todo el
barrio, nunca de una persona.

**Why this priority**: Motiva a seguir tomando fotos y muestra que la participación es
constante, sin señalar a nadie.

**Independent Test**: Con datos de demostración preparados para cumplir y romper cada meta, se
verifica que cada meta aparece solo cuando se cumple y con el número correcto.

**Acceptance Scenarios**:

1. **Given** una obra con al menos una foto aprobada en cada una de las últimas 12 semanas,
   **When** se abre la página, **Then** ve "La obra ya tiene 12 semanas seguidas de fotos".
2. **Given** una semana sin fotos aprobadas, **When** se calcula la racha, **Then** la racha vuelve
   a empezar desde la semana siguiente con fotos.
3. **Given** cualquier meta, **When** se muestra, **Then** no menciona a ninguna persona ni a
   ningún teléfono.

---

### User Story 4 - Página rápida y servida desde caché (Priority: P1)

La página se arma con datos guardados y no consulta la fuente oficial de datos de obras en cada
visita. Así carga rápido con datos móviles y no gasta el cupo diario de esa fuente, aunque la
visiten miles de personas.

**Why this priority**: Una obra polémica puede recibir muchas visitas en un día. Si cada visita
consultara la fuente oficial, se acabaría su cupo y la página fallaría justo cuando más importa
(principio VII).

**Independent Test**: Se simulan 10 000 visitas a una obra de demostración en una hora y se
verifica que la fuente oficial de datos recibe como máximo las consultas de su actualización
programada, y que la página carga dentro de la meta.

**Acceptance Scenarios**:

1. **Given** 10 000 visitas en una hora, **When** se cuentan las consultas a la fuente oficial de
   datos, **Then** no pasan de las de la actualización programada.
2. **Given** una foto recién aprobada o una respuesta recién publicada, **When** pasan como máximo
   5 minutos (`publica.actualizacion_max_min`), **Then** aparece en la página.
3. **Given** que la fuente oficial no responde, **When** alguien abre la página, **Then** ve los
   últimos datos guardados con su fecha.
4. **Given** la página, **When** se abre, **Then** muestra la fecha de la última actualización de
   la ficha oficial.

---

### User Story 5 - Versión insertable para otras webs (Priority: P2)

La web municipal o ExpedienteCheck pegan una línea con un marco aislado en su página y muestran
una versión compacta de la obra: el time-lapse de un punto (con selector para cambiar de punto),
el ánimo, los temas y la última respuesta, con un enlace a la página completa.

**Why this priority**: La gente ya visita la web municipal y ExpedienteCheck. Llevar la obra a
donde ya están multiplica su alcance sin pedirles instalar nada.

**Independent Test**: Se inserta la versión compacta en una página de prueba, se verifica que
muestra los datos correctos, que sigue el idioma pedido, que no deja cookies ni rastreadores y
que su enlace lleva a la página completa.

**Acceptance Scenarios**:

1. **Given** el código de inserción de una obra, **When** se pega en una web de prueba, **Then**
   la versión compacta muestra el time-lapse, el ánimo, los temas y la última respuesta.
2. **Given** el marco con `?lang=en`, **When** se carga, **Then** la versión compacta aparece en
   inglés; con `?lang=es`, en español.
3. **Given** la versión compacta, **When** se carga, **Then** no deja cookies y no pide nada a
   dominios de terceros (ni letras, ni analítica, ni bibliotecas).
4. **Given** la versión compacta, **When** alguien toca "Ver la obra completa", **Then** se abre la
   página pública de la obra.
5. **Given** el marco en una página de prueba, **When** la página intenta leer su contenido o la
   versión compacta intenta leer la página, **Then** ninguna de las dos puede, y el marco se
   adapta al ancho disponible.
6. **Given** una obra con varios puntos, **When** se carga el marco sin `?punto`, **Then** abre el
   punto con la foto más reciente y un selector permite cambiar de punto; con `?punto=<codigo>`
   abre ese punto.
7. **Given** una semana de lunes a domingo en la zona de la municipalidad, **When** se calculan
   las metas, **Then** una foto aprobada el domingo a las 23:30 hora local cuenta en esa semana,
   aunque en UTC ya sea lunes.

---

### Edge Cases

- Una foto aprobada se retira más tarde (especificación 004): desaparece del time-lapse en la
  siguiente actualización, como máximo en `publica.actualizacion_max_min`.
- Un punto se desactiva: su time-lapse sigue visible como histórico, marcado "Punto inactivo".
- Una obra sin puntos ni opiniones: la página muestra la ficha oficial y una invitación a
  participar.
- Una obra terminada: la página queda como archivo con su time-lapse completo y la marca "Obra
  terminada".
- Un time-lapse con cientos de fotos: la página carga primero las fotos más recientes y las demás
  a medida que se necesitan.
- La página se comparte en una red social: muestra una vista previa con el nombre de la obra y la
  última foto aprobada.
- La versión insertable se pega en una web lenta o con conexión pobre: muestra primero el texto y
  luego las imágenes.
- Se retira una foto: sus versiones reducidas se borran, su ruta pública responde "no
  encontrada" y, como mucho en
  `publica.actualizacion_max_min`, la instantánea y el caché dejan de mostrarla.
- Falla la regeneración de la instantánea al publicar: se mantiene la anterior y el cron de
  respaldo lo reintenta; la página nunca queda vacía.
- `?punto=<codigo>` apunta a un punto que no existe o es de otra obra: el marco abre el punto por
  defecto.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Cada obra MUST tener una página pública, sin cuenta, con dirección estable que se
  puede compartir.
- **FR-002**: Para cada punto, la página MUST mostrar un time-lapse con solo las fotos aprobadas,
  en orden de fecha, con la fecha de cada foto y controles para reproducir, pausar y avanzar o
  retroceder foto por foto.
- **FR-003**: El time-lapse MUST NOT reproducirse solo cuando el sistema pide reducir el
  movimiento, y MUST tener siempre botones de reproducir y pausar y un control para ir cuadro por
  cuadro (WCAG 2.2, criterio 2.2.2).
- **FR-004**: La página MUST mostrar el ánimo agregado y los temas de la obra y de cada punto con
  las reglas de la especificación 003 (`opinion.minimo_publicar`, `opinion.ventana_semanas`, base
  visible).
- **FR-005**: La página MUST mostrar las respuestas "nos dijeron, hicimos" publicadas y las
  preguntas frecuentes, con la regla de idioma de las especificaciones 004 y 006.
- **FR-006**: La página MUST mostrar la ficha oficial de la obra con la fecha de la última
  actualización.
- **FR-007**: La página MUST mostrar metas del barrio calculadas sobre datos agregados: al menos
  semanas seguidas con fotos aprobadas, puntos con foto en la semana actual y número de
  respuestas publicadas. Ninguna meta MUST referirse a una persona o a un teléfono. La semana
  MUST ir de lunes a domingo en la zona horaria de la municipalidad (por defecto `America/Lima`,
  según el perfil de país); los instantes se guardan en UTC y solo se agrupan por semana al
  calcular las metas.
- **FR-008**: La página MUST NOT mostrar comentarios de vecinos, códigos de caso, motivos de
  propuestas, fotos no aprobadas ni datos de funcionarios.
- **FR-009**: La página MUST servirse desde una instantánea pública por obra, ya agregada en
  `packages/domain` (que aplica la regla de 10 opiniones), y la fuente oficial de datos de obras
  MUST consultarse solo en la actualización programada (una vez al día por defecto), nunca por
  cada visita. El rol anónimo MUST poder solo leer (`SELECT`) esa instantánea y solo el servidor
  MUST escribirla. La tabla MUST crearse con una migración SQL aditiva, con fechas en UTC y RLS
  por operación, sin `SECURITY DEFINER`.
- **FR-010**: Las fotos aprobadas, las respuestas publicadas, las preguntas frecuentes y los
  retiros MUST verse en la página en `publica.actualizacion_max_min` o menos. Para lograrlo, cada
  publicación o retiro MUST regenerar en el momento la instantánea de esa obra; el cron de 6
  horas MUST quedar solo como respaldo.
- **FR-011**: Si la fuente oficial no responde, la página MUST mostrar los últimos datos guardados
  con su fecha, sin error.
- **FR-012**: Cada obra MUST ofrecer una versión insertable compacta (time-lapse, ánimo, temas,
  última respuesta y enlace a la página completa) como un marco aislado que otras webs pegan con
  una línea. MUST poder insertarse desde cualquier web, MUST adaptarse al ancho disponible y MUST
  quedar aislada de la página que la contiene. Habrá un solo marco por obra, con selector de
  punto; MUST aceptar `?punto=<codigo>`, con el código público del punto (el del QR, nunca su id
  interno), para fijar un punto y, si no se indica o no es válido, MUST abrir el punto con la foto
  más reciente.
- **FR-013**: La versión insertable MUST aceptar `?lang=es|en` para mostrarse en el idioma de la
  web que la recibe y, si no se indica, MUST seguir la regla del principio IX. MUST NOT usar
  cookies ni cargar nada de terceros.
- **FR-014**: Todos los textos de la página y de la versión insertable MUST existir en español e
  inglés en el catálogo de mensajes, con el selector ES/EN visible en la página completa
  (principio IX).
- **FR-015**: Las fotos del time-lapse MUST tener una descripción de texto con el punto y la
  fecha, y la página MUST poder usarse con teclado y lector de pantalla.
- **FR-016**: La página MUST ofrecer una vista previa para redes sociales con el nombre de la obra
  y la última foto aprobada.
- **FR-017**: El time-lapse MUST armarse como una secuencia de fotos reducidas que la página pasa
  una tras otra, cargando primero las más recientes. El sistema MUST NOT generar videos.
- **FR-018**: Las versiones reducidas de cada foto MUST generarse una sola vez, al aprobarla, en
  un formato de imagen liviano, y MUST reutilizarse en la página y en la versión insertable.
  Se MUST servir con lectura pública por el mismo origen, en `/api/v1/publica/imagenes/…`, con
  claves no adivinables y caché de CDN, sin abrir el almacén de fotos, que sigue privado. Una
  clave de una foto retirada MUST responder "no encontrada"; al retirar la foto, sus versiones
  reducidas MUST borrarse y el caché de las imágenes MUST NOT superar
  `publica.actualizacion_max_min`.

### Key Entities

- **Página de obra**: vista pública armada desde datos guardados, con su fecha de actualización.
- **Instantánea pública**: datos agregados de una obra listos para mostrar, generados por el
  servidor al publicar o retirar algo y como respaldo por el cron. El rol anónimo solo la lee.
- **Time-lapse**: secuencia ordenada de las versiones reducidas de las fotos aprobadas de un
  punto. No es un video.
- **Versión reducida**: copia liviana de una foto aprobada, generada una sola vez al aprobarla.
- **Meta del barrio**: logro calculado sobre datos agregados de la obra, con su texto en español e
  inglés y su condición de cumplimiento.
- **Versión insertable**: vista compacta de una obra con selector de punto, con idioma, punto
  opcional y tamaño.
- **Ficha oficial**: datos públicos de la obra traídos de la fuente oficial (especificación 008),
  con su fecha.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: La página pública muestra su contenido principal en menos de 2,5 segundos en un
  Android de gama media con datos móviles 4G, en el 75% de las visitas.
- **SC-002**: Con 10 000 visitas en una hora, la fuente oficial de datos no recibe más consultas
  que las de su actualización programada.
- **SC-003**: El 100% de las fotos aprobadas aparece en el time-lapse en 5 minutos (`publica.actualizacion_max_min`) o menos.
- **SC-004**: La versión insertable pesa menos de 100 KB antes de cargar imágenes, no deja ninguna
  cookie y no hace ninguna petición a dominios de terceros.
- **SC-005**: La página pasa una revisión WCAG 2.2 AA sin errores críticos, en español y en
  inglés.
- **SC-006**: Ningún bloque de ánimo o de temas aparece con menos de 10 opiniones (verificado con
  pruebas automáticas).

## Assumptions

- Los números de comportamiento se citan por su clave del catálogo de parámetros (principio
  XIII). El valor por defecto, el rango y el nivel que puede cambiar cada clave están en el
  inventario de la especificación 009. Los ejemplos de los escenarios usan los valores por
  defecto.
- "La API de datos" es la fuente oficial de datos públicos de obras, con un cupo de consultas;
  la carga y el contrato están en la especificación 008.
- La ficha oficial se actualiza una vez al día por defecto.
- ExpedienteCheck es un cliente más de la versión insertable y de la interfaz de datos
  (especificación 008); no recibe un trato especial.
- Las fotos del time-lapse se sirven en su versión reducida y en tamaño completo al abrirlas.
- El formato liviano de las versiones reducidas es WebP o AVIF; el plan elige y define los
  tamaños.
- Solo se usan obras de demostración (principio X).
