# Feature Specification: Panel municipal y moderación

**Feature Branch**: `004-panel-municipal`

**Created**: 2026-12-14

**Status**: Draft

**Input**: User description: "004 · Panel municipal y moderación. Los funcionarios inician sesión con doble factor y ven por obra: preocupaciones, tendencia semanal, puntos sin fotos, fotos y comentarios por moderar, preguntas y puntos propuestos por revisar. Publican respuestas «nos dijeron, hicimos» por obra. Cada moderación y cada respuesta publicada queda en un registro de auditoría. Un funcionario solo ve los datos de su municipalidad; los roles se guardan en una tabla, no en el token."

## Clarifications

### Session 2026-12-14

- Q: ¿Qué segundo factor usan los funcionarios para iniciar sesión en el panel? → A: Un código de
  6 dígitos de una aplicación de autenticación, obligatorio, con códigos de recuperación; la
  llave de acceso del teléfono (passkey) es opcional como alternativa. Los códigos de
  recuperación se muestran una sola vez y se guardan solo como hash. Si un funcionario pierde su
  teléfono, otra persona con rol de administración de su misma municipalidad le reinicia el
  doble factor, y queda en la auditoría; nunca se reinicia solo por correo. Además, un botón
  "Entrar como funcionario de demostración" abre sin doble factor el panel de la municipalidad de
  demostración y solo de ella; la separación la garantiza row-level security y sus datos se
  reinician cada 6 horas (`demo.reinicio_horas`) con la tarea programada. Toda otra municipalidad exige doble factor
  siempre. La excepción queda en la constitución (principio II) y en el ADR 0008.
- Q: ¿En qué idioma se publican las respuestas "nos dijeron, hicimos" que escribe el funcionario?
  → A: En español, y cada municipalidad elige si publica también en inglés (activado en la
  municipalidad de demostración, desactivado por defecto en las demás). Si está activado, la IA
  propone la versión en inglés y el funcionario la aprueba antes de publicar (principio IV); la
  página en inglés la muestra con la etiqueta "Machine translation approved by the
  municipality". Si está desactivado, o la versión en inglés no fue aprobada, la página en
  inglés muestra la respuesta en español con la nota "Published in Spanish".
- Q: ¿Cuánto tiempo se conserva el registro de auditoría? → A: 5 años (`auditoria.conservacion_anios`) desde cada entrada por
  defecto, configurable por municipalidad porque las normas de archivo pueden pedir otro plazo.
  Al vencer, se borra el nombre del funcionario y se conserva la acción sin nombre. El registro
  solo admite agregar entradas: nunca se edita ni se borra antes de tiempo. Queda pendiente del
  piloto que el oficial de datos o el área legal de la municipalidad confirme el plazo.

### Session 2026-12-15

- Q: ¿Qué datos guarda la sesión de un funcionario y cuánto dura? → A: El primer despliegue mostró
  que el servicio de inicio de sesión guarda la dirección IP y el navegador de cada sesión, y que
  la sesión dura 7 días si no se configura otra cosa. La política de privacidad del panel lo
  informa (Ley 29733); la sesión vence también en el servicio de inicio de sesión, dentro del
  máximo de `panel.sesion_max_horas`; y esos datos se borran cuando la sesión se cierra o vence
  (FR-033 a FR-035; ADR 0004).

### Session 2026-12-17

- Q: ¿Qué puede hacer cada rol, y dónde se guarda ese rol? → A: Hay exactamente tres roles en
  `roles_funcionario`, consultados en cada acción, y no existe un rol `aprobador`. Lectura ve el
  panel y no actúa. Moderación modera fotos, comentarios y grupos, y guarda, publica, edita o
  retira respuestas. Administración invita, da de baja, asigna roles, configura temas y la
  municipalidad, consulta la auditoría, y además puede moderar y publicar. La sesión de
  demostración sigue el recorte de FR-025. En `grupos_sospechosos`, lectura solo puede ver: no
  puede reintegrar ni mantener fuera.
- Q: En la sesión del servicio de inicio de sesión, ¿cuál es el tope y qué se hace con la IP y el
  navegador? → A: El servicio vence la sesión a las 12 horas, el máximo del rango de
  `panel.sesion_max_horas`. El panel aplica además el valor de la municipalidad y la inactividad.
  La IP y el navegador se usan solo para la seguridad de la cuenta, se informan en la política de
  privacidad y se borran al cerrar o vencer, a más tardar en la siguiente tarea programada. No
  entran a la auditoría ni a analítica.
- Q: Al rechazar una foto de la cola, ¿cuándo se borra el archivo, qué motivos hay y existe una
  nota interna? → A: El archivo se borra de inmediato del almacén, incluido cualquier resto en
  cuarentena o ya revisado. Los motivos son una lista cerrada de cinco, con texto en español e
  inglés: "no muestra la obra", "datos personales visibles", "contenido inapropiado",
  "duplicada" y "borrosa o mal encuadrada". El quinto mide la calidad del dato. La nota interna
  es opcional, queda solo en el panel y en la auditoría, y nunca en la página pública.
- Q: ¿Una respuesta "nos dijeron, hicimos" se publica directo o pasa por borrador y aprobación, y
  se emite `respuesta.publicada`? → A: Moderación o administración puede guardar un borrador que
  no es público. Publicar es la aprobación: sale a la página pública y, en la misma acción, se
  escribe `respuesta.publicada` en `eventos_salida`. Editar o retirar no emite ese evento. Si el
  inglés está activo, la versión en inglés sigue necesitando aprobación humana antes de
  publicarse.
