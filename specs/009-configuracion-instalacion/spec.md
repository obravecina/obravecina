# Feature Specification: Configuración y operación de la instalación

**Feature Branch**: `009-configuracion-instalacion`

**Created**: 2026-12-14

**Status**: Draft

**Input**: User description: "009 · Configuración y operación de la instalación. Rol "operación de la instalación" (super admin), fuera de las municipalidades, con doble factor obligatorio y sin excepción de demostración. Crea municipalidades y su primera administradora, marca la demostración, reinicia el doble factor de la última administradora y administra los valores de la instalación. No ve opiniones, comentarios ni preguntas de vecinos. El primer operador se crea con un comando de instalación, no desde la web. Perfiles de país como archivos versionados (config/paises/pe.json): ley de datos y enlace a la política, emergencias, identificador oficial de obra, zona horaria, idioma principal, detector de placas vigente. Otros países se suman por PR. Pantalla de configuración en el panel: cada nivel ve y cambia lo suyo dentro del rango, ve de dónde viene cada valor y puede volver al valor por defecto. Catálogo en packages/domain (sin nube). Valores en una tabla con RLS. Inventario: recorre 001 a 008 y pasa al catálogo cada número fijo (24 h, 2048 px, 500 KB, 14 días, 48 h, 6 h, 300 m, 12 puntos, umbral de 20, ±10°, ±5°, 20 s, 5 años, etc.) con su nivel y su rango. Nuevo: plazo de conservación de fotos (en cuarentena sin moderar, y aprobadas después del cierre de la obra). Propón valores por defecto en la clarificación. Sigue el principio XIII de la constitución 3.3.0 (ADR 0011)."

## Clarifications

### Session 2026-12-14

- Q: ¿Cuánto tiempo se guardan las fotos en cuarentena sin moderar y las aprobadas después del
  cierre de la obra? → A: 14 días en cuarentena sin moderar y 5 años desde el cierre de la obra
  para las aprobadas. Las sin moderar son las de más riesgo, porque nadie revisó aún sus placas;
  el panel avisa cuando una foto está por vencer. Los dos plazos quedan pendientes de
  confirmación legal en el piloto, como la auditoría.
- Q: ¿Un nivel puede estrechar el rango que les queda a los niveles de abajo? → A: Sí. Cada nivel
  fija su valor dentro del rango que recibe y puede estrecharlo para los de abajo.
- Q: ¿Qué rol municipal puede cambiar los valores de una obra o un punto? → A: Solo la
  administración, para los parámetros del catálogo. Los datos propios del punto que la moderación
  ajusta al aprobar una propuesta (especificación 005: ubicación, rumbo, nombre público) no son
  parámetros y siguen igual.
- Q: ¿Qué auditoría puede ver el operador? → A: La de la instalación y, en las auditorías de las
  municipalidades, solo las entradas de sus propias acciones.
- Q: ¿Cómo se agrega un segundo operador? → A: Un operador lo invita desde la web, con doble
  factor obligatorio y registro en la auditoría. Los demás operadores ven un aviso del alta en su
  siguiente ingreso, y nadie puede dar de baja al último operador.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Instalar ObraVecina y crear el primer operador (Priority: P1)

Quien instala ObraVecina en su nube corre un comando de instalación que crea la primera cuenta de
"operación de la instalación". No existe ninguna pantalla web para crear ese primer operador. Al
entrar por primera vez, el operador configura su doble factor antes de poder hacer cualquier otra
cosa.

**Why this priority**: Sin un operador no se puede crear ninguna municipalidad. Crearlo desde la
web abriría una puerta a cualquiera que llegue primero a una instalación nueva.

**Independent Test**: En una instalación vacía se corre el comando, se entra con la cuenta creada,
se verifica que el sistema exige configurar el doble factor antes de mostrar el panel de
operación, y que la web no ofrece ninguna forma de crear operadores sin sesión.

**Acceptance Scenarios**:

1. **Given** una instalación vacía, **When** se corre el comando de instalación con un correo,
   **Then** se crea un operador y se muestra una sola vez cómo entrar por primera vez.
2. **Given** un operador recién creado, **When** entra por primera vez, **Then** debe configurar
   el doble factor y guardar sus códigos de recuperación antes de ver el panel de operación.
3. **Given** cualquier visitante sin sesión, **When** busca una forma de crear un operador desde la
   web, **Then** no existe.
