# Feature Specification: Puntos propuestos por vecinos

**Feature Branch**: `005-puntos-propuestos`

**Created**: 2026-12-14

**Status**: Draft

**Input**: User description: "005 · Puntos propuestos por vecinos. El vecino propone un punto nuevo con ubicación, dirección, primera foto y motivo. El sistema revisa que esté a 300 m (`propuesta.distancia_max_m`) o menos de la obra, fuera de su polígono, y marca un posible duplicado si hay un punto activo a menos de 15 m (`propuesta.duplicado_distancia_m`) con menos de 30 grados (`propuesta.duplicado_rumbo_grados`) de diferencia. La municipalidad aprueba, fusiona, ajusta o rechaza con un motivo que el vecino ve. Una propuesta por dispositivo, obra y semana, y un máximo configurable de puntos activos por obra."

## Clarifications

### Session 2026-12-14

- Q: En "ubicación, dirección" de la propuesta, ¿"dirección" es hacia dónde mira la cámara o la
  dirección postal? → A: Es el rumbo de la cámara, medido por el teléfono (o marcado en el mapa si
  no hay brújula). La vecina no escribe dirección postal. Al aprobar o ajustar, el funcionario le
  pone al punto un nombre público corto de referencia (por ejemplo, "Esquina con Av. Los Pinos"),
  que es el que se ve en la página pública. El motivo de la vecina sigue siendo privado y pasa por
  el filtro de datos personales.
- Q: Si una obra ya tiene el máximo de puntos activos, ¿la vecina puede seguir proponiendo? → A:
  Sí. Antes de empezar, la app le avisa "Esta obra ya tiene todos sus puntos; tu propuesta podría
  reemplazar a uno o unirse a uno existente". Para aprobarla, el funcionario fusiona o desactiva
  otro punto.

### Session 2026-12-18

- Q: ¿Dónde se guarda el identificador anónimo que aplica el límite semanal, y cuánto dura? → A:
  En un registro de cupo aparte, con la obra y el mismo tipo de identificador que rota cada semana
  de la especificación 003. Nunca va en la propuesta, ni junto a su código, su ubicación o su
  foto, y no hay forma de cruzarlos (principio I). Cada entrada se borra sola a las
  `propuesta.cupo_retencion_semanas` semanas, a más tardar en la siguiente tarea programada
  (FR-011, FR-019).
- Q: ¿Qué propuestas gastan el cupo semanal? → A: Toda propuesta que el servidor acepta y deja en
  la cola de la municipalidad, aunque después se rechace, para que rechazar no invite a reintentar
  de inmediato. No gastan cupo los rechazos automáticos por distancia o área (FR-003), ni los
  envíos que no llegan porque falló el difuminado (especificación 002) o la red (FR-020).
- Q: Una propuesta guardada sin conexión, ¿se valida al capturarla o al llegar al servidor? → A:
  Las dos. La app revisa distancia y área al capturar, y el servidor vuelve a revisar distancia,
  área y cupo al recibirla. La semana del cupo es la de la hora de captura, que solo vale si la
  propuesta llega dentro de `captura.envio_pendiente_max_horas` (especificación 001). Si al llegar
  ya no cumple, no entra a la cola, su foto se borra y la vecina ve el motivo en "Mis propuestas"
  (FR-021).
- Q: ¿Qué significa "desactivar otro punto" para liberar cupo? → A: Pasar el punto al estado
  inactivo de la especificación 001. Es una baja lógica: se conservan sus fotos aprobadas y su
  time-lapse en la página pública, sale de la lista y del mapa de captura, su QR muestra el aviso
  de punto inactivo y deja de aceptar fotos nuevas. Desactivar y reactivar quedan en la auditoría,
  y reactivar solo se permite si la obra tiene cupo (FR-022).
- Q: ¿Cómo se tratan los duplicados entre dos propuestas pendientes, y con qué se puede fusionar?
  → A: La marca de posible duplicado aparece en las dos propuestas, cada una con la otra a su lado.
  Solo se fusiona con un punto activo, nunca con otra propuesta. Si el parecido es con una
  propuesta pendiente, el funcionario decide esa primero; si la aprueba, la marca de la otra pasa
  a apuntar al punto nuevo, y entonces la fusiona o la rechaza con "Ya existe un punto que muestra
  este lugar" (FR-004, FR-008, FR-023).
