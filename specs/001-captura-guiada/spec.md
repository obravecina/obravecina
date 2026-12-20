# Feature Specification: Captura guiada

**Feature Branch**: `001-captura-guiada`

**Created**: 2026-12-14

**Status**: Draft

**Input**: User description: "001 · Captura guiada. Un vecino que pasa por una obra abre la app desde un QR o desde el mapa, llega a un punto de foto y toma la foto guiado por GPS, brújula, inclinación y la silueta de la última foto aprobada. La foto se dispara sola cuando la imagen está alineada. Si la brújula no está disponible o no tiene permiso, la guía funciona solo con la silueta. No necesita cuenta. Criterios: el punto tiene un radio de 20 a 30 m; cada captura muestra "no ingreses a la obra"; no depende de realidad aumentada del navegador."

## Clarifications

### Session 2026-12-14

- Q: Si la imagen no logra alinearse sola, ¿el vecino puede disparar la foto a mano? → A: Sí.
  Después de 20 segundos (`captura.disparo_manual_tras_s`) sin alinear aparece un botón de disparo manual; la foto queda marcada
  como "captura manual" y la moderación la revisa con más cuidado.
- Q: ¿Cuántas fotos puede subir un mismo teléfono desde el mismo punto? → A: Una por teléfono,
  punto y día, controlada con un identificador anónimo que rota (igual que las opiniones).
- Q: Si en el punto no hay señal de datos, ¿la foto se guarda en el teléfono y se envía después?
  → A: Sí, hasta 24 horas (`captura.envio_pendiente_max_horas`). La foto ya difuminada queda en el teléfono y se envía sola cuando
  vuelve la conexión; pasado ese plazo se descarta.
- Q: Si el GPS del teléfono es menos preciso que el radio del punto, ¿qué hacemos con la captura?
  → A: La app espera hasta 30 segundos (`captura.espera_gps_s`) a que mejore. Si sigue imprecisa pero el punto queda
  dentro del margen de error, permite capturar y marca la foto como "ubicación imprecisa" para
  la moderación.
- Q: Antes de la primera foto, ¿el vecino tiene que aceptar un aviso de privacidad? → A: Sí,
  una vez por teléfono: un aviso breve en es/en que explica qué se guarda y qué no, con enlace a
  la política completa; sin aceptarlo no se abre la cámara.

### Session 2026-12-15

- Q: ¿Cuántas capturas puede mandar un teléfono por punto y día, y quién lo cambia? → A: Una, y
  solo por código (`captura.fotos_por_telefono_punto_dia` vale 1). La unicidad de `capturas` por
  punto, teléfono y día se mantiene. Si el piloto pide más, se revisa entonces.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Tomar la foto guiada desde el QR del punto (Priority: P1)

Un vecino pasa junto a una obra y ve el cartel con el QR de un punto de foto. Lo escanea con la
cámara de su teléfono y se abre la app directamente en ese punto, sin crear una cuenta. La app le
muestra el aviso "no ingreses a la obra", le indica si está dentro del radio del punto y lo
guía para encuadrar: hacia dónde mirar (brújula), cuánto inclinar el teléfono y la silueta de la
última foto aprobada superpuesta en la cámara. Cuando la imagen queda alineada, la foto se dispara
sola y pasa al paso siguiente (difuminado, especificación 002).

**Why this priority**: Es el corazón del producto. Sin fotos repetibles desde el mismo punto no hay
time-lapse ni seguimiento de la obra. El QR en sitio es la entrada más directa.

**Independent Test**: Con un punto de demostración y su QR, un probador escanea el QR dentro del
radio, sigue la guía y obtiene una foto alineada sin iniciar sesión. Se verifica que el aviso de
seguridad se vio y que la foto quedó lista para el difuminado.

**Acceptance Scenarios**:

1. **Given** un punto activo con una foto aprobada y un vecino dentro del radio,
   **When** escanea el QR del punto, **Then** la app abre ese punto sin pedir cuenta y muestra el
   aviso "no ingreses a la obra" antes de activar la cámara.
