# Feature Specification: Opinión de 10 segundos

**Feature Branch**: `003-opinion-rapida`

**Created**: 2026-12-14

**Status**: Draft

**Input**: User description: "003 · Opinión de 10 segundos. Después de la foto, el vecino puede opinar en 10 segundos: una escala de 1 a 5 sobre la obra, temas configurables por municipalidad y un comentario opcional. Una opinión por dispositivo, punto y semana, controlada con un hash que rota cada semana. El comentario pasa por un filtro de nombres, DNI y teléfonos y luego por moderación. Los resultados se publican solo con 10 o más opiniones. Si en un día llegan muchas opiniones iguales desde pocos dispositivos, el panel lo advierte y no las mezcla con el resto. Opcional, si alcanza en el MVP: el vecino adopta el punto y recibe un recordatorio por correo cada dos semanas; el correo se guarda cifrado y aparte de las opiniones."

## Clarifications

### Session 2026-12-14

- Q: Para detectar opiniones coordinadas, ¿qué dato se usa para saber que varias opiniones vienen
  del mismo origen? → A: Una huella de la red de conexión cifrada con una clave que cambia cada
  día y que se borra a las 48 horas (`opinion.huella_red_horas`), combinada con el identificador semanal para contar teléfonos
  distintos detrás de una misma red. La dirección de red en claro no se guarda ni aparece en
  registros. Solo sirve para advertir en el panel: nunca bloquea ni borra opiniones. El umbral
  tolera redes compartidas (datos móviles, el WiFi de un colegio o de una reunión vecinal). Se
  menciona en el aviso de privacidad.
- Q: ¿Sobre qué periodo se cuentan las 10 opiniones necesarias para publicar el resultado de un
  punto? → A: Las últimas 4 semanas (`opinion.ventana_semanas`), en ventana móvil. La tendencia semanal muestra solo las
  semanas con 10 o más opiniones. Junto a la cifra se muestra su base ("N opiniones en las últimas
  4 semanas (`opinion.ventana_semanas`)"). El resultado de la obra suma todos sus puntos en la misma ventana y con la misma
  regla de 10, aunque ningún punto llegue a 10 por su cuenta.
- Q: Cuando un funcionario aprueba un comentario, ¿quién puede leerlo? → A: Solo la
  municipalidad, en el panel. La página pública muestra cifras, temas y respuestas "nos dijeron,
  hicimos" (especificación 007), sin comentarios. Al redactar una respuesta "nos dijeron,
  hicimos", el funcionario puede citar un fragmento de un comentario aprobado, sin hora, sin
  calificación y sin nada que identifique a quien lo escribió.
- Q: Si un vecino ya opinó sobre un punto esta semana y vuelve a capturar ahí, ¿puede cambiar su
  opinión? → A: No. Vale la primera opinión de la semana. La foto nueva sí se acepta: solo se
  salta el paso de la opinión y la app muestra "Ya opinaste sobre este punto esta semana.
  ¡Gracias por la foto!".
- Q: ¿La adopción de puntos por correo entra en el MVP? → A: No. El MVP no pide ni guarda
  correos de vecinos. La adopción con recordatorios por correo queda para el piloto (historia 6,
  FR-015 a FR-017 y SC-009).

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Opinar en 10 segundos después de la foto (Priority: P1)

Cuando la foto ya se envió (especificaciones 001 y 002), la app ofrece una pantalla corta: "¿Cómo
va esta obra?". El vecino elige una calificación de 1 a 5, puede marcar algunos temas (por
ejemplo polvo, ruido, tránsito, seguridad) y, si quiere, escribe un comentario corto. Con dos
toques ya puede enviar. También puede saltar la opinión sin que eso afecte a su foto.

**Why this priority**: Es la señal principal del ánimo del barrio sobre la obra. Sin ella el panel
solo tiene fotos y no sabe qué preocupa a los vecinos.

**Independent Test**: Con un punto de demostración, se envía una captura, se completa la opinión
con calificación y un tema, y se mide que el envío tome menos de 10 segundos y que la opinión
quede registrada para ese punto y esa semana.

**Acceptance Scenarios**:

1. **Given** una captura recién enviada, **When** termina el envío, **Then** la app muestra la
   pantalla de opinión con la escala de 1 a 5, los temas de esa municipalidad y un campo de
   comentario opcional.
2. **Given** la pantalla de opinión, **When** el vecino elige solo una calificación y toca
   "Enviar", **Then** la opinión se registra sin temas ni comentario.