- Q: Si la obra cambia de área, ¿las propuestas pendientes que dejan de cumplir se rechazan solas?
  → A: No. El sistema las revisa contra el área nueva y las marca "no cumple el área nueva", con la
  regla que falla (dentro de la obra o demasiado lejos). Decide el funcionario: si la rechaza, el
  panel sugiere "El lugar no es seguro" o "No muestra la obra" según la regla. La vecina solo ve
  el estado final (FR-024).
- Q: ¿Cuánto tiempo se puede consultar el estado de una propuesta cerrada con su código? → A:
  `propuesta.codigo_consulta_dias` días desde la decisión (90 por defecto). Después, el código y
  "Mis propuestas" muestran solo "Propuesta archivada"; si fue aprobada o fusionada, se mantiene el
  enlace al punto. Mientras está en revisión, el código no vence (FR-010, FR-025).
- Q: ¿Quién puede cambiar `obra.puntos_max_activos`? → A: Solo el rol de administración de la
  municipalidad (especificación 004), por obra y dentro del rango de la especificación 009, y el
  cambio queda en la auditoría. No se puede bajar el máximo por debajo de los puntos activos:
  el panel pide desactivar puntos primero (FR-026).
- Q: ¿Cuándo se resalta una propuesta atrasada, si su foto pendiente se borra a los
  `fotos.cuarentena_max_dias` días (14 por defecto, especificación 009 FR-019)? → A: Antes de que
  la foto venza. `propuesta.atrasada_dias` baja a 7 días por defecto, con rango de 3 a 14, para
  que la propuesta se resalte mientras su foto todavía existe. Si la foto vence igual, la
  propuesta sigue en revisión marcada "Foto vencida" (decisión de diseño del plan, research.md
  D-70).

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Proponer un punto de foto nuevo (Priority: P1)

Una vecina ve que ningún punto de foto muestra la parte de la obra que le preocupa (por ejemplo,
la vereda rota frente a su casa). En la página de la obra toca "Proponer un punto". Se para en el
lugar, apunta el teléfono hacia lo que quiere mostrar, toma la primera foto y escribe en una
línea por qué ese punto es importante. La app registra la ubicación y el rumbo de la cámara (hacia
dónde mira); la vecina no escribe ninguna dirección postal. No necesita cuenta: recibe un código
de propuesta para seguir el resultado.

**Why this priority**: Los vecinos conocen el barrio mejor que la municipalidad. Sin propuestas,
los puntos de foto solo cubren lo que la municipalidad decidió mirar.

**Independent Test**: Con una obra de demostración, una probadora propone un punto válido y
verifica que la propuesta llega a la cola de la municipalidad con ubicación, rumbo, foto
difuminada y motivo, y que ella recibe un código de propuesta.

**Acceptance Scenarios**:

1. **Given** una vecina a 80 m de una obra y fuera de su área, **When** toma la primera foto y
   escribe el motivo, **Then** la propuesta se envía y la app le muestra su código de propuesta.
2. **Given** la primera foto, **When** se prepara el envío, **Then** pasa por el mismo difuminado
   en el teléfono y la misma cuarentena que cualquier captura (especificación 002).
3. **Given** la pantalla de propuesta, **When** se abre, **Then** muestra el aviso "No ingreses a
   la obra" igual que en la captura (especificación 001).
4. **Given** un teléfono en inglés, **When** se abre la pantalla de propuesta, **Then** todos los
   textos aparecen en inglés.

---

### User Story 2 - Revisiones automáticas antes de llegar a la municipalidad (Priority: P1)

Antes de aceptar la propuesta, el sistema revisa que el lugar esté a 300 m (`propuesta.distancia_max_m`) o menos de la obra y
fuera de su área de trabajo. Si ya existe un punto activo a menos de 15 m (`propuesta.duplicado_distancia_m`) que mira casi con el
mismo rumbo (menos de 30 grados (`propuesta.duplicado_rumbo_grados`) de diferencia), marca la propuesta como posible duplicado
para que la municipalidad lo vea.