4. **Given** una instalación que ya tiene un operador, **When** se corre otra vez el comando de
   instalación, **Then** no crea nada y explica que los operadores nuevos se invitan desde el
   panel de operación.
5. **Given** un operador con sesión, **When** invita a otro operador, **Then** el invitado debe
   configurar su doble factor al entrar, el alta queda en la auditoría y los demás operadores ven
   un aviso del alta en su siguiente ingreso.
6. **Given** una instalación con un solo operador activo, **When** alguien intenta darlo de baja,
   **Then** el sistema lo rechaza.

---

### User Story 2 - Dar de alta una municipalidad y su primera administradora (Priority: P1)

El operador crea una municipalidad (nombre, país y, si corresponde, la marca de demostración,
que solo se pone al crearla) e invita a su primera administradora. Desde ahí, la municipalidad
se administra sola con el panel municipal (especificación 004).

**Why this priority**: Es la única forma de que una municipalidad empiece a usar ObraVecina.

**Independent Test**: El operador crea una municipalidad de demostración con su administradora; la
administradora entra con doble factor y ve su panel vacío. El operador no ve nada de esa
municipalidad más allá de sus datos de alta.

**Acceptance Scenarios**:

1. **Given** el panel de operación, **When** el operador crea una municipalidad con su país,
   **Then** la municipalidad hereda los valores del perfil de ese país y queda en la auditoría.
2. **Given** una municipalidad recién creada, **When** el operador invita a su primera
   administradora, **Then** ella recibe la invitación y, al entrar, debe configurar su doble
   factor.
3. **Given** una instalación sin municipalidad de demostración, **When** el operador crea una
   municipalidad marcada como demostración, **Then** nace con datos de demostración, se le aplica
   la excepción de acceso de demostración (especificación 004) y queda en la auditoría.
4. **Given** una instalación que ya tiene una municipalidad de demostración, **When** el operador
   intenta crear otra, **Then** el sistema lo rechaza.
5. **Given** una municipalidad ya creada, **When** el operador intenta ponerle o quitarle la
   marca de demostración, **Then** el sistema lo rechaza y lo registra en la auditoría
   (principio II).

---

### User Story 3 - El operador no ve lo que dicen los vecinos (Priority: P1)

El operador administra la instalación, pero no tiene acceso a lo que publican o escriben los
vecinos: opiniones, comentarios, preguntas, casos ni fotos sin aprobar de ninguna municipalidad.

**Why this priority**: Es el principio I aplicado al rol con más poder. Quien opera la instalación
no necesita leer a los vecinos para hacer su trabajo.

**Independent Test**: Con datos de demostración en una municipalidad, el operador intenta abrir
opiniones, comentarios, preguntas y fotos en cuarentena, por pantalla y por consulta directa; todo
se rechaza.

**Acceptance Scenarios**:

1. **Given** un operador con sesión, **When** intenta leer opiniones, comentarios, preguntas,
   casos o fotos sin aprobar, **Then** el sistema lo rechaza y lo registra.
2. **Given** un operador con sesión, **When** abre una municipalidad, **Then** ve solo sus datos
   de alta, sus administradoras (sin sus datos de acceso) y sus valores de configuración.
3. **Given** un operador con sesión, **When** consulta la auditoría de una municipalidad,
   **Then** ve solo las entradas de sus propias acciones.

---

### User Story 4 - Reiniciar el doble factor de la última administradora (Priority: P2)

Si la única administradora de una municipalidad pierde su segundo factor, nadie de su
municipalidad puede reiniciarlo (especificación 004). Solo en ese caso, el operador puede
reiniciarlo, después de verificar a la persona por un canal fuera del sistema (por ejemplo, una
llamada al teléfono institucional de la municipalidad). El operador registra el motivo y el
canal que usó.

**Why this priority**: Evita que una municipalidad quede bloqueada, sin abrir un atajo general.

**Independent Test**: En una municipalidad con una sola administradora, el operador reinicia su
doble factor; en una municipalidad con dos, el sistema no le deja hacerlo y le indica que lo haga
la otra administradora.

**Acceptance Scenarios**:

1. **Given** una municipalidad cuya única administradora activa perdió su segundo factor,
   **When** el operador reinicia su doble factor indicando el motivo y el canal de verificación,
   **Then** ella debe configurarlo de nuevo al entrar, y el reinicio queda en la auditoría de la
   instalación y de la municipalidad.
