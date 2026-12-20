# Feature Specification: Difuminado en el teléfono

**Feature Branch**: `002-difuminado-telefono`

**Created**: 2026-12-14

**Status**: Draft

**Input**: User description: "002 · Difuminado en el teléfono. Antes de subir una foto, el teléfono detecta caras y placas y las cubre con pixelado grueso y desenfoque, con un margen de 25% (`difuminado.margen_pct`). La detección corre en un Web Worker, sobre mosaicos con traslape, para encontrar caras y placas lejanas. El vecino ve la foto protegida y puede tocar zonas para difuminarlas también. La imagen se vuelve a codificar sin EXIF. Si los modelos no cargan o fallan, la foto no se sube y queda guardada para reintentar. Los modelos se sirven desde nuestro dominio y se verifican por hash. En el servidor, cada foto entra en cuarentena y se vuelve a revisar con los mismos detectores. Metas en un set de 200 fotos de calle: 98% de caras de más de 20 px, 95% de placas legibles, menos de 4 s en un Android de gama media."

## Clarifications

### Session 2026-12-14

- Q: Si el difuminado falla, ¿cuánto tiempo puede quedar la foto sin difuminar guardada en el
  teléfono antes de borrarse? → A: Hasta 24 horas (`difuminado.pendiente_max_horas`), en el espacio privado de la app (nunca en la
  galería). Después se borra sola y el vecino ve un aviso.
- Q: Si la revisión del servidor encuentra una cara o una placa sin cubrir, ¿qué hace con la
  foto? → A: La difumina en el momento, antes de guardarla; guarda solo la versión corregida y
  la marca como "corregida en servidor" para la moderación.
- Q: ¿Con qué tamaño máximo se envía cada foto? → A: Lado mayor de 2048 píxeles (unos 500 KB (`difuminado.peso_objetivo_kb`)).
  La detección usa la foto completa de la cámara y la reducción se hace después de difuminar.
- Q: ¿Qué pasa si no hay un detector de placas que cumpla la meta antes del hackathon? → A: No se
  entrena un detector propio antes del hackathon. Se evalúan dos detectores ya publicados con
  licencia compatible, verificando la licencia del código y de los pesos. Si ninguno alcanza la
  meta de placas en el conjunto de evaluación, se usa el mejor detector de placas con licencia
  compatible aunque esté por debajo de la meta, la pantalla lo dice antes de capturar y en la
  revisión, cada foto registra la versión del detector, la moderación revisa las placas y el
  resultado medido se publica tal cual en la documentación (FR-018). Así el teléfono sigue
  difuminando placas y se cumple el principio I. El modo "solo caras" queda solo para el caso en
  que ningún detector de placas se pueda usar (por licencia, integridad o tiempo), y ese caso
  necesita una enmienda del principio I con su ADR.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - La foto sale del teléfono ya protegida (Priority: P1)

Justo después de la captura (especificación 001), el teléfono busca caras y placas de vehículos
en la foto, incluso las pequeñas o lejanas, y las cubre con un pixelado grueso más un desenfoque
que abarca un 25% (`difuminado.margen_pct`) más que la zona detectada. El vecino ve la foto ya protegida y la envía. La
foto que sale del teléfono no tiene metadatos (ni ubicación, ni modelo del teléfono, ni hora
original de la cámara).

**Why this priority**: Es el principio I de la constitución: ninguna cara ni placa sale del
teléfono sin difuminar. Sin esto, la captura no puede publicarse.

**Independent Test**: Con fotos de demostración que tienen caras y placas a distintas
distancias, se procesa cada foto en un Android de gama media y se verifica que todas las caras y
placas quedaron cubiertas, que el archivo enviado no tiene metadatos y que el tiempo está dentro
de la meta.

**Acceptance Scenarios**:

1. **Given** una foto recién capturada con dos caras y una placa, **When** termina el
   procesamiento, **Then** las tres zonas aparecen cubiertas con pixelado y desenfoque, con un
   margen del 25% (`difuminado.margen_pct`) alrededor de cada una.
2. **Given** una persona lejana con la cara de unos 25 píxeles, **When** se procesa la foto,
   **Then** esa cara también queda cubierta.
3. **Given** la foto protegida, **When** se prepara el archivo para enviar, **Then** el archivo
   no contiene metadatos de ningún tipo.