- Q: ¿Cómo prueban el panel quienes evalúan el proyecto: el botón de demostración, un funcionario
  de prueba con código de autenticación, o ambos? → A: Los dos. El botón de demostración sigue
  sin doble factor. Además, la municipalidad de demostración tiene un funcionario de prueba con
  contraseña y código de autenticación, con rol de moderación, para recorrer el inicio de sesión
  real. Queda aislado por la misma separación de filas, sus datos se reinician cada 6 horas (`demo.reinicio_horas`) y las
  credenciales no van en el repositorio. Ninguna otra municipalidad entra sin doble factor.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Entrar al panel con doble factor (Priority: P1)

Una funcionaria de la municipalidad abre el panel, escribe su correo y su contraseña y luego el
código de 6 dígitos de su aplicación de autenticación (o usa su llave de acceso, si la
configuró). Solo entonces ve las obras de su municipalidad. Los vecinos nunca inician sesión; el
panel es solo para funcionarios.

**Why this priority**: El panel da acceso a fotos en cuarentena y a comentarios que no son
públicos. Sin doble factor, una contraseña robada bastaría para verlos (principio I y
constitución: el doble factor es obligatorio para funcionarios).

**Independent Test**: Con una cuenta de demostración se verifica que sin el segundo factor no se
llega a ninguna pantalla con datos, y que con él se llega al listado de obras.

**Acceptance Scenarios**:

1. **Given** una funcionaria con cuenta activa, **When** escribe bien su contraseña pero no el
   código del segundo factor, **Then** no ve ningún dato y la app le pide el código otra vez.
2. **Given** una funcionaria invitada que entra por primera vez, **When** termina de crear su
   contraseña, **Then** la app la obliga a configurar el segundo factor antes de mostrar datos.
3. **Given** una sesión sin actividad durante 30 minutos (`panel.sesion_inactividad_min`), **When** la funcionaria vuelve, **Then**
   tiene que iniciar sesión otra vez.
4. **Given** un navegador en inglés, **When** se abre la pantalla de inicio de sesión, **Then**
   todos los textos aparecen en inglés.
5. **Given** una funcionaria que configura su segundo factor, **When** termina, **Then** ve sus
   códigos de recuperación una sola vez, con la indicación de guardarlos, y no puede volver a
   verlos después.

---

### User Story 2 - Probar el panel con la municipalidad de demostración (Priority: P1)

Cualquier persona que evalúe el proyecto toca "Entrar como funcionario de demostración" y entra,
sin contraseña ni doble factor, al panel de la municipalidad de demostración. Puede moderar,
publicar respuestas y ver la auditoría de esa municipalidad, pero no ve ni toca nada de otra.
Quien necesite recorrer el inicio de sesión real usa el funcionario de prueba de esa misma
municipalidad, con contraseña y código de autenticación (FR-038). Cada 6 horas (`demo.reinicio_horas`) los datos de la
demostración vuelven a su estado inicial y la cuenta de prueba permanece.

**Why this priority**: Permite probar el panel completo en segundos, sin crear cuentas, mientras
las demás municipalidades conservan el doble factor obligatorio.

**Independent Test**: Se entra con el botón, se aprueba una foto y se publica una respuesta; se
intenta leer una obra de otra municipalidad y se rechaza; se corre el reinicio y los datos
vuelven al estado inicial.

**Acceptance Scenarios**:

1. **Given** la pantalla de inicio de sesión, **When** alguien toca "Entrar como funcionario de
   demostración", **Then** entra al panel de la municipalidad de demostración sin contraseña ni
   doble factor, con un aviso visible "Modo demostración: los datos se reinician cada 6 horas (`demo.reinicio_horas`)".
2. **Given** una sesión de demostración, **When** pide datos de otra municipalidad, **Then** el
   sistema responde como si no existieran.
3. **Given** una sesión de demostración, **When** intenta invitar personas, dar de baja o cambiar
   roles, **Then** el sistema lo rechaza.
4. **Given** cambios hechos en la demostración, **When** corre el reinicio de cada 6 horas (`demo.reinicio_horas`),
   **Then** la municipalidad de demostración vuelve a su estado inicial, incluida su auditoría, y
   ninguna otra municipalidad cambia. La cuenta del funcionario de prueba sigue existiendo.
5. **Given** cualquier otra municipalidad, **When** se busca entrar sin doble factor por cualquier
   vía, **Then** el sistema lo impide.
6. **Given** la municipalidad de demostración, **When** quien evalúa entra con el funcionario de
   prueba, su contraseña y el código de su aplicación de autenticación, **Then** llega al panel
   de esa municipalidad y solo de ella, con rol de moderación. Las credenciales no están en el
   repositorio.

---

### User Story 3 - Ver el estado de cada obra (Priority: P1)

En el panel, la funcionaria elige una obra y ve en una sola pantalla: las preocupaciones (temas
más marcados y calificación promedio), la tendencia semanal, los puntos que se quedaron sin fotos
y cuántas cosas esperan revisión (fotos, comentarios, preguntas y puntos propuestos).