2. **Given** una municipalidad con otra administradora activa, **When** el operador intenta el
   reinicio, **Then** el sistema lo rechaza.
3. **Given** cualquier reinicio, **When** se hace, **Then** nunca se hace solo con un enlace por
   correo.

---

### User Story 5 - Ver y cambiar la configuración dentro del rango (Priority: P1)

En la pantalla de configuración, cada nivel ve todos los parámetros que le tocan: el valor que
rige, de dónde viene (código, país, instalación, municipalidad, obra o punto), el rango que tiene
permitido y una explicación en su idioma. Puede cambiar los que le corresponden dentro de su
rango y volver al valor heredado con un botón.

**Why this priority**: Es el principio XIII: cada municipalidad se adapta sin desplegar código y
sin poder quitar protecciones a los vecinos.

**Independent Test**: Una administradora de demostración cambia el máximo de puntos activos de
una obra, ve que el valor ahora viene de "obra", intenta poner un valor fuera de rango (se
rechaza), intenta alargar el plazo de la huella de red (se rechaza por ser un parámetro de
privacidad) y vuelve al valor heredado.

**Acceptance Scenarios**:

1. **Given** la pantalla de configuración, **When** se abre, **Then** cada parámetro muestra su
   valor vigente, su origen, su rango permitido para ese nivel y su explicación en es o en.
2. **Given** un valor dentro del rango, **When** se guarda, **Then** se aplica desde la siguiente
   acción y queda en la auditoría con el valor anterior y el nuevo.
3. **Given** un valor fuera del rango del nivel, **When** se intenta guardar, **Then** se rechaza
   con un mensaje que dice el rango permitido.
4. **Given** un parámetro de privacidad, **When** se intenta moverlo hacia menos privacidad que el
   nivel de arriba, **Then** se rechaza.
5. **Given** un valor propio del nivel, **When** se toca "Volver al valor heredado", **Then** el
   parámetro toma de nuevo el valor del nivel de arriba y el cambio queda en la auditoría.
6. **Given** una persona sin el rol que corresponde, **When** abre la pantalla, **Then** puede ver
   los valores pero no cambiarlos.

---

### User Story 6 - Perfiles de país versionados (Priority: P2)

Cada país tiene un perfil en el repositorio con su ley de protección de datos y el enlace a la
política, sus teléfonos de emergencia, el nombre y el formato del identificador oficial de obra,
la zona horaria, el idioma principal y el detector de placas vigente. Perú viene incluido. Un
país nuevo se agrega por pull request, sin cambiar el código.

**Why this priority**: Permite llevar ObraVecina a otro país sin tocar el núcleo, pero el MVP
funciona solo con Perú.

**Independent Test**: Se agrega un perfil de país de demostración por pull request; las pruebas
validan su formato; una municipalidad de ese país hereda sus emergencias, su zona horaria y su
identificador de obra.

**Acceptance Scenarios**:

1. **Given** el perfil de Perú, **When** se crea una municipalidad peruana, **Then** hereda la Ley
   29733 y su enlace, los teléfonos 105, 116 y 106, el CUI como identificador de obra, la zona
   horaria de Lima, el español como idioma principal y el detector de placas vigente.
2. **Given** un perfil de país con un campo faltante o un valor fuera del rango del catálogo,
   **When** se valida en el CI, **Then** la validación falla y el pull request no se puede unir.
3. **Given** un perfil de país, **When** fija un valor de un parámetro, **Then** solo puede
   hacerlo dentro del rango del código y, si es de privacidad, solo hacia más privacidad.

---

### User Story 7 - Plazos de conservación de fotos (Priority: P2)

Las fotos no se guardan para siempre. Una foto en cuarentena que nadie moderó se borra al cumplir
su plazo, y antes el panel avisa que está por vencer. Una foto aprobada se conserva mientras la obra está activa y se borra al cumplir el
plazo contado desde el cierre de la obra. Las fotos rechazadas se borran al rechazarlas.

**Why this priority**: Es el principio I y la Ley 29733: no guardar datos más tiempo del que
sirven.

**Independent Test**: Con el reloj adelantado, una foto en cuarentena sin moderar se borra al
cumplir su plazo; una foto aprobada de una obra cerrada se borra al cumplir el suyo; la página
pública deja de mostrarla y el borrado queda en la auditoría.