4. **Given** el procesamiento en curso, **When** el vecino mira la pantalla, **Then** ve un
   indicador de progreso y la app sigue respondiendo.

---

### User Story 2 - El vecino difumina zonas extra (Priority: P2)

El vecino revisa la foto protegida y ve algo que el teléfono no cubrió: un número de casa, una
persona de espaldas, un cartel con un nombre. Toca esa zona y la app la difumina igual que las
demás. Puede deshacer sus propios toques, pero no puede quitar el difuminado automático.

**Why this priority**: Ningún detector es perfecto. Dejar que el vecino agregue zonas reduce el
riesgo sin frenar la participación.

**Independent Test**: En una foto procesada, el probador toca tres zonas, deshace una y envía. Se
verifica que las dos zonas restantes y todas las automáticas están difuminadas en el archivo
enviado.

**Acceptance Scenarios**:

1. **Given** la foto protegida en pantalla, **When** el vecino toca una zona, **Then** esa zona
   queda difuminada con el mismo tratamiento que las automáticas.
2. **Given** una zona agregada por el vecino, **When** toca "deshacer", **Then** se quita solo
   esa zona; las automáticas no se pueden quitar.

---

### User Story 3 - Si el difuminado falla, la foto no se sube (Priority: P1)

Al vecino se le cae la conexión antes de descargar los detectores, o el teléfono no tiene memoria
suficiente para ejecutarlos. La app no sube la foto: se lo explica, la guarda en el teléfono sin
enviarla y reintenta el difuminado más tarde.

**Why this priority**: Comparte la prioridad P1 con la historia 1 porque es la otra mitad del
principio I: si el difuminado falla, la foto no se sube.

**Independent Test**: Se bloquea la descarga de los detectores, o se corrompe un detector para
que no pase la verificación de integridad, y se confirma que la foto no sale del teléfono y queda
pendiente.

**Acceptance Scenarios**:

1. **Given** los detectores no se pudieron descargar, **When** el vecino termina la captura,
   **Then** la foto no se envía, queda guardada en el teléfono y la app explica que se procesará
   cuando sea posible.
2. **Given** un detector descargado que no pasa la verificación de integridad, **When** la app
   intenta usarlo, **Then** lo descarta, no procesa ni envía la foto y lo registra como error.
3. **Given** una foto pendiente, **When** los detectores vuelven a estar disponibles,
   **Then** la app la difumina, se la muestra al vecino y la envía al confirmarla.

---

### User Story 4 - Segunda revisión en el servidor (Priority: P2)

Cada foto que llega entra en cuarentena: no se publica ni la ve nadie fuera de la moderación. El
servidor la vuelve a revisar con los mismos detectores. Si encuentra una cara o una placa sin
cubrir, la difumina en ese momento, antes de guardarla, y la marca como "corregida en servidor".
Después pasa a la moderación humana (especificación 004).

**Why this priority**: Es la segunda barrera que exige la constitución (principio I) contra un
teléfono modificado o un fallo del detector.

**Independent Test**: Se envía al servidor una foto con una cara sin difuminar y se verifica que
lo único guardado es la versión con esa cara difuminada, marcada como "corregida en servidor" y
en cuarentena.

**Acceptance Scenarios**:

1. **Given** una foto recibida, **When** entra al servidor, **Then** queda en cuarentena y no es
   visible fuera de la moderación.
2. **Given** la revisión del servidor encuentra una cara sin cubrir, **When** termina,
   **Then** el servidor difumina esa cara antes de guardar la foto, guarda solo la versión
   corregida y la marca como "corregida en servidor" para la moderación.
3. **Given** una foto que llega con metadatos, **When** el servidor la recibe, **Then** se
   eliminan los metadatos antes de guardarla.

---

### Edge Cases

- **Foto sin caras ni placas**: se envía igual, sin zonas difuminadas, y se le quitan los
  metadatos.
- **Muchas personas (feria, paradero lleno)**: se cubren todas; si el procesamiento supera el
  doble de la meta de tiempo, el vecino ve un aviso de que está tardando, pero la foto nunca sale
  sin terminar.
- **Detección dudosa** (una cara de perfil o tapada a medias): ante la duda se difumina.
- **Zonas difuminadas que se superponen**: se combinan en una sola zona más grande.
- **El vecino cierra la app durante el procesamiento**: la foto queda pendiente en el teléfono,
  sin enviar, y se reintenta al volver a abrir la app.