3. **Given** la pantalla de opinión, **When** el vecino toca "Ahora no", **Then** la app vuelve al
   inicio y la foto ya enviada no cambia.
4. **Given** un teléfono configurado en inglés, **When** se abre la pantalla de opinión, **Then**
   la pregunta, la escala, los temas y los botones aparecen en inglés.

---

### User Story 2 - Una opinión por teléfono, punto y semana (Priority: P1)

Para que nadie infle los resultados, cada teléfono puede dejar una sola opinión por punto y por
semana. El control usa un identificador anónimo que cambia cada semana, de modo que las opiniones
de semanas distintas no se pueden unir para seguir a una persona.

**Why this priority**: Sin este límite, unos pocos teléfonos podrían mover el resultado. Y sin la
rotación semanal, el identificador serviría para rastrear a un vecino en el tiempo (principio I).

**Independent Test**: Desde un mismo teléfono se intenta opinar dos veces sobre el mismo punto en
la misma semana; la segunda se rechaza. La semana siguiente se acepta y su identificador no
coincide con el anterior.

**Acceptance Scenarios**:

1. **Given** un teléfono que ya opinó sobre el punto esta semana, **When** vuelve a capturar en
   ese punto otro día, **Then** la foto se acepta como cualquier captura, la app salta el paso de
   la opinión y muestra "Ya opinaste sobre este punto esta semana. ¡Gracias por la foto!"
2. **Given** el mismo teléfono, **When** opina sobre otro punto de la misma obra, **Then** la
   opinión se acepta.
3. **Given** una semana nueva, **When** el teléfono opina otra vez sobre el mismo punto, **Then**
   se acepta y el identificador guardado es distinto al de la semana anterior.

---

### User Story 3 - El comentario se limpia de datos personales y se modera (Priority: P1)

El comentario es texto libre, así que puede traer el nombre de un vecino, un DNI o un número de
teléfono. Antes de guardarlo, el sistema busca esos datos y los oculta. Luego el comentario pasa
a la cola de moderación (especificación 004). Los comentarios aprobados solo los lee la
municipalidad en su panel; nunca se publican tal cual. Un funcionario puede citar un fragmento en
una respuesta "nos dijeron, hicimos", sin hora, sin calificación y sin nada que identifique a
quien lo escribió.

**Why this priority**: Publicar un DNI o un teléfono expone a una persona. Es el principio I
(privacidad primero) y lo exige la Ley 29733.

**Independent Test**: Se envían comentarios de demostración con un nombre propio, un DNI de 8
dígitos y un celular de 9 dígitos; ninguno de esos datos queda guardado ni llega a moderación tal
cual.

**Acceptance Scenarios**:

1. **Given** el comentario "Llamen al 987654321, el ingeniero Juan Pérez no responde", **When** se
   envía, **Then** se guarda como "Llamen al [dato oculto], el ingeniero [dato oculto] no
   responde".
2. **Given** un comentario con un número de 8 dígitos, **When** se envía, **Then** ese número
   queda oculto.
3. **Given** un comentario ya filtrado, **When** llega a la moderación, **Then** aparece como
   pendiente en el panel municipal.
4. **Given** un comentario aprobado, **When** alguien abre la página pública de la obra, **Then**
   no ve el comentario: solo cifras, temas y respuestas "nos dijeron, hicimos".
5. **Given** un funcionario que redacta una respuesta "nos dijeron, hicimos", **When** cita un
   fragmento de un comentario aprobado, **Then** la cita se publica sin hora, sin calificación y
   sin ningún dato de quien lo escribió.
6. **Given** que el filtro ocultó algo, **When** el vecino envía, **Then** la app le avisa "Ocultamos
   datos personales de tu comentario para proteger a las personas."

---

### User Story 4 - Resultados solo con 10 o más opiniones (Priority: P2)

Las calificaciones y los temas de un punto se muestran en la página pública y en el panel solo
cuando ese punto tiene al menos 10 opiniones en las últimas 4 semanas (`opinion.ventana_semanas`). Con menos, se muestra
"Todavía hay pocas opiniones" sin cifras. Junto a cada cifra se muestra su base, por ejemplo "14
opiniones en las últimas 4 semanas (`opinion.ventana_semanas`)". La obra completa suma las opiniones de todos sus puntos en
la misma ventana, con la misma regla.

**Why this priority**: Con pocas opiniones se podría adivinar quién opinó qué, y una cifra basada
en 2 o 3 personas engaña al lector.