**Acceptance Scenarios**:

1. **Given** una foto en cuarentena sin moderar, **When** cumple `fotos.cuarentena_max_dias`,
   **Then** se borra y la cola de moderación deja de mostrarla.
2. **Given** una obra cerrada con fotos aprobadas, **When** se cumple
   `fotos.aprobadas_tras_cierre_dias` desde el cierre, **Then** las fotos se borran, el
   time-lapse lo indica y el borrado queda en la auditoría.
3. **Given** una foto rechazada, **When** se rechaza, **Then** se borra de inmediato.
4. **Given** una foto en cuarentena a `fotos.aviso_por_vencer_dias` o menos de su plazo,
   **When** una funcionaria abre la cola de moderación, **Then** la foto aparece primero, marcada
   "Por vencer", con la fecha en que se borrará.

---

### Edge Cases

- El único operador pierde su segundo factor: se recupera con sus códigos de recuperación; si
  tampoco los tiene, se usa el comando de instalación para reiniciarlo, lo que exige acceso a la
  infraestructura y queda registrado.
- Un nivel de arriba restringe un rango y un nivel de abajo ya tenía un valor que queda fuera:
  el valor del nivel de abajo se ajusta al límite más cercano del nuevo rango, se avisa en la
  pantalla de configuración y queda en la auditoría.
- Un parámetro de privacidad que se vuelve más privado arriba (por ejemplo, un plazo más corto en
  el país): los niveles de abajo con un valor menos privado pasan al nuevo valor.
- Se cambia un plazo de conservación mientras hay datos viejos: el nuevo plazo se aplica a partir
  de la siguiente pasada de borrado; nunca recupera datos ya borrados.
- Se cambia el mínimo de opiniones para publicar: rige desde la siguiente consulta de la página
  pública; los números ya mostrados no se corrigen hacia atrás.
- Un perfil de país nombra un detector de placas que no está vigente o no pasa la verificación de
  integridad: la validación del CI falla.
- Una obra se reabre después de cerrada: el plazo de conservación de sus fotos aprobadas se
  suspende hasta el nuevo cierre.
- El operador intenta cambiar un parámetro marcado como "solo código" (por ejemplo, el intervalo
  del cron): no se puede desde la pantalla; se cambia por pull request.
- La municipalidad de demostración se reinicia cada `demo.reinicio_horas`: su configuración
  vuelve a los valores de demostración, sin tocar otras municipalidades.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: El sistema MUST tener un rol "operación de la instalación", fuera de toda
  municipalidad, con doble factor obligatorio siempre (constitución, principio II). La excepción
  de demostración MUST NOT aplicarse a este rol.
- **FR-002**: El primer operador MUST crearse con un comando de instalación que requiere acceso a
  la infraestructura. La web MUST NOT ofrecer ninguna forma de crear operadores sin una sesión de
  operador. Los operadores siguientes se invitan desde la web (FR-023).
- **FR-003**: Un operador MUST poder crear municipalidades, invitar a su primera administradora
  y administrar los valores del nivel "instalación". Puede crear como máximo una municipalidad
  de demostración por instalación: la marca de demostración MUST ponerse solo al crearla, con
  datos de demostración, y MUST NOT poder ponerse ni quitarse después (principio II).
- **FR-004**: Un operador MUST poder reiniciar el doble factor de la administradora de una
  municipalidad solo si es su única administradora activa, después de verificarla por un canal
  fuera del sistema. El operador MUST registrar el motivo y el canal de verificación usado, y
  los dos quedan en la auditoría de la instalación y de la municipalidad. Nunca solo con un
  enlace por correo.
- **FR-005**: El operador MUST NOT poder leer opiniones, comentarios, preguntas, casos, borradores
  de la IA ni fotos sin aprobar de ninguna municipalidad. La separación MUST garantizarse en la
  base de datos (row-level security), no solo en la pantalla.
- **FR-006**: Cada acción del operador MUST quedar en una auditoría de la instalación y, si toca a
  una municipalidad, también en la auditoría de esa municipalidad. El operador MUST poder leer la
  auditoría de la instalación y, en las auditorías de las municipalidades, solo las entradas de
  sus propias acciones.