- **Se cumple `difuminado.pendiente_max_horas` sin poder difuminar**: la foto pendiente se borra sola y el vecino ve un
  aviso la próxima vez que abre la app (FR-007).
- **Teléfono sin memoria o navegador sin soporte para ejecutar los detectores**: la foto no se
  sube; la app lo explica y la guarda como pendiente.
- **El vecino toca toda la imagen**: se permite; la moderación decide si la foto sirve.
- **Detector desactualizado**: el teléfono usa solo la versión que el servidor indica como
  vigente y que pasa la verificación de integridad.
- **Ningún detector de placas alcanza la meta**: se usa el mejor con licencia compatible, la
  pantalla lo avisa antes de capturar y en la revisión, y la moderación revisa las placas
  (FR-018).
- **Ningún detector de placas se puede usar** (por licencia, integridad o tiempo): no se activa
  nada por cuenta propia. Un modo "solo caras" necesitaría antes una enmienda del principio I con
  su ADR.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Antes de cualquier envío, el teléfono MUST detectar caras y placas de vehículos en
  la foto, incluidas las pequeñas y lejanas.
- **FR-002**: Cada zona detectada MUST cubrirse con pixelado grueso más desenfoque, sobre un área
  mayor que la zona detectada en `difuminado.margen_pct`, de forma que no se pueda revertir a partir del archivo
  enviado.
- **FR-003**: Para encontrar caras y placas lejanas, el análisis MUST revisar la foto por partes
  que se superponen, además de la foto completa.
- **FR-004**: El procesamiento MUST hacerse sin congelar la pantalla, con un indicador de
  progreso.
- **FR-005**: El vecino MUST ver la foto protegida antes de enviarla y poder tocar zonas para
  difuminarlas con el mismo tratamiento. Puede deshacer sus propias zonas, pero no las
  automáticas.
- **FR-006**: El archivo enviado MUST generarse de nuevo a partir de la imagen protegida, sin
  ningún metadato, con el lado mayor de `difuminado.lado_max_px` como máximo y un peso de
  alrededor de `difuminado.peso_objetivo_kb`.
- **FR-007**: Si los detectores no se descargan, no pasan la verificación de integridad o fallan
  al ejecutarse, la foto MUST NOT enviarse. Queda guardada como pendiente en el espacio privado
  de la app (nunca en la galería del teléfono) y la app reintenta el difuminado cuando sea
  posible. Si al cumplir `difuminado.pendiente_max_horas` desde la captura sigue sin difuminar, se borra sola y el vecino ve un
  aviso.
- **FR-008**: Los detectores MUST descargarse solo desde el dominio propio del servicio, y el
  teléfono MUST verificar su integridad contra una huella publicada antes de usarlos.
- **FR-009**: Cada foto recibida MUST entrar en cuarentena: no se publica ni es visible fuera de
  la moderación hasta que pase la revisión del servidor y la aprobación humana.
- **FR-010**: El servidor MUST volver a revisar cada foto con los mismos detectores antes de
  guardarla. Si encuentra una cara o una placa sin cubrir, la difumina con el mismo tratamiento
  (pixelado, desenfoque y margen de `difuminado.margen_pct`), guarda solo la versión corregida y la marca como
  "corregida en servidor" para que la moderación la revise con más cuidado. La versión recibida
  sin corregir se descarta y no se guarda en ningún lugar.
- **FR-011**: El servidor MUST eliminar cualquier metadato que llegue en una foto antes de
  guardarla.
- **FR-012**: La foto original sin difuminar MUST NOT salir nunca del teléfono, ni guardarse en
  el servidor.
- **FR-013**: Todos los textos que ve el vecino (progreso, errores, foto pendiente, instrucciones
  para difuminar más zonas) MUST existir en español e inglés en el catálogo de mensajes
  (principio IX).
- **FR-014**: El difuminado MUST medirse con un conjunto de evaluación de 200 fotos de calle de
  demostración, con un resultado reproducible por versión de los detectores.
- **FR-015**: Las pruebas automáticas del difuminado MUST escribirse antes de implementarlo
  (principio VIII).
- **FR-016**: Cada foto MUST registrar qué versión de los detectores la procesó en el teléfono y
  en el servidor, y cuántas zonas se cubrieron (automáticas y agregadas por el vecino), sin
  guardar imágenes de esas zonas.