**Why this priority**: Evita puntos dentro de la obra (peligrosos), puntos lejanos que no
muestran la obra y puntos repetidos que dividen el time-lapse.

**Independent Test**: Con una obra de demostración se prueban cuatro ubicaciones: a 250 m fuera
del área (aceptada), a 350 m (rechazada), dentro del área (rechazada) y a 10 m de un punto activo
con 20 grados de diferencia (aceptada y marcada como posible duplicado).

**Acceptance Scenarios**:

1. **Given** una ubicación a más de 300 m (`propuesta.distancia_max_m`) del borde de la obra, **When** la vecina intenta
   proponer, **Then** la app le explica "Este lugar está demasiado lejos de la obra" y no envía.
2. **Given** una ubicación dentro del área de la obra, **When** intenta proponer, **Then** la app
   le dice "Por tu seguridad, propón un lugar fuera de la obra" y no envía.
3. **Given** un punto activo a 10 m que mira con 20 grados de diferencia, **When** se envía la
   propuesta, **Then** llega a la municipalidad marcada como "posible duplicado" con el punto
   parecido a su lado.
4. **Given** un punto activo a 10 m que mira con 90 grados de diferencia, **When** se envía la
   propuesta, **Then** no se marca como duplicado.

---

### User Story 3 - La municipalidad decide (Priority: P1)

En el panel (especificación 004), un funcionario con rol de moderación revisa cada propuesta. Ve
la foto, el mapa con la obra y los puntos existentes, el motivo y la marca de posible duplicado.
Puede aprobarla, ajustarla (corregir ubicación o rumbo) y aprobarla,
fusionarla con un punto existente o rechazarla eligiendo un motivo. Al aprobar, siempre le pone
al punto un nombre público corto de referencia.

**Why this priority**: Sin una decisión humana, la lista de puntos se llenaría de duplicados o de
lugares inútiles.

**Independent Test**: Con cuatro propuestas de demostración, se aprueba una, se ajusta y aprueba
otra, se fusiona la tercera con un punto existente y se rechaza la cuarta, y se verifica el
estado de los puntos, el time-lapse y la auditoría.

**Acceptance Scenarios**:

1. **Given** una propuesta, **When** el funcionario la aprueba escribiendo un nombre público
   corto (por ejemplo, "Esquina con Av. Los Pinos"), **Then** se crea un punto activo con esa
   ubicación, ese rumbo y ese nombre; su primera foto pasa a la moderación normal y, una vez
   aprobada, sirve de silueta para las siguientes capturas.
2. **Given** una propuesta con el rumbo algo desviado, **When** el funcionario corrige el rumbo,
   le pone un nombre público y aprueba, **Then** el punto se crea con los datos corregidos.
3. **Given** una propuesta marcada como posible duplicado, **When** el funcionario la fusiona con
   el punto existente, **Then** no se crea un punto nuevo y la primera foto entra a la moderación
   como captura de ese punto.
4. **Given** una propuesta, **When** el funcionario la rechaza eligiendo "No muestra la obra",
   **Then** la propuesta queda cerrada con ese motivo y la foto se borra.
5. **Given** cualquiera de estas decisiones, **When** se aplica, **Then** queda en el registro de
   auditoría (especificación 004).
6. **Given** un punto aprobado, **When** alguien abre la página pública de la obra, **Then** ve el
   nombre público que puso el funcionario y nunca el motivo escrito por la vecina.
7. **Given** dos propuestas pendientes marcadas como posible duplicado entre sí, **When** el
   funcionario intenta fusionar una con la otra, **Then** el panel no lo permite y le pide decidir
   primero la otra; al aprobarla, la marca de la segunda apunta al punto nuevo.

---

### User Story 4 - La vecina ve qué pasó con su propuesta (Priority: P2)

Con su código de propuesta, la vecina puede ver en la app el estado: en revisión, aprobada,
fusionada con otro punto, ajustada y aprobada, o rechazada con su motivo. El motivo aparece en su
idioma.

**Why this priority**: Sin una respuesta, la vecina no sabe si su esfuerzo sirvió y no vuelve a
proponer. El motivo le enseña qué puntos son útiles.