**Independent Test**: Un punto de demostración con 9 opiniones no muestra cifras; al llegar a la
décima, muestra el promedio, la distribución de 1 a 5 y los temas más marcados.

**Acceptance Scenarios**:

1. **Given** un punto con 9 opiniones en las últimas 4 semanas (`opinion.ventana_semanas`), **When** alguien abre la página pública,
   **Then** ve "Todavía hay pocas opiniones" y ninguna cifra.
2. **Given** el mismo punto con 10 opiniones, **When** se abre la página, **Then** ve el promedio,
   la distribución, los temas más marcados y el texto "10 opiniones en las últimas 4 semanas (`opinion.ventana_semanas`)".
3. **Given** una obra con tres puntos y 12 opiniones en total en las últimas 4 semanas (`opinion.ventana_semanas`), pero
   ningún punto con 10, **When** se abre la página de la obra, **Then** se muestra el resultado
   de la obra completa con su base ("12 opiniones en las últimas 4 semanas (`opinion.ventana_semanas`)") y cada punto muestra
   "Todavía hay pocas opiniones".
4. **Given** un punto con 25 opiniones hace 5 semanas y 4 en las últimas 4 semanas (`opinion.ventana_semanas`), **When** se
   abre su página, **Then** ve "Todavía hay pocas opiniones": las opiniones viejas no cuentan.
5. **Given** la tendencia semanal de un punto, **When** una semana tiene menos de 10 opiniones,
   **Then** esa semana aparece sin cifra y marcada como "pocas opiniones".

---

### User Story 5 - Aviso de opiniones coordinadas (Priority: P2)

Si en un día llega a un punto un grupo grande de opiniones iguales (misma calificación y mismos
temas) desde un número muy pequeño de redes de conexión, el panel municipal muestra una
advertencia y esas opiniones se cuentan aparte. No entran en el resultado público mientras un
funcionario no las revise. La señal solo advierte: nunca bloquea ni borra opiniones, y el vecino
no ve ninguna diferencia al opinar.

**Why this priority**: Protege el resultado de campañas o de una sola persona que reinstala la
app para opinar muchas veces.

**Independent Test**: Se simulan 25 opiniones idénticas en un día desde 2 redes junto con 15
opiniones normales; el panel muestra la advertencia y el resultado público usa solo las 15.

**Acceptance Scenarios**:

1. **Given** 25 opiniones iguales en un día desde 2 redes, **When** el funcionario abre el
   panel, **Then** ve una advertencia con el número de opiniones separadas y el día.
2. **Given** ese grupo separado, **When** se calcula el resultado público, **Then** esas opiniones
   no se suman.
3. **Given** que un funcionario revisa el grupo, **When** decide reintegrarlo o mantenerlo fuera
   del resultado, **Then** su decisión queda en el registro de auditoría (especificación 004) y
   las opiniones siguen guardadas en ambos casos.
4. **Given** una reunión vecinal donde 30 teléfonos distintos opinan desde el mismo WiFi con
   calificaciones variadas, **When** se evalúan las opiniones del día, **Then** no se genera
   ninguna advertencia.
5. **Given** cualquier opinión, **When** se revisan los datos guardados y los registros del
   servicio, **Then** no aparece ninguna dirección de red en claro.

---

### User Story 6 - Adoptar un punto y recibir recordatorios (Priority: P3, fuera del MVP: piloto)

Al terminar la opinión, el vecino puede "adoptar" el punto: deja su correo y recibe un recordatorio
cada dos semanas para volver a tomar una foto. El correo se guarda cifrado, separado de las
opiniones, y no se puede unir con ellas. Cada correo trae un enlace para dejar de adoptar el punto
y borrar el correo.

**Why this priority**: Ayuda a que los puntos sigan teniendo fotos, pero el producto funciona sin
esto. Queda para el piloto: el MVP no pide ni guarda correos de vecinos.

**Independent Test**: Se adopta un punto con un correo de demostración, se avanza el reloj dos
semanas y llega un recordatorio en el idioma elegido; al tocar el enlace de baja, el correo
desaparece del sistema.

**Acceptance Scenarios**:

1. **Given** la pantalla final de la opinión, **When** el vecino escribe su correo y toca "Adoptar
   este punto", **Then** recibe un correo de confirmación y el punto queda adoptado solo después
   de confirmarlo.
