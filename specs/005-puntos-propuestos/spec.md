# Feature Specification: Puntos propuestos por vecinos

**Feature Branch**: `005-puntos-propuestos`

**Created**: 2026-12-14

**Status**: Draft

**Input**: User description: "005 · Puntos propuestos por vecinos. El vecino propone un punto nuevo con ubicación, dirección, primera foto y motivo. El sistema revisa que esté a 300 m o menos de la obra, fuera de su polígono, y marca un posible duplicado si hay un punto activo a menos de 15 m con menos de 30 grados de diferencia. La municipalidad aprueba, fusiona, ajusta o rechaza con un motivo que el vecino ve. Una propuesta por dispositivo, obra y semana, y un máximo configurable de puntos activos por obra."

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

Antes de aceptar la propuesta, el sistema revisa que el lugar esté a 300 m o menos de la obra y
fuera de su área de trabajo. Si ya existe un punto activo a menos de 15 m que mira casi con el
mismo rumbo (menos de 30 grados de diferencia), marca la propuesta como posible duplicado
para que la municipalidad lo vea.

**Why this priority**: Evita puntos dentro de la obra (peligrosos), puntos lejanos que no
muestran la obra y puntos repetidos que dividen el time-lapse.

**Independent Test**: Con una obra de demostración se prueban cuatro ubicaciones: a 250 m fuera
del área (aceptada), a 350 m (rechazada), dentro del área (rechazada) y a 10 m de un punto activo
con 20 grados de diferencia (aceptada y marcada como posible duplicado).

**Acceptance Scenarios**:

1. **Given** una ubicación a más de 300 m del borde de la obra, **When** la vecina intenta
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
  `captura.envio_pendiente_max_horas`.
- Dos propuestas casi iguales llegan el mismo día desde teléfonos distintos: la segunda se marca
  como posible duplicado de la primera, aunque esta aún no esté aprobada.
- El motivo escrito por la vecina trae un nombre, un DNI o un teléfono: pasa por el mismo filtro
  que los comentarios (especificación 003).
- La obra cambia de área después de recibir propuestas: las propuestas pendientes se revisan otra
  vez contra la nueva área y el funcionario ve el resultado.
- Una propuesta queda sin revisar `propuesta.atrasada_dias` días: el panel la resalta como atrasada.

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
  difiere en menos de `propuesta.duplicado_rumbo_grados`. La marca no impide el envío.
- **FR-005**: Al enviar, el vecino MUST recibir un código de propuesta difícil de adivinar, y la
  app MUST guardar en el teléfono la lista de sus propuestas.
- **FR-006**: Un funcionario con rol de moderación MUST poder aprobar, ajustar y aprobar,
  fusionar con un punto existente o rechazar cada propuesta. Para rechazar MUST elegir un motivo
  de una lista y MAY agregar una nota corta.
- **FR-007**: Al aprobar, el sistema MUST crear un punto activo con su código QR. La primera foto
  MUST pasar por la moderación normal y, cuando se apruebe, MUST servir de silueta para las
  capturas siguientes.
- **FR-008**: Al fusionar, el sistema MUST NOT crear un punto nuevo, y la primera foto MUST
  entrar a la moderación como captura del punto elegido.
- **FR-009**: Al rechazar, la foto de la propuesta MUST borrarse.
- **FR-010**: Con el código, cualquier persona MUST poder ver el estado de la propuesta (en
  revisión, aprobada, ajustada, fusionada o rechazada) y, si fue rechazada, su motivo en el
  idioma activo. La vista MUST NOT mostrar la foto ni el motivo escrito por el vecino.
- **FR-011**: El sistema MUST aceptar como máximo `propuesta.por_telefono_obra_semana` propuestas
  por teléfono, obra y semana, con el mismo
  tipo de identificador anónimo que rota cada semana que usa la especificación 003.
- **FR-012**: Cada obra MUST tener un máximo de puntos activos (`obra.puntos_max_activos`).
  Las propuestas MUST seguir aceptándose cuando la obra está en su máximo, y la app MUST avisar
  antes de empezar: "Esta obra ya tiene todos sus puntos; tu propuesta podría reemplazar a uno o
  unirse a uno existente". Un funcionario MUST NOT poder aprobar una propuesta que supere el
  máximo sin antes fusionarla o desactivar otro punto.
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

### Key Entities

- **Propuesta de punto**: obra, ubicación, rumbo de la cámara, primera foto (en cuarentena),
  motivo filtrado, código de propuesta, marca de posible duplicado (con el punto o propuesta
  parecido), estado y motivo de rechazo.
- **Área de la obra**: polígono del lugar de trabajo. Define "dentro de la obra" y desde dónde se
  mide `propuesta.distancia_max_m`.
- **Punto de foto**: el mismo de la especificación 001; una propuesta aprobada crea uno, con el
  nombre público que pone el funcionario.
- **Motivo de rechazo**: lista fija con texto en español y en inglés.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Una vecina completa una propuesta en menos de 2 minutos en el 80% de los casos.
- **SC-002**: El 100% de las propuestas dentro del área o a más de 300 m se rechaza antes de
  llegar a la municipalidad (verificado con pruebas automáticas).
- **SC-003**: En un conjunto de prueba de propuestas, al menos el 95% de los duplicados reales
  (a menos de 15 m y menos de 30 grados) queda marcado.
- **SC-004**: El 100% de los intentos de una segunda propuesta desde el mismo teléfono, obra y
  semana se rechaza.
- **SC-005**: El 100% de las propuestas rechazadas muestra su motivo al consultar el código.
- **SC-006**: Ninguna obra supera su máximo de puntos activos.

## Assumptions

- Los números de comportamiento se citan por su clave del catálogo de parámetros (principio
  XIII). El valor por defecto, el rango y el nivel que puede cambiar cada clave están en el
  inventario de la especificación 009. Los ejemplos de los escenarios usan los valores por
  defecto.
- La distancia `propuesta.distancia_max_m` se mide desde el borde del área de la obra.
- Los motivos de rechazo por defecto son: "No muestra la obra", "Ya existe un punto que muestra
  este lugar", "El lugar no es seguro", "El lugar es privado" y "Otro".
- Las colas y el panel son de la especificación 004; el mapa con los puntos aprobados es de la
  especificación 001 (historia 3).
- Solo se usan obras y puntos de demostración (principio X).