- **FR-017**: La detección MUST hacerse sobre la foto completa que entrega la cámara; la
  reducción a `difuminado.lado_max_px` se hace después de difuminar, para no perder caras ni placas lejanas.
- **FR-018**: Si ningún detector de placas con licencia compatible alcanza SC-002 en el conjunto
  de evaluación, el sistema MUST usar el mejor de ellos aunque esté por debajo de la meta, y la
  pantalla MUST decirlo antes de capturar y en la revisión de la foto ("Esta versión puede no detectar todas las placas. Toca las que veas para cubrirlas."). Cada foto MUST
  registrar la versión del detector que la procesó y quedar marcada para que la moderación revise
  las placas. El resultado medido MUST publicarse tal cual en la documentación del proyecto. Que
  el detector esté por debajo de la meta lo decide la versión vigente de los detectores, nunca el
  teléfono del vecino.

### Key Entities

- **Detector**: modelo que encuentra caras o placas. Tiene un tipo (caras o placas), una versión,
  una huella de integridad y un estado (vigente o retirado).
- **Foto pendiente**: foto capturada que todavía no se pudo difuminar o enviar. Vive solo en el
  espacio privado de la app en el teléfono, con su punto, el momento de la captura y el número de
  intentos. Se borra sola al cumplir `difuminado.pendiente_max_horas` desde la captura.
- **Foto en cuarentena**: foto recibida por el servidor, ya sin metadatos y ya corregida si hizo
  falta, con el resultado de la revisión del servidor (incluida la marca "corregida en
  servidor"), las versiones de los detectores y el conteo de zonas. Pasa a moderación (004).
- **Conjunto de evaluación**: 200 fotos de calle de demostración con caras y placas marcadas a
  mano, para medir cada versión de los detectores.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: En el conjunto de evaluación de 200 fotos, se difumina al menos el 98% de las caras
  de más de 20 píxeles de alto.
- **SC-002**: En el mismo conjunto, se difumina al menos el 95% de las placas legibles. Si
  ningún detector con licencia compatible la alcanza, se usa el mejor con el aviso de FR-018, su
  resultado medido se publica tal cual y alcanzar el 95% queda como meta del piloto.
- **SC-003**: En un Android de gama media, el difuminado de una foto termina en menos de 4
  segundos en el 90% de los casos.
- **SC-004**: El 100% de las fotos que salen del teléfono no tiene metadatos (verificado con una
  auditoría de los archivos recibidos).
- **SC-005**: El 0% de las fotos llega al servidor si el difuminado falló en el teléfono
  (verificado con pruebas de fallo forzado).
- **SC-006**: El 100% de las fotos pasa por la cuarentena y la revisión del servidor antes de
  poder publicarse.
- **SC-007**: El 95% de las fotos enviadas pesa 700 KB o menos.

## Assumptions

- Los números de comportamiento se citan por su clave del catálogo de parámetros (principio
  XIII). El valor por defecto, el rango y el nivel que puede cambiar cada clave están en el
  inventario de la especificación 009. Los ejemplos de los escenarios usan los valores por
  defecto.
- Las metas de detección se miden contra caras y placas marcadas a mano en el conjunto de
  evaluación. Una placa "legible" es una que una persona puede leer en la foto original.
- El conjunto de evaluación usa solo fotos de demostración con permiso de uso, sin personas
  identificables fuera del equipo del proyecto (principio X).
- "Android de gama media" se define en el plan con un modelo de referencia concreto.
- La revisión del servidor usa los mismos detectores que el teléfono, en su versión vigente.
- Antes del conjunto de 200 fotos se mide LPD-YuNet con una muestra de 20 a 30 fotos de
  evaluación con placas peruanas, para saber pronto dónde estamos.
- La espera por falta de conexión después de difuminar es parte de la especificación 001
  (FR-018: hasta `captura.envio_pendiente_max_horas`).
- La moderación humana, la aprobación y el rechazo son parte de la especificación 004.
- No se entrena un detector de placas antes del hackathon. Entrenar uno para placas peruanas
  queda para el piloto si los detectores publicados no alcanzan la meta.
- Detalles técnicos dados en la descripción (procesamiento en segundo plano, análisis por partes
  superpuestas, verificación de integridad por huella) se tratan como restricciones de diseño
  para el plan.