2. **Given** un punto adoptado, **When** pasan dos semanas, **Then** llega un recordatorio con el
   nombre del punto y un enlace para capturar.
3. **Given** un recordatorio, **When** el vecino toca "Dejar de adoptar", **Then** el correo se
   borra y no llegan más recordatorios.
4. **Given** la base de opiniones, **When** se revisa, **Then** no contiene ningún correo ni
   ningún dato que permita unir una opinión con un correo.

---

### Edge Cases

- El vecino cierra la app en la pantalla de opinión: no se registra nada y la foto ya enviada no
  se afecta.
- Sin conexión al enviar la opinión: se guarda en el teléfono junto con la captura pendiente y se
  envía cuando vuelva la conexión, con el mismo plazo `captura.envio_pendiente_max_horas` de la especificación 001.
- La semana cambia entre la captura y el envío de la opinión: cuenta la semana del momento de la
  captura.
- El vecino borra los datos de la app y vuelve a opinar: el sistema lo trata como un teléfono
  nuevo; la detección de opiniones coordinadas cubre el abuso repetido.
- Un comentario solo con datos personales queda vacío después del filtro: se guarda la opinión
  sin comentario.
- El filtro oculta una palabra que no era un nombre (por ejemplo, el nombre de una calle): se
  acepta como costo de la privacidad; la moderación puede ver que hubo ocultamiento, nunca el
  dato original.
- Una municipalidad cambia su lista de temas: las opiniones antiguas conservan sus temas; un tema
  retirado deja de ofrecerse pero se sigue contando en el histórico.
- Un punto baja de `opinion.minimo_publicar` opiniones en la ventana por opiniones separadas como
  coordinadas: vuelve a
  mostrar "Todavía hay pocas opiniones".
- Muchos vecinos opinan desde una red compartida (datos móviles con la misma salida, el WiFi de un
  colegio o de una reunión): el sistema cuenta los teléfonos distintos detrás de esa red y solo
  advierte si las opiniones son iguales y vienen de pocos teléfonos.
- Una opinión llega sin huella de red (por ejemplo, enviada después de estar sin conexión y
  pasado `opinion.huella_red_horas` de la clave del día): se cuenta normal y no participa en la detección.
- El correo de adopción no se confirma en 7 días: se borra solo (piloto).

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Después de un envío correcto de captura, la app MUST ofrecer la pantalla de opinión
  para el mismo punto. Una opinión solo puede existir asociada a una captura enviada.
- **FR-002**: La opinión MUST tener una calificación obligatoria de 1 a 5 sobre la obra, entre 0 y
  `opinion.temas_max_por_opinion` temas elegidos de la lista de la municipalidad y un comentario
  opcional de hasta `opinion.comentario_max_caracteres` caracteres. Junto al campo de comentario MUST decirse que solo lo lee la municipalidad.
- **FR-003**: Con solo la calificación elegida, el vecino MUST poder enviar con un toque más. La
  pantalla MUST poder completarse en 10 segundos o menos.
- **FR-004**: El vecino MUST poder saltar la opinión sin afectar la captura.
- **FR-005**: Cada municipalidad MUST poder configurar su lista de temas (hasta `opinion.temas_max_activos` activos), cada
  uno con su texto en español y en inglés. Sin configuración, se usa una lista base de
  demostración.
- **FR-006**: El sistema MUST aceptar una sola opinión por teléfono, punto y semana. El control
  MUST usar un identificador anónimo derivado del teléfono, el punto y una clave de la semana; la
  clave cambia cada semana y la de semanas pasadas se descarta, para que no se puedan unir
  opiniones de semanas distintas.
- **FR-007**: El sistema MUST NOT guardar con la opinión ningún dato que identifique al teléfono de
  forma permanente.
- **FR-008**: Antes de guardar un comentario, el sistema MUST ocultar nombres de personas, números
  de DNI y números de teléfono, reemplazándolos por "[dato oculto]". El texto original MUST NOT
  guardarse.
- **FR-009**: Cada comentario filtrado MUST entrar en la cola de moderación como pendiente
  (especificación 004). Los comentarios, aprobados o no, MUST ser visibles solo para la
  municipalidad dueña de la obra y MUST NOT publicarse en la página pública ni en la interfaz de
  datos.
- **FR-010**: Los resultados de un punto (promedio, distribución de 1 a 5 y temas más marcados)
  MUST calcularse sobre las opiniones válidas de las últimas `opinion.ventana_semanas` semanas, en
  ventana móvil, y MUST publicarse solo si son `opinion.minimo_publicar` o más. Junto a cada cifra
  MUST mostrarse su base ("N opiniones en las últimas 4 semanas", con los valores vigentes).