2. **Given** un teléfono que nunca aceptó el aviso de privacidad, **When** el vecino va a abrir
   la cámara, **Then** primero ve el aviso; si no lo acepta, la cámara no se abre (FR-019).
3. **Given** la cámara activa con la guía completa, **When** el rumbo, la inclinación y la silueta
   quedan dentro de las tolerancias y se mantienen estables, **Then** la foto se dispara sola y el
   vecino recibe una confirmación visual, sonora o táctil.
4. **Given** el vecino está fuera del radio del punto, **When** intenta capturar, **Then** la app
   no habilita la captura, le muestra la distancia aproximada y la dirección hacia el punto, y le
   recuerda que no debe entrar a la obra.
5. **Given** la captura terminó, **When** la app continúa, **Then** la ubicación del vecino se
   descarta y no se guarda junto con la foto.

---

### User Story 2 - Guía solo con la silueta cuando no hay brújula (Priority: P2)

El teléfono del vecino no tiene brújula, o el vecino no da permiso para los sensores de
orientación. La app se lo explica en palabras simples y lo guía solo con la silueta de la última
foto aprobada (y con la inclinación, si ese sensor sí está disponible). La foto se sigue
disparando sola cuando la imagen coincide con la silueta.

**Why this priority**: Muchos Android de gama media no tienen brújula confiable, y algunos
navegadores piden un permiso extra para los sensores. Sin esta alternativa, una parte importante
de los vecinos no podría participar.

**Independent Test**: Con los sensores de orientación desactivados o el permiso denegado, un
probador completa una captura alineada usando solo la silueta.

**Acceptance Scenarios**:

1. **Given** el permiso de orientación denegado, **When** el vecino abre la cámara del punto,
   **Then** la app indica que la guía usará solo la silueta y no vuelve a pedir el permiso en esa
   captura.
2. **Given** el modo solo silueta, **When** la imagen coincide con la silueta dentro de la
   tolerancia y se mantiene estable, **Then** la foto se dispara sola.

---

### User Story 3 - Llegar al punto desde el mapa (Priority: P3)

Un vecino que no está frente a un cartel abre la app y ve en un mapa las obras y sus puntos de
foto. Elige un punto, la app lo orienta hasta llegar dentro del radio y desde ahí sigue el mismo
flujo de captura guiada.

**Why this priority**: Amplía la participación a quien no vio el QR, pero el flujo de captura es
el mismo que en P1.

**Independent Test**: Desde el mapa con puntos de demostración, un probador elige un punto,
camina hasta entrar al radio y completa la captura.

**Acceptance Scenarios**:

1. **Given** el mapa con puntos activos, **When** el vecino elige un punto, **Then** ve el nombre
   de la obra, la distancia aproximada y una indicación para llegar.
2. **Given** el vecino entra al radio del punto, **When** está en la pantalla de llegada,
   **Then** la app le ofrece abrir la cámara guiada.

---

### Edge Cases

- **Primer foto de un punto**: el punto no tiene foto aprobada. La guía usa el rumbo y la
  inclinación de referencia que definió la municipalidad, sin silueta.
- **Ni brújula ni foto aprobada**: no hay con qué alinear automáticamente. La app ofrece el
  disparo manual con el aviso de seguridad.
- **La imagen nunca se alinea** (obstáculos, la obra cambió mucho, pulso del vecino): a los 20
  segundos la app ofrece el disparo manual, y la foto queda marcada como "captura manual" para la
  moderación (FR-009).
- **GPS impreciso**: si la precisión reportada es peor que el radio del punto, la app pide
  esperar o moverse a un lugar despejado durante hasta `captura.espera_gps_s`. Si sigue imprecisa pero el
  punto queda dentro del margen de error, permite capturar y marca la foto como "ubicación
  imprecisa" (FR-003).
- **GPS denegado**: la app explica que sin ubicación no se puede validar el punto y no habilita
  la captura.
- **Cámara denegada**: la app explica cómo dar el permiso y no continúa.
- **QR de un punto inactivo o de una obra cerrada**: la app lo informa y ofrece ver la página
  pública de la obra.