- **FR-007**: Todo parámetro de comportamiento MUST vivir en un catálogo único con: clave, tipo,
  unidad, valor por defecto, rango permitido, nivel más bajo que lo puede cambiar, sentido de
  privacidad (si lo tiene) y explicación en español e inglés (principios IX y XIII).
- **FR-008**: El valor vigente de un parámetro MUST resolverse por herencia en este orden: código
  → país → instalación → municipalidad → obra o punto. Rige el valor del nivel más bajo que lo
  fijó.
- **FR-009**: Cada nivel MUST poder fijar un valor solo dentro del rango que recibe del nivel de
  arriba, y MUST poder estrechar ese rango para los niveles de abajo. Si un rango estrechado deja
  fuera un valor de abajo, ese valor pasa al límite más cercano, con aviso y entrada de
  auditoría.
- **FR-010**: Los parámetros con sentido de privacidad MUST moverse solo hacia más privacidad
  respecto del valor vigente del nivel de arriba. Ningún parámetro MUST poder debilitar los
  principios I a V; los que los fijan del todo (por ejemplo, una opinión por persona, punto y
  semana) son "solo código".
- **FR-011**: Cada cambio de valor MUST quedar en la auditoría con quién, cuándo, nivel, valor
  anterior y nuevo, y MUST aplicarse desde la siguiente acción, nunca de forma retroactiva.
- **FR-012**: La pantalla de configuración MUST mostrar, por parámetro, el valor vigente, su
  origen, el rango permitido para ese nivel y su explicación, y MUST permitir volver al valor
  heredado.
- **FR-013**: Solo el operador (nivel instalación) y el rol de administración de la municipalidad
  (niveles municipalidad, obra y punto) MUST poder cambiar valores del catálogo. Los demás roles
  MAY verlos. Los datos propios de un punto que la moderación ajusta al aprobar una propuesta
  (especificación 005: ubicación, rumbo, nombre público) no son parámetros y no cambian.
- **FR-014**: Los valores de los niveles instalación, municipalidad, obra y punto MUST guardarse
  con row-level security: cada municipalidad lee y cambia solo los suyos; la sesión de
  demostración solo los de la municipalidad de demostración.
- **FR-015**: Los perfiles de país MUST ser archivos versionados en el repositorio, uno por país,
  con: ley de protección de datos y enlace a la política, teléfonos de emergencia, nombre y
  formato del identificador oficial de obra, zona horaria, idioma principal, detector de placas
  vigente y los valores de parámetros que el país fije. Solo cambian por pull request.
- **FR-016**: El CI MUST validar cada perfil de país contra el catálogo (campos, tipos, rangos y
  sentido de privacidad) y MUST fallar si algo no cumple.
- **FR-017**: El MVP MUST incluir el perfil de Perú: Ley 29733, emergencias 105, 116 y 106, CUI,
  zona horaria America/Lima, español como idioma principal y el detector de placas vigente de la
  especificación 002.
- **FR-018**: El catálogo MUST incluir todos los parámetros del inventario de esta
  especificación, y las especificaciones 001 a 008 MUST citar la clave del catálogo en lugar del
  número.
- **FR-019**: Una foto en cuarentena sin moderar MUST borrarse al cumplir
  `fotos.cuarentena_max_dias`. Una foto rechazada MUST borrarse al rechazarla. Una foto aprobada
  MUST borrarse al cumplir `fotos.aprobadas_tras_cierre_dias` desde el cierre de la obra; si la
  obra se reabre, el plazo se suspende. La cola de moderación (especificación 004) MUST mostrar
  primero, marcadas "Por vencer" y con su fecha de borrado, las fotos a
  `fotos.aviso_por_vencer_dias` o menos de su plazo.
- **FR-020**: Cada borrado por plazo MUST quedar en la auditoría (cuántas fotos, de qué obra y
  por qué plazo), sin guardar las fotos.
- **FR-021**: Todos los textos de la pantalla de configuración, del panel de operación y de las
  explicaciones de cada parámetro MUST existir en español e inglés (principio IX).
- **FR-022**: Las pruebas automáticas de la herencia, los rangos, el sentido de privacidad y los
  permisos del operador MUST escribirse antes de implementarlos (principio VIII).
- **FR-023**: Un operador MUST poder invitar a otro operador desde el panel de operación. El
  invitado MUST configurar su doble factor antes de ver el panel, el alta MUST quedar en la
  auditoría de la instalación y los demás operadores MUST ver un aviso del alta en su siguiente
  ingreso.