- **FR-011**: El sistema MUST detectar, por punto y por día, grupos de opiniones iguales (misma
  calificación y mismos temas) que vienen de pocas redes de conexión y de pocos teléfonos
  distintos (`opinion.coordinadas_min_iguales`, `opinion.coordinadas_max_redes` y
  `opinion.coordinadas_max_telefonos`), MUST dejarlas fuera del resultado público y MUST mostrar una advertencia en el panel
  municipal. La detección MUST NOT bloquear, rechazar ni borrar opiniones, ni cambiar lo que ve
  el vecino.
- **FR-012**: Un funcionario MUST poder reintegrar un grupo separado al resultado o mantenerlo
  fuera. En ambos casos las opiniones se conservan. Cada decisión MUST quedar en el registro de
  auditoría.
- **FR-013**: Todos los textos que ve el vecino (pregunta, escala, temas, botones, avisos de límite
  y de filtro) MUST existir en español e inglés en el catálogo de mensajes
  (principio IX). Los temas MUST mostrarse en el idioma activo.
- **FR-014**: La escala de 1 a 5 MUST ser accesible: cada valor tiene una etiqueta de texto (por
  ejemplo, "1 · Muy mal" a "5 · Muy bien"), se puede usar con lector de pantalla y no depende solo
  del color.
- **FR-015**: *(Fuera del MVP: piloto)* El vecino MUST poder adoptar un punto con su correo, con
  confirmación por correo antes de activar los recordatorios.
- **FR-016**: *(Fuera del MVP: piloto)* Un punto adoptado MUST generar un recordatorio cada 14 días,
  en el idioma que el vecino usaba al adoptar, con un enlace para dejar de adoptar que borra el
  correo de inmediato.
- **FR-017**: *(Fuera del MVP: piloto)* El correo MUST guardarse cifrado, en un almacén separado de
  las opiniones, sin ningún vínculo con la opinión o con el identificador semanal.
- **FR-018**: Las pruebas automáticas del límite de una opinión por semana y del filtro de datos
  personales MUST escribirse antes de implementarlos (principio VIII).
- **FR-019**: Para la detección, el sistema MUST guardar solo una huella de la red de conexión
  cifrada con una clave que cambia cada día. La huella MUST borrarse al cumplir
  `opinion.huella_red_horas` y la clave del día MUST descartarse al mismo tiempo. La dirección de red en claro MUST NOT guardarse ni
  aparecer en ningún registro del servicio.
- **FR-020**: La detección MUST combinar la huella de red con el identificador semanal para contar
  cuántos teléfonos distintos hay detrás de cada red, y su umbral MUST tolerar redes compartidas:
  muchos teléfonos distintos con opiniones variadas desde una misma red no generan advertencia.
- **FR-021**: El aviso de privacidad (especificación 001, FR-019) MUST explicar, en español y en
  inglés, que se usa una huella temporal de la red para detectar opiniones coordinadas, que se
  borra al cumplir `opinion.huella_red_horas` y que nunca bloquea opiniones.
- **FR-022**: El resultado de una obra MUST sumar las opiniones válidas de todos sus puntos en la
  misma ventana (`opinion.ventana_semanas`) y MUST publicarse si la suma llega a
  `opinion.minimo_publicar`, aunque ningún punto llegue por su cuenta.
- **FR-023**: La tendencia semanal (de un punto o de la obra) MUST mostrar cifra solo para las
  semanas con `opinion.minimo_publicar` o más opiniones válidas; las demás aparecen marcadas como "pocas opiniones".
- **FR-024**: Al redactar una respuesta "nos dijeron, hicimos", un funcionario MUST poder citar un
  fragmento de un comentario aprobado. La cita publicada MUST NOT llevar hora, calificación,
  identificador ni ningún otro dato de la opinión de origen; solo el texto citado.
- **FR-025**: Si el teléfono ya opinó sobre el punto en la semana, la opinión MUST NOT poder
  cambiarse ni reemplazarse: vale la primera. Una captura nueva en ese punto MUST aceptarse
  igual (con los límites de la especificación 001); la app salta el paso de la opinión y muestra
  "Ya opinaste sobre este punto esta semana. ¡Gracias por la foto!".

### Key Entities