- **Conexión lenta o sin datos al llegar**: la pantalla del punto y la silueta se cargan con el
  menor peso posible y quedan guardadas en el teléfono para la próxima visita; si nunca se
  cargaron y no hay datos, la app lo informa y permite reintentar.
- **Sin datos al terminar la captura**: la foto difuminada espera en el teléfono hasta
  `captura.envio_pendiente_max_horas` y se envía sola al volver la conexión; si vence el plazo, se descarta con un aviso (FR-018).
- **El vecino se mueve fuera del radio durante la captura**: la captura se suspende hasta volver.
- **Segunda foto del mismo punto en el mismo día**: la app lo informa antes de abrir la cámara y
  no permite otra captura de ese punto hasta el día siguiente (FR-017).

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: El sistema MUST abrir un punto de foto concreto a partir de su código QR, y también
  a partir de la selección de un punto en el mapa.
- **FR-002**: El vecino MUST poder completar una captura sin crear cuenta ni iniciar sesión.
- **FR-003**: Cada punto de foto MUST tener un radio de validación
  (`captura.radio_validacion_m`). La captura solo se habilita si la ubicación del vecino está
  dentro de ese radio. Si la precisión del GPS es peor que el radio, la app espera hasta
  `captura.espera_gps_s` a que mejore; si sigue imprecisa
  pero el punto queda dentro del margen de error de la posición, habilita la captura y marca la
  foto como "ubicación imprecisa" para la moderación. Si el punto queda fuera incluso con el
  margen de error, la captura no se habilita.
- **FR-004**: La ubicación del vecino MUST usarse solo para validar el punto y descartarse después;
  no se guarda con la foto ni en ningún registro.
- **FR-005**: Cada captura MUST mostrar el aviso "no ingreses a la obra" antes de activar la cámara
  y mantenerlo visible mientras la cámara está activa.
- **FR-006**: La guía MUST combinar, según lo disponible: posición respecto del punto, rumbo
  (brújula), inclinación del teléfono y la silueta de la última foto aprobada del punto
  superpuesta sobre la cámara.
- **FR-007**: El sistema MUST disparar la foto automáticamente cuando la imagen esté alineada
  dentro de las tolerancias del punto y se mantenga estable durante un instante breve.
- **FR-008**: Si la brújula no existe o el vecino no da el permiso de orientación, la guía MUST
  funcionar solo con la silueta (más la inclinación si está disponible), con disparo automático.
- **FR-009**: Si después de `captura.disparo_manual_tras_s` con la cámara activa la imagen no se
  alinea, el sistema MUST ofrecer un botón de disparo manual. La foto queda marcada como "captura
  manual" y la moderación la revisa con más cuidado. Antes de ese plazo solo existe el disparo
  automático.
- **FR-010**: Si el punto no tiene foto aprobada, la guía MUST usar el rumbo y la inclinación de
  referencia del punto, sin silueta.
- **FR-011**: La captura MUST funcionar con la cámara y los sensores estándar del teléfono, sin
  depender de funciones de realidad aumentada del navegador.
- **FR-012**: La foto capturada MUST pasar al proceso de difuminado (especificación 002) antes de
  cualquier subida; nunca se sube la foto original.
- **FR-013**: Antes de pedir los permisos de cámara, ubicación u orientación, la app MUST
  explicar en una frase sencilla para qué se usa cada uno.
- **FR-014**: Todos los textos que ve el vecino (aviso, guía, errores, explicaciones de permisos)
  MUST existir en español e inglés en el catálogo de mensajes (principio IX).
- **FR-015**: Las indicaciones de la guía MUST darse con al menos dos canales (visual más texto, y
  vibración o sonido cuando estén disponibles), para que no dependan solo de la vista
  (WCAG 2.2 AA).
- **FR-016**: Cada captura MUST registrar el modo de guía usado (completa, solo silueta, sin
  silueta o manual) para la moderación y para medir la calidad.