**Independent Test**: Con propuestas de demostración en cada estado, se abre el código de cada
una y se verifica que el estado y el motivo aparecen en español y en inglés.

**Acceptance Scenarios**:

1. **Given** una propuesta enviada desde el teléfono, **When** la vecina vuelve a la app, **Then**
   ve "Mis propuestas" con el estado de cada una, sin escribir el código.
2. **Given** otro teléfono, **When** escribe el código de propuesta, **Then** ve el mismo estado.
3. **Given** una propuesta rechazada, **When** la vecina abre su estado, **Then** ve el motivo
   (por ejemplo, "Ya existe un punto que muestra este lugar") en su idioma.
4. **Given** una propuesta aprobada, **When** abre su estado, **Then** ve un enlace al punto nuevo
   para tomar la siguiente foto.
5. **Given** una propuesta decidida hace más de `propuesta.codigo_consulta_dias` días, **When**
   se consulta su código, **Then** solo se ve "Propuesta archivada" y, si fue aprobada o
   fusionada, el enlace al punto.

---

### User Story 5 - Límites de propuestas y de puntos (Priority: P2)

Cada teléfono puede enviar una propuesta por obra y por semana. Cada obra tiene un máximo de
puntos activos que la municipalidad configura, para que el seguimiento no se disperse.

**Why this priority**: Sin límites, unas pocas personas podrían llenar la cola de propuestas y la
obra terminaría con demasiados puntos con pocas fotos cada uno.

**Independent Test**: Desde un mismo teléfono se intenta proponer dos veces en la misma obra y la
misma semana; la segunda se rechaza. Con una obra en su máximo de puntos, se verifica cómo se
comportan la propuesta y la aprobación.

**Acceptance Scenarios**:

1. **Given** un teléfono que ya propuso un punto en la obra esta semana, **When** intenta otra
   propuesta, **Then** la app le dice "Ya propusiste un punto para esta obra esta semana" y no
   envía.
2. **Given** el mismo teléfono, **When** propone un punto en otra obra, **Then** se acepta.
3. **Given** una obra con el máximo de puntos activos, **When** una vecina toca "Proponer un
   punto", **Then** antes de empezar ve el aviso "Esta obra ya tiene todos sus puntos; tu
   propuesta podría reemplazar a uno o unirse a uno existente" y puede seguir.
4. **Given** una obra con el máximo de puntos activos, **When** un funcionario intenta aprobar una
   propuesta, **Then** el panel le pide primero fusionarla o desactivar otro punto.
5. **Given** un punto que el funcionario desactiva para liberar cupo, **When** alguien abre la
   página pública o escanea su QR, **Then** sus fotos y su time-lapse siguen visibles y el QR
   avisa que el punto está inactivo y no acepta fotos nuevas.
6. **Given** una propuesta rechazada por la municipalidad, **When** el mismo teléfono intenta
   otra en la misma obra y semana, **Then** la app le dice "Ya propusiste un punto para esta obra
   esta semana"; **Given** una propuesta rechazada automáticamente por distancia o área, **When**
   el teléfono propone otro lugar válido, **Then** se acepta.

---

### Edge Cases

- La vecina no tiene buena señal de ubicación: se aplica la misma espera
  (`captura.espera_gps_s`) que en la captura (especificación 001); si el margen de error no
  permite saber si está fuera del área y a `propuesta.distancia_max_m` o menos, no se puede proponer desde ahí.
- El teléfono no tiene brújula: la vecina indica el rumbo tocando en el mapa hacia dónde mira la
  cámara.
- El difuminado de la primera foto falla: la propuesta no se envía y queda pendiente como
  cualquier foto (especificación 002).
- Sin conexión: la propuesta se guarda junto con su foto pendiente hasta
  `captura.envio_pendiente_max_horas`. Al llegar, el servidor revisa otra vez distancia, área y
  cupo, con la semana de la hora de captura; si ya no cumple, no entra a la cola, la foto se borra
  y la vecina ve el motivo en "Mis propuestas" (FR-021).
- Dos propuestas casi iguales llegan el mismo día desde teléfonos distintos: la segunda se marca
  como posible duplicado de la primera, aunque esta aún no esté aprobada, y la primera también
  muestra la marca (FR-023).