**Why this priority**: Es la razón de ser del panel: que la municipalidad sepa qué le preocupa al
barrio y dónde falta seguimiento, sin leer cientos de fotos una por una.

**Independent Test**: Con una obra de demostración con opiniones, capturas y colas pendientes, se
verifica que cada bloque muestra los números esperados y respeta la regla de 10 opiniones de la
especificación 003.

**Acceptance Scenarios**:

1. **Given** una obra con 40 opiniones en las últimas 4 semanas (`opinion.ventana_semanas`), **When** la funcionaria abre la
   obra, **Then** ve el promedio, la distribución de 1 a 5 y los temas más marcados con su base.
2. **Given** una obra con 8 semanas de datos, **When** abre la tendencia, **Then** ve una cifra
   por semana y las semanas con menos de 10 opiniones marcadas como "pocas opiniones".
3. **Given** un punto sin capturas aprobadas en los últimos 14 días (`panel.punto_sin_fotos_dias`), **When** abre la obra,
   **Then** ese punto aparece en "Puntos sin fotos" con la fecha de su última foto.
4. **Given** 3 fotos, 5 comentarios, 2 preguntas y 1 punto propuesto pendientes, **When** abre la
   obra, **Then** ve esos cuatro contadores y cada uno lleva a su cola.
5. **Given** un grupo de opiniones separado por posible coordinación (especificación 003),
   **When** abre la obra, **Then** ve la advertencia junto a las preocupaciones.

---

### User Story 4 - Moderar fotos y comentarios (Priority: P1)

La funcionaria revisa la cola de fotos en cuarentena y la de comentarios. Para cada foto ve el
punto, la fecha, si fue "corregida en servidor" y las marcas de la captura ("captura manual",
"ubicación imprecisa"). Puede aprobarla, difuminar zonas extra antes de aprobarla o rechazarla con
un motivo. Para cada comentario ve el texto ya filtrado y lo aprueba o lo rechaza.

**Why this priority**: Ninguna foto se publica sin aprobación humana (especificación 002) y los
comentarios solo valen para la municipalidad si alguien los revisa (especificación 003).

**Independent Test**: Con una cola de demostración, se aprueba una foto, se difumina una zona y
se aprueba otra, se rechaza una tercera y se verifica qué se publica y qué queda en la auditoría.

**Acceptance Scenarios**:

1. **Given** una foto en cuarentena, **When** la funcionaria la aprueba, **Then** pasa al
   time-lapse del punto y la acción queda en el registro de auditoría.
2. **Given** una foto con un rostro que se le escapó al difuminado, **When** la funcionaria toca
   la zona y luego aprueba, **Then** se publica solo la versión con la zona difuminada.
3. **Given** una foto en la cola, **When** la rechaza eligiendo uno de los cinco motivos
   cerrados (incluido "borrosa o mal encuadrada") y, si quiere, una nota interna, **Then** el
   archivo se borra de inmediato del almacén, la página pública no muestra el motivo ni la nota,
   y la auditoría guarda el motivo, la nota si la hubo y quién rechazó.
4. **Given** una foto marcada "corregida en servidor", **When** aparece en la cola, **Then** se
   muestra primero y con un aviso que pide revisar con más cuidado.
5. **Given** un comentario pendiente, **When** la funcionaria lo aprueba, **Then** queda visible
   solo en el panel y disponible para citarlo en una respuesta.
6. **Given** dos funcionarias con la misma foto abierta, **When** la primera la aprueba, **Then**
   la segunda ve que ya fue moderada y su acción no se aplica.

---

### User Story 5 - Publicar respuestas "nos dijeron, hicimos" (Priority: P2)