- **FR-024**: El sistema MUST rechazar la baja del último operador activo de la instalación.

### Inventario de parámetros

Niveles: **C** código, **P** país, **I** instalación, **M** municipalidad, **O** obra o punto. La
columna "Cambia desde" dice el nivel más bajo que puede fijar el valor. "Privacidad" indica el
único sentido permitido: ↓ solo bajar, ↑ solo subir. "Solo código" se cambia por pull request.

| Clave | Por defecto | Rango | Cambia desde | Privacidad | Origen |
|---|---|---|---|---|---|
| `captura.radio_validacion_m` | 25 m | 20–30 m | O (punto) | | 001 FR-003 |
| `captura.espera_gps_s` | 30 s | 10–60 s | M | | 001 FR-003 |
| `captura.disparo_manual_tras_s` | 20 s | 10–60 s | M | | 001 FR-009 |
| `captura.tolerancia_rumbo_grados` | ±10° | ±5–20° | O (punto) | | 001 Assumptions |
| `captura.tolerancia_inclinacion_grados` | ±5° | ±2–10° | O (punto) | | 001 Assumptions |
| `captura.fotos_por_telefono_punto_dia` | 1 | 1 | Solo código | | 001 FR-017 |
| `captura.envio_pendiente_max_horas` | 24 h | 1–24 h | I | ↓ | 001 FR-018 |
| `difuminado.pendiente_max_horas` | 24 h | 1–24 h | I | ↓ | 002 FR-007 |
| `difuminado.margen_pct` | 25% | 25–50% | I | ↑ | 002 FR-002 |
| `difuminado.lado_max_px` | 2048 px | 1024–2048 px | I | ↓ | 002 FR-006 |
| `difuminado.peso_objetivo_kb` | 500 KB | 200–700 KB | I | | 002 FR-006 |
| `difuminado.umbral_caras` | 0,35 | 0,20–0,50 | P | ↓ | 002 research D-31 |
| `difuminado.umbral_placas` | 0,30 | 0,20–0,50 | P | ↓ | 002 research D-31 |
| `opinion.por_telefono_punto_semana` | 1 | 1 | Solo código | | Principio V |
| `opinion.minimo_publicar` | 10 | 10–50 | M | ↑ | Principio V, 003 FR-010 |
| `opinion.ventana_semanas` | 4 | 2–12 | M | | 003 FR-010, FR-022 |
| `opinion.temas_max_activos` | 8 | 3–12 | M | | 003 FR-005 |
| `opinion.temas_max_por_opinion` | 3 | 1–5 | M | | 003 FR-002 |
| `opinion.comentario_max_caracteres` | 280 | 140–500 | M | ↓ | 003 FR-002 |
| `opinion.huella_red_horas` | 48 h | 24–48 h | I | ↓ | 003 FR-019 |
| `opinion.coordinadas_min_iguales` | 20 | 10–100 | M | | 003 FR-011 |
| `opinion.coordinadas_max_redes` | 3 | 1–10 | M | | 003 FR-011 |
| `opinion.coordinadas_max_telefonos` | 5 | 1–20 | M | | 003 FR-011 |
| `panel.sesion_inactividad_min` | 30 min | 5–30 min | M | ↓ | 004 FR-004 |
| `panel.sesion_max_horas` | 12 h | 1–12 h | M | ↓ | 004 FR-004 |
| `panel.punto_sin_fotos_dias` | 14 días | 7–60 días | M | | 004 FR-006, 008 FR-012 |
| `panel.nota_rechazo_max_caracteres` | 280 | 0–500 | M | ↓ | 004 FR-008 |
| `panel.respuesta_max_caracteres` | 1000 | 280–2000 | M | ↓ | 004 FR-012 |
| `demo.reinicio_horas` | 6 h | 6 h | Solo código | | Principio II, 004 FR-026 |
| `auditoria.conservacion_anios` | 5 años | 2–10 años | M | | 004 FR-031 |
| `propuesta.distancia_max_m` | 300 m | 100–1000 m | O (obra) | | 005 FR-003 |
| `propuesta.duplicado_distancia_m` | 15 m | 5–50 m | M | | 005 FR-004 |
| `propuesta.duplicado_rumbo_grados` | 30° | 10–90° | M | | 005 FR-004 |
| `propuesta.por_telefono_obra_semana` | 1 | 1–3 | M | | 005 FR-011 |
| `propuesta.motivo_max_caracteres` | 200 | 100–500 | M | ↓ | 005 FR-001 |
| `propuesta.atrasada_dias` | 7 días | 3–14 días | M | | 005 Edge Cases, D-70 |
| `obra.puntos_max_activos` | 12 | 3–30 | O (obra) | | 005 FR-012 |
| `propuesta.cupo_retencion_semanas` | 2 semanas | 1–2 semanas | I | ↓ | 005 D-71 |
| `propuesta.codigo_consulta_dias` | 90 días | 30–180 días | M | ↓ | 005 D-66 |
| `punto.nombre_max_caracteres` | 60 | 30–80 | Solo código | | 005 FR-018 |
| `caso.pregunta_max_caracteres` | 500 | 200–1000 | M | ↓ | 006 FR-001 |
| `caso.preguntas_por_telefono_dia` | 3 | 1–10 | M | | 006 FR-014 |
| `caso.cierre_sin_reaccion_dias` | 14 días | 7–30 días | M | | 006 FR-012 |
| `caso.retencion_dias` | 90 días | 30–180 días | M | ↓ | 006 D-92 |
| `caso.respuesta_objetivo_dias` | 3 días | 1–10 días | M | | 006 D-92 |
| `ia.tiempo_max_s` | 30 s | 10–50 s | I | | 006 FR-018 |
| `ia.tope_mensual_usd` | 10 USD | 0–100 USD | M | | Principio VII |
| `ia.modelo_bedrock` | `us.amazon.nova-2-lite-v1:0` | Perfiles `us.*` con precio en el núcleo | I | | ADR 0010, 001 research D-10 |
| `ia.modelo_vertex` | `gemini-3.1-flash-lite` | Modelos de Vertex AI con precio en el núcleo | I | | 001 research D-10 |
| `publica.actualizacion_max_min` | 5 min | 1–15 min | I | | 007 FR-010 |
| `publica.racha_min_semanas` | 2 semanas | 2–12 semanas | M | | 007 D-108 |
| `publica.reducidas_por_corrida` | 200 | 50–500 | I | | 007 D-108 |
| `publica.reducida_ancho_px` | 480 px | 480 px | Solo código | | 007 D-96 |
| `publica.ampliada_ancho_px` | 1280 px | 1280 px | Solo código | | 007 D-96 |
| `publica.webp_calidad` | 70 | 70 | Solo código | | 007 D-98 |
| `webhook.reintentos_max_horas` | 24 h | 1–72 h | M | | 008 FR-011, D-127 |
| `webhook.rotacion_secreto_horas` | 24 h | 1–72 h | M | | 008 FR-015, D-127 |
| `webhook.tolerancia_marca_tiempo_min` | 5 min | 1–10 min | I | ↓ | 008 Edge Cases, D-127 |
| `api.limite_sin_clave_por_min` | 60 | 10–300 | I | | 008 FR-007, D-127 |
| `api.limite_con_clave_por_min` | 600 | 60–3000 | M | | 008 FR-007, D-127 |
| `webhook.timeout_envio_seg` | 10 s | 2–10 s | I | | 008 Clarifications (SSRF), D-112, D-114, D-127 |
| `obra.area_max_vertices` | 500 | 4–2000 | I | | 008 Clarifications (área), D-123, D-127 |
| `obra.area_max_km2` | 25 km² | 0,01–500 km² | I | | 008 Clarifications (área), D-123, D-127 |
| `cron.intervalo_horas` | 6 h | 6 h | Solo código | | ADR 0009 |
| `cron.llamadas_max_ventana` | 3 | 3 | Solo código | | ADR 0009 (límite de uso de `/api/cron`) |
| `fotos.cuarentena_max_dias` | 14 días | 7–14 días | M | ↓ | Nuevo (FR-019) |
| `fotos.aprobadas_tras_cierre_dias` | 1825 días (5 años) | 365–1825 días | M | ↓ | Nuevo (FR-019) |
| `fotos.aviso_por_vencer_dias` | 3 días | 1–7 días | M | | Nuevo (FR-019) |