- **FR-017**: El sistema MUST aceptar una sola captura por teléfono, punto y día
  (`captura.fotos_por_telefono_punto_dia`, que es solo código y vale 1). Si el piloto pide más,
  se revisa junto con la unicidad de data-model.md `capturas`. El control usa un identificador anónimo del teléfono que rota (no se guarda ningún dato que
  identifique al vecino). Si el vecino ya fotografió ese punto hoy, la app se lo dice antes de
  abrir la cámara y lo invita a volver mañana o a fotografiar otro punto.
- **FR-018**: Si no hay conexión al terminar la captura, la foto ya difuminada (nunca la
  original) MUST quedar guardada en el teléfono y enviarse sola cuando vuelva la conexión, hasta
  `captura.envio_pendiente_max_horas` después de tomada. Pasado ese plazo se descarta y el vecino ve un aviso. El vecino
  puede ver y borrar las fotos pendientes de envío.
- **FR-019**: Antes de la primera captura en un teléfono, la app MUST mostrar un aviso de
  privacidad breve, en español e inglés, que explique qué se guarda y qué no (la ubicación no se
  guarda en el servidor; si no hay señal, espera en el teléfono junto con la foto, como mucho
  `captura.envio_pendiente_max_horas`, y se borra al enviarse, al vencer o si el vecino borra la
  foto pendiente; caras y placas se difuminan en el teléfono; un identificador anónimo que rota
  controla el límite diario), con enlace a la política completa (Ley 29733). Sin aceptar el aviso, la
  cámara no se abre. El aviso se vuelve a mostrar si su contenido cambia.

### Key Entities

- **Obra**: obra pública con su nombre, su ubicación y su estado (activa o cerrada).
- **Punto de foto**: lugar fijo desde donde se fotografía una obra. Tiene ubicación, radio de
  validación (`captura.radio_validacion_m`), rumbo e inclinación de referencia, estado (activo o inactivo), su
  código QR y la última foto aprobada, que sirve de silueta.
- **Captura**: foto tomada desde un punto, todavía sin difuminar. Guarda el punto, el momento, el
  modo de guía, si fue manual, si la ubicación fue imprecisa y el identificador anónimo rotativo
  que aplica el límite diario.
  No guarda la ubicación del vecino ni datos que lo identifiquen.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: El 90% de los vecinos que llegan al punto con un teléfono con brújula completa la
  captura en menos de 60 segundos desde que se abre la cámara.
- **SC-002**: El 80% de los vecinos en modo solo silueta completa la captura en menos de 90
  segundos.
- **SC-003**: El 90% de las fotos con disparo automático queda dentro de la tolerancia de rumbo y
  encuadre respecto de la foto de referencia, según la revisión de moderación.
- **SC-004**: El 100% de las capturas muestra el aviso "no ingreses a la obra".
- **SC-005**: Con datos móviles en un Android de gama media, la pantalla del punto con su silueta
  está lista para usar en menos de 5 segundos después de escanear el QR.
- **SC-006**: Ninguna foto ni registro guardado contiene la ubicación del vecino (verificado con
  una auditoría de los datos guardados).

## Assumptions

- Los números de comportamiento se citan por su clave del catálogo de parámetros (principio
  XIII). El valor por defecto, el rango y el nivel que puede cambiar cada clave están en el
  inventario de la especificación 009. Los ejemplos de los escenarios usan los valores por
  defecto.
- Cada punto tiene su propio QR impreso en un cartel en sitio; el QR lleva a la app abierta en ese
  punto.
- Tolerancias: rumbo `captura.tolerancia_rumbo_grados`, inclinación
  `captura.tolerancia_inclinacion_grados` y coincidencia con la silueta suficiente para
  que el encuadre sea comparable. Se ajustarán con las pruebas en campo.
- El time-lapse (007) y la moderación (004) usan el modo de guía registrado.
- El difuminado, los reintentos cuando fallan los modelos y la cuarentena son parte de la
  especificación 002. La espera por falta de conexión (`captura.envio_pendiente_max_horas`) es
  parte de esta (FR-018).
- La opinión posterior a la foto es parte de la especificación 003.
- Los puntos y sus valores de referencia los crea la municipalidad (004) o vienen de propuestas
  aprobadas (005).