- **Opinión**: calificación de 1 a 5, temas elegidos, comentario filtrado opcional, punto, obra,
  semana de la captura, identificador semanal anónimo y estado (válida o separada por
  coordinación).
- **Tema**: etiqueta configurable por municipalidad, con texto en español y en inglés, orden y
  estado (activo o retirado).
- **Comentario en moderación**: texto ya filtrado, marca de si hubo ocultamiento y estado
  (pendiente, aprobado o rechazado). Solo lo ve la municipalidad; lo gestiona la especificación
  004.
- **Cita**: fragmento de un comentario aprobado que un funcionario incluye en una respuesta "nos
  dijeron, hicimos". Se publica solo como texto, sin vínculo visible con la opinión de origen.
- **Grupo sospechoso**: conjunto de opiniones iguales del mismo punto y día que vienen de pocas
  redes y pocos teléfonos, con su conteo, su estado (separado, reintegrado o mantenido fuera) y
  quién lo decidió. Nunca implica borrar opiniones.
- **Huella de red**: valor cifrado con la clave del día que solo permite saber si dos opiniones
  del mismo día llegaron por la misma red. Vive `opinion.huella_red_horas` y no permite
  recuperar la dirección.
- **Adopción** *(piloto)*: punto adoptado, correo cifrado, idioma, estado (por confirmar o
  activa) y fecha del próximo recordatorio. No se relaciona con ninguna opinión.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: El 90% de los vecinos que opinan lo hacen en 10 segundos o menos, medido desde que
  aparece la pantalla hasta el envío.
- **SC-002**: Al menos el 40% de las capturas enviadas en el piloto de demostración van seguidas de
  una opinión.
- **SC-003**: El 0% de los intentos de una segunda opinión desde el mismo teléfono, punto y semana
  se acepta (verificado con pruebas automáticas).
- **SC-004**: En un conjunto de 200 comentarios de demostración con datos personales sembrados, el
  filtro oculta al menos el 99% de los DNI y teléfonos y al menos el 90% de los nombres de
  personas.
- **SC-005**: Ningún resultado de un punto o de una obra se muestra con menos de 10 opiniones
  válidas (verificado con pruebas automáticas).
- **SC-006**: En simulaciones de opiniones coordinadas, al menos el 95% de los grupos se separan
  del resultado público el mismo día.
- **SC-007**: En simulaciones de redes compartidas legítimas (reunión vecinal, colegio, datos
  móviles), menos del 5% de los días generan una advertencia falsa.
- **SC-008**: Una auditoría de los datos y registros del servicio no encuentra ninguna dirección
  de red en claro ni ninguna huella de red más vieja que `opinion.huella_red_horas`.
- **SC-009**: *(Piloto)* El 100% de las bajas de adopción borra el correo en menos de 1 minuto.

## Assumptions

- Los números de comportamiento se citan por su clave del catálogo de parámetros (principio
  XIII). El valor por defecto, el rango y el nivel que puede cambiar cada clave están en el
  inventario de la especificación 009. Los ejemplos de los escenarios usan los valores por
  defecto.
- La semana va de lunes a domingo en la zona horaria del perfil de país (especificación 009,
  FR-015). En Perú es America/Lima (UTC−5).
- La lista base de temas de demostración es: polvo, ruido, tránsito, seguridad, limpieza, horario
  de trabajo, avance y accesibilidad.
- Umbral de la detección: `opinion.coordinadas_min_iguales` o más opiniones iguales en un punto y
  un día, que llegan desde `opinion.coordinadas_max_redes` redes o menos y desde
  `opinion.coordinadas_max_telefonos` teléfonos distintos o menos (contados por identificador
  semanal). Los valores por defecto se ajustan en el plan con datos de prueba que incluyan redes
  compartidas.
- El filtro de datos personales no necesita ser perfecto: la moderación humana es la segunda
  barrera.
- El registro de auditoría, la cola de moderación y el panel son parte de la especificación 004;
  la página pública es parte de la especificación 007.
- La historia 6 (adopción) queda fuera del MVP, para el piloto: FR-015 a FR-017 y SC-009 no
  bloquean la entrega. En el MVP no se pide ni se guarda ningún correo de vecinos.
- En el piloto, el envío de correos usará un servicio de correo del proveedor de nube detrás de
  un puerto, según el principio VI.
- Detalles técnicos de la descripción (identificador derivado con una clave que rota cada semana,
  cifrado del correo) se tratan como restricciones de diseño para el plan.