Los plazos de `fotos.*` quedan pendientes de confirmación legal en el piloto.

### Key Entities

- **Parámetro**: entrada del catálogo con clave, tipo, unidad, valor por defecto, rango, nivel
  más bajo que lo cambia, sentido de privacidad y explicación es/en. Vive en el código.
- **Valor configurado**: valor de un parámetro fijado en un nivel (país, instalación,
  municipalidad, obra o punto), con un rango estrechado opcional, quién lo fijó y cuándo.
- **Perfil de país**: archivo versionado con ley y enlace a la política, emergencias,
  identificador oficial de obra, zona horaria, idioma principal, detector de placas vigente y
  valores de parámetros del país.
- **Operador de la instalación**: persona con el rol de operación, fuera de toda municipalidad,
  con doble factor obligatorio, códigos de recuperación guardados solo como hash, estado (invitado,
  activo o de baja) y quién lo invitó.
- **Municipalidad**: nombre, país, marca de demostración (fija desde su creación) y
  administradoras (amplía la 004).
- **Entrada de auditoría de la instalación**: operador, acción, objetivo, motivo y fecha.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: El 100% de los números de comportamiento de las especificaciones 001 a 008 está en
  el catálogo y las especificaciones citan su clave (verificado con una búsqueda en el CI).