- El motivo escrito por la vecina trae un nombre, un DNI o un teléfono: pasa por el mismo filtro
  que los comentarios (especificación 003).
- La obra cambia de área después de recibir propuestas: las propuestas pendientes se revisan otra
  vez contra la nueva área y el funcionario ve el resultado. Las que dejan de cumplir quedan
  marcadas "no cumple el área nueva" y no se rechazan solas (FR-024).
- Una administradora intenta bajar `obra.puntos_max_activos` por debajo de los puntos activos: el
  panel no lo permite hasta que desactive puntos (FR-026).
- La vecina borra los datos de la app: pierde "Mis propuestas", pero puede consultar cada estado
  con su código (FR-005, FR-010).
- Una propuesta queda sin revisar `propuesta.atrasada_dias` días (7 por defecto): el panel la
  resalta como atrasada. Si llega a `fotos.cuarentena_max_dias` sin decisión, su foto se borra
  como cualquier foto sin moderar (especificación 009 FR-019); la propuesta sigue en revisión,
  marcada "Foto vencida", y al aprobarla el punto se crea sin foto en la moderación.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Desde la página de una obra, un vecino MUST poder proponer un punto nuevo sin
  cuenta, con ubicación, rumbo de la cámara (medido por el teléfono o marcado en el mapa si no hay
  brújula), primera foto y motivo (hasta `propuesta.motivo_max_caracteres` caracteres). La app MUST NOT pedir dirección
  postal.
- **FR-002**: La primera foto MUST pasar por el difuminado en el teléfono y la cuarentena del
  servidor (especificación 002), y la pantalla MUST mostrar "No ingreses a la obra".
- **FR-003**: El sistema MUST rechazar la propuesta si la ubicación está a más de
  `propuesta.distancia_max_m` del borde del área de la obra o dentro de ella, con un mensaje claro en el idioma activo.
- **FR-004**: El sistema MUST marcar la propuesta como "posible duplicado" si existe un punto
  activo, o una propuesta pendiente, a menos de `propuesta.duplicado_distancia_m` y con un rumbo que
  difiere en menos de `propuesta.duplicado_rumbo_grados`. La marca no impide el envío. Entre dos
  propuestas pendientes, la marca MUST aparecer en ambas (FR-023).
- **FR-005**: Al enviar, el vecino MUST recibir un código de propuesta difícil de adivinar, y la
  app MUST guardar en el teléfono la lista de sus propuestas.
- **FR-006**: Un funcionario con rol de moderación o de administración (especificación 004) MUST poder aprobar, ajustar y aprobar,
  fusionar con un punto existente o rechazar cada propuesta. Para rechazar MUST elegir un motivo
  de una lista y MAY agregar una nota corta.
- **FR-007**: Al aprobar, el sistema MUST crear un punto activo con su código QR. La primera foto
  MUST pasar por la moderación normal y, cuando se apruebe, MUST servir de silueta para las
  capturas siguientes.
- **FR-008**: Al fusionar, el sistema MUST NOT crear un punto nuevo, y la primera foto MUST
  entrar a la moderación como captura del punto elegido. El destino de una fusión MUST ser un
  punto activo de la misma obra (FR-023).
- **FR-009**: Al rechazar, la foto de la propuesta MUST borrarse.
- **FR-010**: Con el código, cualquier persona MUST poder ver el estado de la propuesta (en
  revisión, aprobada, ajustada, fusionada o rechazada) y, si fue rechazada, su motivo en el
  idioma activo. La vista MUST NOT mostrar la foto ni el motivo escrito por el vecino. La vigencia
  del código la fija FR-025.
- **FR-011**: El sistema MUST aceptar como máximo `propuesta.por_telefono_obra_semana` propuestas
  por teléfono, obra y semana, con el mismo
  tipo de identificador anónimo que rota cada semana que usa la especificación 003. Dónde vive ese
  identificador, qué gasta cupo y cómo se valida una propuesta enviada sin conexión lo fijan
  FR-019 a FR-021.