La funcionaria escribe una respuesta para una obra: lo que dijeron los vecinos y lo que hizo la
municipalidad (por ejemplo, "Nos dijeron que había mucho polvo; ahora se riega la calle dos veces
al día"). Puede guardarla como borrador, citar un fragmento de un comentario aprobado y adjuntar
una foto aprobada. Al publicarla, aparece en la página pública de la obra (especificación 007) y
se anota el evento `respuesta.publicada` (FR-036). Publicar es la aprobación: no hay un segundo
rol que la confirme.

**Why this priority**: Cierra el ciclo: el vecino ve que su foto y su opinión sirvieron. Sin
respuestas, la participación cae.

**Independent Test**: Se publica una respuesta de demostración con una cita y una foto, y se
verifica que aparece en la página pública sin datos del autor del comentario y que queda en la
auditoría.

**Acceptance Scenarios**:

1. **Given** una obra, **When** la funcionaria redacta y publica una respuesta, **Then** aparece
   en la página pública de la obra con la fecha de publicación y el nombre de la municipalidad,
   no el de la funcionaria.
2. **Given** una respuesta con una cita de un comentario, **When** se publica, **Then** la cita no
   lleva hora, calificación ni ningún dato de quien escribió el comentario.
3. **Given** una respuesta publicada, **When** la funcionaria la corrige, **Then** la página
   muestra la versión nueva con la marca "editada" y la auditoría guarda ambas versiones.
4. **Given** una respuesta publicada, **When** la funcionaria la retira, **Then** deja de verse en
   la página pública y la auditoría guarda el retiro y su motivo.
5. **Given** una municipalidad con la publicación en inglés activada, **When** la funcionaria
   termina la respuesta en español, **Then** ve la versión en inglés que propone la IA, puede
   corregirla y la aprueba o la deja sin aprobar antes de publicar.
6. **Given** una respuesta con su versión en inglés aprobada, **When** alguien abre la página
   pública en inglés, **Then** ve la versión en inglés con la etiqueta "Machine translation
   approved by the municipality".
7. **Given** una municipalidad con la publicación en inglés desactivada, o una respuesta sin
   versión en inglés aprobada, **When** alguien abre la página pública en inglés, **Then** ve la
   respuesta en español con la nota "Published in Spanish".
8. **Given** una respuesta publicada con versión en inglés, **When** la funcionaria corrige el
   texto en español, **Then** la versión en inglés anterior deja de mostrarse hasta que se
   apruebe una nueva.
9. **Given** una obra, **When** guarda un borrador, **Then** la página pública no lo muestra y no
   se escribe `respuesta.publicada`.
10. **Given** un borrador o una respuesta aún no publicada, **When** la publica, **Then** aparece
    en la página pública y, en la misma acción, queda exactamente un evento
    `respuesta.publicada` en la cola de salida.
11. **Given** una respuesta ya publicada, **When** la edita o la retira, **Then** no se escribe
    otro `respuesta.publicada`.

---

### User Story 6 - Registro de auditoría (Priority: P1)

Cada moderación, cada respuesta publicada, editada o retirada, y cada cambio de roles queda en un
registro que nadie puede editar ni borrar desde el panel: quién lo hizo, qué hizo, sobre qué y
cuándo. Las personas con rol de administración de la municipalidad pueden consultarlo.

**Why this priority**: Da cuentas de lo que hace la municipalidad con la voz de los vecinos y
permite investigar un error o un abuso (principio III: seguridad verificable).

**Independent Test**: Se hacen una aprobación, un rechazo, una respuesta y un cambio de rol, y se
verifica que aparecen cuatro entradas completas y que ningún rol puede modificarlas.

**Acceptance Scenarios**:

1. **Given** cualquier acción de moderación, **When** termina, **Then** el registro tiene una
   entrada con la persona, la acción, el elemento, el motivo (si hubo) y la hora.
2. **Given** una administradora, **When** intenta editar o borrar una entrada, **Then** el
   sistema lo impide.
3. **Given** una administradora, **When** filtra el registro por obra, persona o tipo de acción,
   **Then** ve solo las entradas de su municipalidad.

---

### User Story 7 - Cada municipalidad ve solo lo suyo (Priority: P1)

Un funcionario solo ve las obras, fotos, opiniones, comentarios, preguntas, propuestas y
auditoría de su municipalidad. Lo que puede hacer depende de su rol, que se consulta en cada
acción en `roles_funcionario`, no en la credencial de la sesión. Lectura solo mira. Moderación
modera y publica. Administración hace eso y además invita, da de baja, asigna roles, configura y
consulta la auditoría. No hay un rol aparte para aprobar. Si una administradora le quita un
rol, el cambio vale desde la siguiente acción.

**Why this priority**: El plug-in sirve a varias municipalidades en la misma instalación. Un
error de aislamiento expondría datos de un distrito a otro.

**Independent Test**: Con dos municipalidades de demostración, un funcionario de la primera
intenta leer y modificar datos de la segunda por todas las vías del panel y de la interfaz de
datos; todos los intentos fallan.

**Acceptance Scenarios**:

1. **Given** un funcionario de la municipalidad A, **When** pide una obra de la municipalidad B
   conociendo su identificador, **Then** el sistema responde como si no existiera.
2. **Given** un moderador con sesión abierta, **When** una administradora le quita el rol,
   **Then** su siguiente intento de moderar se rechaza sin que tenga que cerrar sesión.
3. **Given** un funcionario con rol de lectura, **When** intenta aprobar una foto, publicar una
   respuesta o decidir un grupo sospechoso, **Then** el sistema lo rechaza y el grupo sigue igual.
   Sí puede ver la advertencia del grupo.
4. **Given** un funcionario con rol de moderación o de administración de la municipalidad,
   **When** reintegra un grupo o lo mantiene fuera, **Then** la decisión se aplica y queda en la
   auditoría.
5. **Given** un funcionario con rol de administración, **When** modera una foto o publica una
   respuesta, **Then** el sistema lo permite.

---

### Edge Cases

- Vence el plazo de una entrada de auditoría: se quita el nombre del funcionario y la acción se
  conserva sin nombre.
- La funcionaria pierde el teléfono con su segundo factor: usa uno de sus códigos de recuperación
  o otra persona con rol de administración de su misma municipalidad reinicia su segundo factor;
  el reinicio queda en la auditoría. Nunca se reinicia solo con un enlace por correo.
- La única administradora pierde su teléfono y sus códigos: solo la persona que opera la
  instalación puede reiniciar su segundo factor, después de verificarla fuera del sistema, y
  queda en la auditoría (especificación 009, historia 4 y FR-004).
- Una sesión de demostración está abierta cuando corre el reinicio: la sesión sigue, pero ve los
  datos ya reiniciados.
- Alguien intenta marcar como demostración una municipalidad que no lo es: se rechaza. La marca
  solo se pone al crear la municipalidad y no se puede poner ni quitar después (especificación
  009, FR-003).
- Se dan de baja a una funcionaria: sus sesiones abiertas se cierran en la siguiente acción y sus
  entradas de auditoría se conservan.
- Una municipalidad se queda sin administradoras: solo la persona que opera la instalación puede
  asignar una nueva, y eso queda en la auditoría.
- Una obra sin opiniones ni capturas: el panel muestra cada bloque vacío con un texto que explica
  por qué, sin errores.
- Una foto aprobada que luego resulta problemática: se puede retirar del time-lapse con un motivo;
  queda en la auditoría.
- Una respuesta cita un comentario que luego se rechaza: la cita publicada se mantiene, porque ya
  no tiene vínculo visible con el comentario.
- Muchas fotos en cola: la cola se pagina y se ordena por prioridad ("corregida en servidor"
  primero, luego la más antigua).
- Varias pestañas abiertas: todas respetan el mismo tiempo de inactividad.
- Alguien con rol de lectura intenta decidir un grupo sospechoso: se rechaza y ni el grupo ni sus
  opiniones cambian. Sí puede ver la advertencia.
- El rechazo de una foto usa un motivo que no está en la lista cerrada: el pedido se rechaza y la
  foto sigue en la cola.
- El almacén no puede borrar el archivo al rechazar: el rechazo no se confirma, la foto sigue en
  la cola y no queda una auditoría de un rechazo que no ocurrió.
- Guardar un borrador, editar una respuesta publicada o retirarla no escribe
  `respuesta.publicada`.
- La dirección IP y el navegador de la sesión no se copian a la auditoría ni a analítica.
- El reinicio de la demostración no borra la cuenta del funcionario de prueba: esa cuenta forma
  parte del estado inicial. Las credenciales no están en el repositorio.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Solo los funcionarios MUST poder iniciar sesión. El panel MUST exigir contraseña y
  un segundo factor en cada inicio de sesión, y MUST NOT mostrar ningún dato antes de completar
  ambos. La única excepción es la municipalidad de demostración (FR-024). El funcionario de
  prueba de esa municipalidad (FR-038) MUST completar el segundo factor.
- **FR-002**: Un funcionario MUST entrar solo por invitación de una administradora de su
  municipalidad, y MUST configurar el segundo factor en su primer inicio de sesión.
- **FR-003**: El segundo factor MUST ser un código de 6 dígitos de una aplicación de
  autenticación. El funcionario MAY registrar además una llave de acceso del teléfono (passkey)
  como alternativa.
- **FR-004**: La sesión MUST cerrarse tras `panel.sesion_inactividad_min` sin actividad y MUST
  durar como máximo `panel.sesion_max_horas`.
- **FR-005**: Para cada obra, el panel MUST mostrar: preocupaciones (promedio, distribución y
  temas más marcados de las últimas `opinion.ventana_semanas` semanas), tendencia semanal, puntos sin fotos, y contadores
  de fotos y comentarios por moderar, preguntas y puntos propuestos por revisar. Las cifras de
  opinión MUST seguir la regla de `opinion.minimo_publicar` de la especificación 003.
- **FR-006**: Un punto MUST figurar en "Puntos sin fotos" cuando no tenga capturas aprobadas en
  los últimos `panel.punto_sin_fotos_dias` días, con la fecha de su última foto aprobada.
- **FR-007**: La cola de fotos MUST mostrar el punto, la fecha, las marcas de la captura
  ("captura manual", "ubicación imprecisa", "corregida en servidor") y la fecha en que se
  borrará. MUST ordenar primero las "Por vencer" (a `fotos.aviso_por_vencer_dias` o menos de
  cumplir `fotos.cuarentena_max_dias`; especificación 009, FR-019), luego las "corregidas en
  servidor" y luego las más antiguas.
- **FR-008**: Para cada foto de la cola, el funcionario con rol de moderación o de administración
  MUST poder aprobarla, difuminar zonas extra antes de aprobarla o rechazarla. El rechazo MUST
  usar exactamente uno de estos motivos, con texto en español e inglés: "no muestra la obra",
  "datos personales visibles", "contenido inapropiado", "duplicada" y "borrosa o mal encuadrada".
  El quinto motivo mide la calidad del dato y MUST poder contarse en la auditoría. MAY agregar
  una nota interna de hasta `panel.nota_rechazo_max_caracteres`. El motivo y la nota MUST quedar
  en la auditoría y MUST NOT aparecer en la página pública. En la misma acción, antes de
  confirmar el rechazo, el sistema MUST borrar el objeto de esa captura en el almacén de fotos,
  incluido cualquier resto en cuarentena o ya revisado. Si el borrado falla, el rechazo MUST NOT
  confirmarse. El rol de lectura MUST NOT poder moderar.
- **FR-009**: Para cada comentario, el funcionario con rol de moderación o de administración MUST
  poder aprobarlo o rechazarlo. El rol de lectura MUST NOT poder hacerlo. Los comentarios
  aprobados MUST seguir visibles solo en el panel (especificación 003).
- **FR-010**: Cada elemento MUST moderarse una sola vez: si dos personas actúan a la vez, se
  aplica la primera acción y la segunda recibe un aviso.
- **FR-011**: Los contadores de preguntas y de puntos propuestos MUST llevar a sus colas. Las
  acciones de revisión de esas colas se definen en las especificaciones 006 (preguntas) y 005
  (puntos propuestos), y MUST quedar en la misma auditoría.
- **FR-012**: El funcionario con rol de moderación o de administración MUST poder guardar un
  borrador, publicar, editar y retirar respuestas "nos dijeron, hicimos" por obra, con citas de
  comentarios aprobados y fotos aprobadas. El borrador MUST NOT verse en la página pública.
  Publicar es la aprobación humana (principio IV): MUST NOT hacer falta un segundo rol. La
  respuesta pública MUST firmarse con el nombre de la municipalidad, no con el de la persona. El
  rol de lectura MUST NOT poder guardar, publicar, editar ni retirar.
- **FR-013**: Una respuesta editada MUST mostrarse con la marca "editada", y la auditoría MUST
  guardar cada versión.
- **FR-014**: Cada moderación (incluido el motivo y la nota interna, si hubo), cada decisión
  sobre un grupo sospechoso, cada publicación, edición o retiro de respuesta, cada cambio de
  rol, invitación, baja y reinicio de segundo factor MUST registrarse en la auditoría con la
  persona, la acción, el elemento, el motivo (si hubo) y la hora. Guardar un borrador que no se
  publica MUST NOT escribir `respuesta.publicada`.
- **FR-015**: El registro de auditoría MUST solo admitir agregar entradas: MUST NOT poder
  editarse ni borrarse antes de su plazo por ningún rol ni proceso. La única excepción es el
  reinicio de la municipalidad de demostración (FR-026). Solo las administradoras de la municipalidad MUST poder consultarlo, filtrado por obra,
  persona y tipo de acción.
- **FR-016**: Un funcionario MUST ver y modificar solo datos de su municipalidad. Un pedido de
  datos de otra municipalidad MUST responderse como si no existieran.
- **FR-017**: Los roles MUST guardarse en una tabla y MUST consultarse en cada acción; la
  credencial de la sesión MUST NOT llevar roles. Un cambio de rol MUST aplicarse desde la
  siguiente acción del funcionario.
- **FR-018**: Los roles MUST ser exactamente tres, guardados en `roles_funcionario`:
  administración (invita, da de baja, asigna roles, configura temas y la municipalidad, consulta
  la auditoría, y además puede moderar y publicar), moderación (modera fotos, comentarios y
  grupos, y guarda, publica, edita y retira respuestas) y lectura (solo ve el panel, incluidas
  las advertencias de grupos, y no actúa). MUST NOT existir un rol `aprobador`. La sesión de
  demostración sigue el recorte de FR-025.
- **FR-019**: Todos los textos del panel MUST existir en español e inglés en el catálogo de
  mensajes, y el idioma MUST seguir la regla del principio IX.
- **FR-020**: El panel MUST cumplir WCAG 2.2 AA y MUST poder usarse con teclado.
- **FR-021**: Las pruebas automáticas de permisos y aislamiento entre municipalidades MUST
  escribirse antes de implementarlos (principio VIII).
- **FR-022**: Al configurar el segundo factor, el funcionario MUST recibir códigos de
  recuperación de un solo uso, que se muestran una sola vez y se guardan solo como hash.
- **FR-023**: Solo otra persona con rol de administración de la misma municipalidad MUST poder
  reiniciar el segundo factor de un funcionario, y el reinicio MUST quedar en la auditoría. La
  única excepción es la única administradora activa: su segundo factor lo reinicia el operador
  de la instalación (especificación 009, FR-004). El segundo factor MUST NOT poder reiniciarse
  solo con un correo.
- **FR-024**: La municipalidad marcada como demostración MUST ofrecer el botón "Entrar como
  funcionario de demostración", que abre su panel sin contraseña ni doble factor. Es la única
  excepción a FR-001 (constitución, principio II; ADR 0008).
- **FR-025**: La sesión de demostración MUST alcanzar solo los datos de la municipalidad de
  demostración, con la separación garantizada por row-level security. Puede moderar, publicar
  respuestas y consultar la auditoría, pero MUST NOT invitar, dar de baja, cambiar roles ni
  enviar correos.
- **FR-026**: Los datos de la municipalidad de demostración, incluida su auditoría, MUST volver a
  su estado inicial cada `demo.reinicio_horas` con la tarea programada, sin tocar ninguna otra
  municipalidad. La cuenta del funcionario de prueba forma parte de ese estado inicial y MUST
  permanecer (FR-038).
- **FR-027**: Solo la persona que opera la instalación MUST poder marcar una municipalidad como
  demostración, y solo al crearla, con datos de demostración; la marca MUST NOT poder ponerse ni
  quitarse después (especificación 009, FR-003). Cualquier otra municipalidad MUST exigir doble
  factor sin excepción.
- **FR-028**: Las respuestas "nos dijeron, hicimos" MUST escribirse en español. Cada
  municipalidad MUST poder activar o desactivar la publicación también en inglés; viene activada
  en la municipalidad de demostración y desactivada por defecto en las demás. El cambio lo hace
  el rol de administración y queda en la auditoría.
- **FR-029**: Con la publicación en inglés activada, la IA MUST proponer la versión en inglés y
  un funcionario MUST aprobarla, corregida o no, antes de que se publique (principio IV). La
  versión en inglés MUST NOT publicarse sin esa aprobación. La aprobación queda en la auditoría.
- **FR-030**: La página pública en inglés MUST mostrar la versión en inglés aprobada con la
  etiqueta "Machine translation approved by the municipality". Si la opción está desactivada o
  no hay versión aprobada, MUST mostrar la respuesta en español con la nota "Published in
  Spanish". Si se edita el texto en español, la versión en inglés anterior MUST dejar de
  mostrarse hasta que se apruebe una nueva. Ambas etiquetas viven en el catálogo de mensajes.
- **FR-031**: Cada entrada de auditoría MUST conservarse completa durante el plazo de su
  municipalidad (`auditoria.conservacion_anios`), configurable por el rol de administración.
  Un cambio de plazo MUST quedar en la auditoría y aplicarse solo a entradas que aún no
  vencieron.
- **FR-032**: Al vencer el plazo, el sistema MUST quitar de la entrada el nombre y cualquier otro
  dato del funcionario y MUST conservar la acción, el elemento, el motivo y la hora sin nombre.
- **FR-033**: La política de privacidad del panel MUST informar al funcionario, al aceptar la
  invitación y antes de su primer inicio de sesión, que cada sesión guarda la dirección IP y el
  navegador desde donde se inició, para qué se usan (solo la seguridad de su cuenta), cuánto
  tiempo se conservan y quién puede verlos, según la ley de datos del perfil de país (en Perú, la
  Ley 29733; especificación 009). El texto MUST existir en español e inglés. MUST decir que esos
  datos no se usan para analítica ni se copian a la auditoría.
- **FR-034**: La sesión MUST vencer también en el servicio de inicio de sesión, no solo en el
  panel. El vencimiento guardado por ese servicio MUST ser 12 horas, el máximo del rango de
  `panel.sesion_max_horas`, y MUST NOT seguir en 7 días. El uso de la sesión MUST NOT alargar ese
  tope. El panel MUST aplicar además el valor vigente de la municipalidad, que solo puede ser
  igual o menor, y `panel.sesion_inactividad_min` (FR-004).
- **FR-035**: La dirección IP y el navegador de una sesión cerrada o vencida MUST borrarse a más
  tardar en la siguiente ejecución de la tarea programada, y MUST NOT usarse para otro fin que la
  seguridad de la cuenta. MUST NOT copiarse a la auditoría ni a analítica.
- **FR-036**: Al publicar una respuesta, el sistema MUST escribir en la misma acción exactamente
  un evento `respuesta.publicada` en la cola `eventos_salida`. Guardar un borrador, editar una
  respuesta ya publicada o retirarla MUST NOT escribir ese evento. El envío firmado a los
  receptores lo define la especificación 008. El cuerpo MUST llevar solo datos que ya son
  públicos: el texto en español y la versión en inglés solo si estaba aprobada.
- **FR-037**: Un funcionario con rol de lectura MUST poder ver los grupos sospechosos de su
  municipalidad y MUST NOT poder reintegrarlos, mantenerlos fuera ni cambiar el estado de sus
  opiniones. Solo moderación y administración MUST poder decidir. Esa separación MUST estar en
  la base, no solo en la pantalla. La regla actual, que deja decidir a cualquier rol de la
  municipalidad, MUST estrecharse sin reescribir una migración ya aplicada.
- **FR-038**: La municipalidad de demostración MUST tener, además del botón de FR-024, un
  funcionario de prueba con contraseña y código de una aplicación de autenticación, con rol de
  moderación, para recorrer el inicio de sesión real. Esa cuenta MUST alcanzar solo los datos de
  la municipalidad de demostración. El reinicio de FR-026 MUST conservar la cuenta, porque forma
  parte del estado inicial, y MUST borrar lo que esa cuenta haya hecho. Sus credenciales MUST NOT
  estar en el repositorio. Cualquier otra municipalidad MUST seguir exigiendo doble factor sin
  esa cuenta.

### Key Entities

- **Municipalidad**: nombre, temas configurados, opción de publicar también en inglés, plazo de
  conservación de la auditoría y estado. Es el límite de aislamiento de todos
  los datos.
- **Funcionario**: correo, nombre, municipalidad, estado (invitado, activo o de baja),
  configuración del segundo factor (aplicación de autenticación y, opcional, llave de acceso) y
  códigos de recuperación guardados solo como hash. El funcionario de prueba (FR-038) es uno de
  estos, de la municipalidad de demostración, con rol de moderación.
- **Sesión de funcionario**: funcionario, inicio, último uso y vencimiento. El servicio de inicio
  de sesión también guarda la dirección IP y el navegador, y vence a las 12 horas (`panel.sesion_max_horas`) sin alargarlas
  por el uso (FR-034). La IP y el navegador se borran cuando la sesión se cierra o vence
  (FR-035) y no se copian a la auditoría.
- **Municipalidad de demostración**: municipalidad con la marca de demostración, su estado
  inicial para el reinicio, el acceso sin doble factor y la cuenta del funcionario de prueba.
- **Rol asignado**: funcionario, municipalidad y uno de tres roles (administración, moderación o
  lectura), con quién lo asignó y cuándo. No hay rol `aprobador`. Lectura no decide grupos.
- **Decisión de moderación**: elemento moderado (foto, comentario, grupo sospechoso, pregunta o
  punto propuesto), acción, motivo de la lista cerrada cuando es un rechazo de foto, nota
  interna opcional y persona.
- **Respuesta "nos dijeron, hicimos"**: obra, texto en español, versión en inglés (propuesta,
  aprobada o ausente) con quién la aprobó, citas, fotos adjuntas y estado (borrador, publicada
  o retirada). Una publicada puede marcarse editada. Cada versión queda en la auditoría.
- **Evento de salida**: un `respuesta.publicada` escrito en `eventos_salida` en la misma acción
  que publica la respuesta (FR-036). Editar, retirar o guardar un borrador no lo escribe. El
  envío a receptores es la especificación 008.
- **Entrada de auditoría**: persona (se quita al vencer el plazo), municipalidad, acción,
  elemento, motivo, nota interna si hubo, y hora. No se modifica nunca, salvo quitar el nombre
  al vencer el plazo (FR-032) y el reinicio de la demostración (FR-026).

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: El 100% de los intentos de acceso a datos de otra municipalidad falla, en un conjunto
  de pruebas que cubre todas las pantallas y todas las operaciones de datos.
- **SC-002**: El 0% de los inicios de sesión en municipalidades que no son de demostración llega
  a datos sin el segundo factor (verificado con pruebas automáticas).
- **SC-003**: El 100% de las moderaciones, respuestas y cambios de rol tiene su entrada de
  auditoría.
- **SC-004**: Una funcionaria modera una foto en 20 segundos o menos en el 80% de los casos.
- **SC-005**: La vista de una obra carga en menos de 3 segundos con datos móviles 4G.
- **SC-006**: Un cambio de rol se aplica en la siguiente acción del funcionario en el 100% de las
  pruebas.
- **SC-007**: En una prueba con 5 funcionarios de demostración, al menos 4 encuentran sin ayuda
  los puntos sin fotos y publican una respuesta.
- **SC-008**: El 100% de los intentos de la sesión de demostración de leer o cambiar datos de otra
  municipalidad falla, y cada reinicio deja la demostración en su estado inicial.
- **SC-009**: En pruebas con el reloj adelantado, el 100% de las entradas sigue completa antes de
  su plazo y el 100% queda sin datos del funcionario después; ningún intento de editar o borrar
  una entrada antes de tiempo tiene éxito.
- **SC-010**: En pruebas con el reloj adelantado, el 100% de las sesiones se rechaza después de
  su plazo, ninguna sesión guardada en el servicio de inicio de sesión dura más de 12 horas (`panel.sesion_max_horas`) ni se
  alarga por el uso, y ninguna sesión cerrada o vencida conserva la IP ni el navegador después de
  la siguiente ejecución de la tarea programada. Esos datos no aparecen en la auditoría.
- **SC-011**: En las pruebas de permisos, el 100% de los intentos de lectura de cambiar un grupo
  sospechoso o sus opiniones falla, y el 100% de las decisiones de moderación o administración
  dentro de su municipalidad se aplica.
- **SC-012**: En las pruebas de rechazo, el 100% borra el archivo antes de confirmar, solo acepta
  los cinco motivos cerrados, y ni el motivo ni la nota interna aparecen en la página pública.
- **SC-013**: El 100% de las publicaciones escribe exactamente un `respuesta.publicada`, y el
  100% de los borradores, ediciones y retiros escribe cero.

## Assumptions

- Los números de comportamiento se citan por su clave del catálogo de parámetros (principio
  XIII). El valor por defecto, el rango y el nivel que puede cambiar cada clave están en el
  inventario de la especificación 009. Los ejemplos de los escenarios usan los valores por
  defecto.
- El servicio de inicio de sesión se define en el plan. Su tope de 12 horas es el máximo del
  rango de `panel.sesion_max_horas` (FR-034).
- La persona que opera la instalación crea cada municipalidad, su primera administradora y, en la
  de demostración, la cuenta del funcionario de prueba. Las credenciales de esa cuenta no entran
  al repositorio (FR-038).
- Los motivos de rechazo de fotos son la lista cerrada de FR-008. La nota interna opcional usa
  `panel.nota_rechazo_max_caracteres` (280 por defecto, rango 0–500, lo baja la municipalidad).
  El largo de una respuesta usa `panel.respuesta_max_caracteres` (1000 por defecto, rango
  280–2000, lo baja la municipalidad). Esas dos claves se suman al inventario de la
  especificación 009 cuando se implemente el panel; no debilitan los principios I a V.
- No hay rol `aprobador`. Publicar la respuesta es la aprobación (FR-012, FR-018).
- La cola `eventos_salida` guarda el hecho de publicar. Entregar el webhook firmado es la
  especificación 008 (FR-036).
- La regla de la base que hoy deja decidir un grupo a cualquier rol de la municipalidad se
  estrecha para que lectura solo vea (FR-037). El plan no reescribe la migración ya aplicada.
- La traducción la propone el proveedor de IA detrás de un puerto (principio VI); el plan elige
  el modelo.
- Pendiente del piloto: el oficial de datos o el área legal de cada municipalidad confirma el
  plazo de conservación de la auditoría; mientras tanto vale el valor por defecto de
  `auditoria.conservacion_anios`.
- Pendiente del piloto: el oficial de datos o el área legal revisa la política de privacidad del
  panel (FR-033).
- Los datos del panel salen de las especificaciones 001 a 003, 005 y 006; la página pública es la
  especificación 007.
- Solo se usan municipalidades, obras y funcionarios de demostración (principio X).
- Detalles técnicos de la descripción (roles en una tabla y no en la credencial) se tratan como
  restricciones de diseño para el plan.