- **SC-002**: El 100% de los intentos de fijar un valor fuera de rango o hacia menos privacidad se
  rechaza, en un conjunto de pruebas que cubre cada parámetro del catálogo.
- **SC-003**: El 100% de los intentos del operador de leer opiniones, comentarios, preguntas,
  casos o fotos sin aprobar falla.
- **SC-004**: El 100% de los cambios de valor tiene su entrada de auditoría completa y se aplica
  en la siguiente acción.
- **SC-005**: Una administradora encuentra y cambia un parámetro en menos de 1 minuto en el 80%
  de los casos.
- **SC-006**: Agregar un país nuevo requiere solo un archivo de perfil y sus textos, sin cambiar
  el código (verificado con un perfil de demostración).
- **SC-007**: En pruebas con el reloj adelantado, el 100% de las fotos se borra a tiempo según
  su plazo, y ninguna foto de una obra activa se borra por el plazo posterior al cierre.
- **SC-008**: El 100% de los intentos de dar de baja al último operador activo falla, y el 100%
  de las altas de operadores aparece como aviso a los demás operadores en su siguiente ingreso.

## Assumptions

- El MVP incluye solo el perfil de Perú. Otros países se suman por pull request.
- El comando de instalación lo corre quien tiene acceso a la infraestructura de la instalación;
  no lo corre ningún agente (principio XII).
- El cierre de una obra lo registra la municipalidad en el panel o llega por la API (008).
- Los valores por defecto del inventario son los que ya usan las especificaciones 001 a 008; esta
  especificación no cambia ningún comportamiento, solo lo hace configurable dentro de un rango.
  Los únicos valores nuevos son los plazos de conservación de fotos y el modelo de Vertex AI
  (001 research D-10).
- Los rangos se eligen para que ningún valor rompa los principios I a V ni los límites de la
  plataforma (por ejemplo, `ia.tiempo_max_s` queda por debajo del tiempo máximo de una función).
- La semana va de lunes a domingo en la zona horaria del perfil de país.
- Los textos del catálogo de parámetros viven en el catálogo de mensajes es/en.
- Pendiente del piloto: el oficial de datos o el área legal de cada municipalidad confirma los
  plazos de conservación de fotos (`fotos.cuarentena_max_dias` y
  `fotos.aprobadas_tras_cierre_dias`), como el de la auditoría (especificación 004); mientras
  tanto valen los valores por defecto.
- Los detalles internos de los algoritmos que no cambian lo que se promete (tamaños de
  procesamiento, umbral de IoU, calidad de codificación, tiempos de estabilidad) no son
  parámetros: quedan en el código con nombre y prueba (001/research.md D-17).
- `TAMANO_TRAMO_CSV` (100 filas por tramo de la carga CSV, `packages/domain/src/csv-obras.ts`) y
  `TAMANO_LOTE_ENVIOS` (25 envíos de webhook por pasada del despachador,
  `server/src/webhooks/despachador.ts`) son constantes internas de protocolo y de trabajo de la
  especificación 008: reparten el trabajo en pedidos cortos sin cambiar lo que se acepta ni lo que
  ven los vecinos, por lo que quedan fuera del catálogo (008 Complexity Tracking).