- **FR-012**: Cada obra MUST tener un máximo de puntos activos (`obra.puntos_max_activos`).
  Las propuestas MUST seguir aceptándose cuando la obra está en su máximo, y la app MUST avisar
  antes de empezar: "Esta obra ya tiene todos sus puntos; tu propuesta podría reemplazar a uno o
  unirse a uno existente". Un funcionario MUST NOT poder aprobar una propuesta que supere el
  máximo sin antes fusionarla o desactivar otro punto (FR-022). Quién cambia el máximo lo fija
  FR-026.
- **FR-013**: El motivo escrito por el vecino MUST pasar por el filtro de nombres, DNI y
  teléfonos de la especificación 003, y solo lo ve la municipalidad.
- **FR-014**: La ubicación de la propuesta MUST guardarse solo como ubicación del punto propuesto,
  sin ningún vínculo con el teléfono que la envió (principio I).
- **FR-015**: Cada decisión sobre una propuesta MUST quedar en el registro de auditoría
  (especificación 004).
- **FR-016**: Todos los textos que ve el vecino (pantalla de propuesta, errores de distancia y de
  área, estados, motivos de rechazo) MUST existir en español e inglés en el catálogo de mensajes
  (principio IX).
- **FR-017**: Las pruebas automáticas de las revisiones de distancia, área y duplicado, y del
  límite semanal, MUST escribirse antes de implementarlas (principio VIII).
- **FR-018**: Al aprobar, o al ajustar y aprobar, el funcionario MUST poner al punto un nombre
  público corto de referencia (hasta `punto.nombre_max_caracteres` caracteres). La página pública MUST mostrar ese nombre y
  MUST NOT mostrar el motivo escrito por el vecino.
- **FR-019**: El identificador que aplica FR-011 MUST guardarse en un registro de cupo aparte,
  solo con la obra, el identificador semanal y la semana. MUST NOT guardarse en la propuesta ni
  poder cruzarse con su código, su ubicación o su foto (principio I). Cada entrada MUST borrarse a
  las `propuesta.cupo_retencion_semanas` semanas, a más tardar en la siguiente tarea programada.
- **FR-020**: Una propuesta MUST gastar cupo cuando el servidor la acepta y la deja en la cola de
  la municipalidad, aunque después se rechace. MUST NOT gastar cupo una propuesta rechazada
  automáticamente por distancia o área (FR-003), ni una que no llegó porque falló el difuminado
  (especificación 002) o la red.
- **FR-021**: El servidor MUST volver a revisar distancia, área y cupo al recibir cada propuesta,
  aunque la app ya las haya revisado al capturar. La semana del cupo MUST ser la de la hora de
  captura, y una propuesta que llega después de `captura.envio_pendiente_max_horas` MUST
  rechazarse como cualquier captura vencida (especificación 001). Si al llegar no cumple, MUST NOT
  entrar a la cola, su foto MUST borrarse y "Mis propuestas" MUST mostrar el motivo en el idioma
  activo.
- **FR-022**: Desactivar un punto MUST pasarlo al estado inactivo de la especificación 001: MUST
  conservar sus fotos aprobadas y su time-lapse en la página pública, MUST salir de la lista y del
  mapa de captura, y su QR MUST mostrar el aviso de punto inactivo sin aceptar fotos nuevas.
  Reactivarlo MUST exigir que la obra tenga cupo. Desactivar y reactivar MUST quedar en la
  auditoría (especificación 004).
- **FR-023**: Una propuesta MUST fusionarse solo con un punto activo de la misma obra, nunca con
  otra propuesta. Si su posible duplicado es una propuesta pendiente, el panel MUST pedir decidir
  esa primero; si se aprueba, la marca de la otra MUST pasar a apuntar al punto nuevo.
- **FR-024**: Cuando cambia el área de la obra, el sistema MUST revisar otra vez las propuestas
  pendientes y marcar las que dejan de cumplir como "no cumple el área nueva", con la regla que
  falla. MUST NOT rechazarlas solo: decide el funcionario, y el panel MUST sugerir el motivo "El
  lugar no es seguro" (dentro de la obra) o "No muestra la obra" (demasiado lejos).
- **FR-025**: El código de una propuesta en revisión MUST NOT vencer. Una vez decidida, el estado
  MUST poder consultarse durante `propuesta.codigo_consulta_dias` días; después, el código y "Mis
  propuestas" MUST mostrar solo "Propuesta archivada", conservando el enlace al punto si fue
  aprobada o fusionada.
- **FR-026**: Solo un funcionario con rol de administración de la municipalidad MUST poder cambiar
  `obra.puntos_max_activos` de una obra, dentro del rango de la especificación 009, y el cambio
  MUST quedar en la auditoría. El panel MUST NOT permitir fijarlo por debajo de los puntos activos
  de la obra.

### Key Entities

- **Propuesta de punto**: obra, ubicación, rumbo de la cámara, primera foto (en cuarentena),
  motivo filtrado, código de propuesta, marca de posible duplicado (con el punto o propuesta
  parecido), marca "no cumple el área nueva", estado, motivo de rechazo y fecha de decisión (de la
  que depende "Propuesta archivada"). No guarda el identificador del teléfono.
- **Área de la obra**: polígono del lugar de trabajo. Define "dentro de la obra" y desde dónde se
  mide `propuesta.distancia_max_m`.
- **Punto de foto**: el mismo de la especificación 001; una propuesta aprobada crea uno, con el
  nombre público que pone el funcionario. Desactivarlo lo pasa al estado inactivo de esa
  especificación.
- **Registro de cupo semanal**: obra, identificador anónimo que rota cada semana (especificación
  003) y semana. Vive aparte de las propuestas y se borra a las
  `propuesta.cupo_retencion_semanas` semanas.
- **Motivo de rechazo**: lista fija con texto en español y en inglés.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Una vecina completa una propuesta en menos de 2 minutos en el 80% de los casos.
- **SC-002**: El 100% de las propuestas dentro del área o a más de 300 m (`propuesta.distancia_max_m`) se rechaza antes de
  llegar a la municipalidad (verificado con pruebas automáticas).
- **SC-003**: En un conjunto de prueba de propuestas, al menos el 95% de los duplicados reales
  (a menos de 15 m (`propuesta.duplicado_distancia_m`) y menos de 30 grados (`propuesta.duplicado_rumbo_grados`)) queda marcado.
- **SC-004**: El 100% de los intentos de una segunda propuesta desde el mismo teléfono, obra y
  semana se rechaza.
- **SC-005**: El 100% de las propuestas rechazadas muestra su motivo al consultar el código.
- **SC-006**: Ninguna obra supera su máximo de puntos activos.
- **SC-007**: En las pruebas automáticas, el 100% de las propuestas enviadas sin conexión que al
  llegar no cumplen distancia, área o cupo queda fuera de la cola.
- **SC-008**: Ninguna propuesta guardada puede vincularse con el identificador del teléfono que la
  envió (verificado con una prueba sobre el modelo de datos).

## Assumptions

- Los números de comportamiento se citan por su clave del catálogo de parámetros (principio
  XIII). El valor por defecto, el rango y el nivel que puede cambiar cada clave están en el
  inventario de la especificación 009. Los ejemplos de los escenarios usan los valores por
  defecto.
- Esta especificación cambia una clave del inventario de la especificación 009:
  `propuesta.atrasada_dias` pasa de 30 días (rango 7–90) a 7 días (rango 3–14), para que no supere
  `fotos.cuarentena_max_dias`.
- Esta especificación agrega dos claves que el inventario de la especificación 009 debe sumar:
  `propuesta.cupo_retencion_semanas` (2 semanas, rango 1–2, cambia desde I, privacidad ↓, origen
  005 FR-019) y `propuesta.codigo_consulta_dias` (90 días, rango 30–180, cambia desde M,
  privacidad ↓, origen 005 FR-025).
- Los roles (lectura, moderación y administración) y la auditoría son los de la especificación
  004; el estado inactivo de un punto y su aviso en el QR son los de la especificación 001.
- La distancia `propuesta.distancia_max_m` se mide desde el borde del área de la obra.
- Los motivos de rechazo por defecto son: "No muestra la obra", "Ya existe un punto que muestra
  este lugar", "El lugar no es seguro", "El lugar es privado" y "Otro".
- Las colas y el panel son de la especificación 004; el mapa con los puntos aprobados es de la
  especificación 001 (historia 3).
- Solo se usan obras y puntos de demostración (principio X).
