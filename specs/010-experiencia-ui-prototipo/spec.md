# Feature Specification: Experiencia de UI alineada con el prototipo

**Feature Branch**: `010-experiencia-ui-prototipo`

**Created**: 2026-12-20

**Status**: Draft

**Input**: User description: "010 · Experiencia de UI alineada con el prototipo. (1) Sistema de
diseño y marca: tokens globales con la paleta final del prototipo, radios, espaciados, puntos de
quiebre, foco accesible y movimiento reducido; tipografías autoalojadas (Space Grotesk, Inter, Noto
Sans Mono) sin servicios externos; nombre ObraVecina como texto vivo junto al icono del kit; iconos
de la PWA generados en local; componentes base reutilizables; y el sistema aplicado a las vistas
públicas, al panel municipal y a la operación de la instalación. (2) Alta del doble factor
compartida, con QR generado en el navegador, clave agrupada con botón Copiar y `no-store` en las
respuestas del alta. (3) Guía estática `/como-funciona` con flujo de 5 pasos, salvaguardas reales,
glosario y tarjeta «Pruébalo». (4) Dos ajustes de servidor sin migraciones: lista pública de obras
para el inicio y la marca `demostracion` en la página pública de la obra. (5) Limpieza de dos
frases desfasadas de la 009. Fuera de alcance: todo lo que pida migraciones, KPIs nuevos, SMS, voz,
ubicación redondeada, conteo de trabajadores, sentimiento por mensaje, plantillas sin aprobación y
sincronización con sistemas oficiales."

## Clarifications

### Session 2026-12-20

Decisiones tomadas al revisar el código de la 001 a la 009 (sin preguntas abiertas):

- Q: ¿Dónde vive la lista pública de obras? → A: En la familia pública de la 007
  (`/api/v1/publica/obras`), no en `/api/v1/obras`. `/v1/obras/*` es la API de integración de la
  008, con documento OpenAPI publicado y pruebas que comparan sus rutas; la familia `publica` ya
  lee solo instantáneas, sin cookies, con caché pública y CORS abierto, que es lo que pide el
  inicio. Ver «Choques con 001–009» en [plan.md](./plan.md).
- Q: ¿Dónde se añade `demostracion`? → A: Dentro de `obra` en la respuesta de
  `GET /api/v1/publica/obras/{cui}` (007). Sale de la instantánea, igual que el resto de esa
  respuesta; la base ya tiene `municipalidades.es_demostracion`, legible por `anon`.
- Q: ¿Qué muestra el panel de la evidencia del borrador de IA? → A: Solo lo que la respuesta del
  panel ya trae: texto, idioma, «fuera de tema», «idioma no soportado», modelo y fecha. El
  servidor guarda `fuentes` (`ficha` y `pf:<id>`), pero no las devuelve y no existe ningún
  verificador de cifras. La 010 no promete citas ni verificación.
- Q: ¿Chips `[DNI]` y `[CELULAR]`? → A: No existen. El filtro de datos personales (006 FR-013)
  guarda un único marcador por idioma, `[dato oculto]` / `[hidden]`, sin el tipo de dato. La 010
  muestra ese marcador como chip; distinguir el tipo exigiría cambiar el filtro y los datos
  guardados, y queda fuera.
- Q: ¿Cuántas obras por página? → A: Un tamaño fijo del contrato (12), como `POR_PAGINA` de la
  009 en las listas de operación. Un parámetro de catálogo nuevo exigiría una migración de
  `parametros_defecto`, y la 010 no tiene migraciones.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Una identidad visual clara, propia y accesible (Priority: P1)

Una vecina abre ObraVecina en un Android de gama media con datos móviles. Ve el icono y el nombre
ObraVecina, colores sobrios y legibles, letras que cargan desde la propia aplicación (también sin
conexión) y botones fáciles de tocar. Quien usa teclado ve siempre dónde está el foco, y quien pide
menos movimiento no ve animaciones.

**Why this priority**: Todo lo demás de la 010 se apoya en esta base. Sin ella, cada pantalla
inventa sus estilos y el resultado no es coherente ni verificable.

**Independent Test**: Con solo la base aplicada al marco de la app (cabecera, pie, nombre e icono),
se instala la PWA, se corta la red y se recarga: el icono, el nombre y las letras se ven igual, el
registro de red no muestra pedidos a otros dominios, y las pruebas de accesibilidad pasan.

**Acceptance Scenarios**:

1. **Given** la app recién instalada como PWA, **When** se mira la pantalla de inicio del
   teléfono, **Then** aparece el icono del kit (también en la versión adaptable de Android y en
   iOS) con el nombre ObraVecina.
2. **Given** cualquier pantalla, **When** se carga con la red cortada después de una primera
   visita, **Then** las letras son las mismas que con conexión y no hay pedidos a otros dominios.
3. **Given** el selector ES/EN, **When** se cambia el idioma, **Then** el nombre del producto y
   cualquier texto del marco cambian por el catálogo, sin textos fijos en imágenes.
4. **Given** una persona que navega con teclado, **When** recorre enlaces, botones y campos,
   **Then** cada uno muestra un foco visible con contraste suficiente.
5. **Given** el sistema operativo con «reducir movimiento», **When** se abre cualquier pantalla,
   **Then** no hay transiciones ni animaciones.

---

### User Story 2 - Configurar el doble factor escaneando un QR (Priority: P1)

Una funcionaria entra por primera vez al panel municipal (o una persona de operación al panel de
operación, o alguien a quien le reiniciaron el factor). En lugar de copiar a mano una clave larga,
escanea un código QR con su app autenticadora. Si no puede escanear, abre «¿No puedes escanear?»,
ve la clave en bloques de 4 caracteres y la copia con un botón. Luego escribe el código de 6
dígitos.

**Why this priority**: El doble factor es obligatorio (principio II). Hoy el alta muestra solo la
clave como texto y fue el punto más difícil en la verificación en `preview` de la 009.

**Independent Test**: En el stack local, se crea una administradora invitada, se entra, se escanea
el QR con una app autenticadora real y el código que muestra la app abre la sesión. Lo mismo en
`/operacion/entrar` y tras un reinicio de factor.

**Acceptance Scenarios**:

1. **Given** una cuenta sin factor configurado, **When** entra con correo y contraseña, **Then**
   ve un QR de unos 200 px con margen blanco y un nombre accesible en su idioma, y el campo de 6
   dígitos queda debajo, separado.
2. **Given** el QR, **When** se escanea con una app autenticadora, **Then** la app registra la
   cuenta como «ObraVecina» con el correo de la persona.
3. **Given** el bloque «¿No puedes escanear?», **When** se abre, **Then** muestra la clave en
   grupos de 4 caracteres y un botón Copiar que copia la clave sin espacios y avisa que la copió.
4. **Given** el alta en `/panel/entrar` o en `/operacion/entrar`, **When** se observa la red,
   **Then** el QR se arma en el navegador: la clave no sale hacia ningún otro servicio y la
   respuesta del servidor que la trae lleva `Cache-Control: no-store`.
5. **Given** una administradora a la que le reiniciaron el factor (009 US4), **When** vuelve a
   entrar, **Then** ve el mismo alta con QR.

---

### User Story 3 - Encontrar una obra desde el inicio y saber si es de demostración (Priority: P1)

Un vecino abre la página de inicio y ve tarjetas de obras reales de la instalación (nombre, CUI,
municipalidad, estado), un buscador por CUI y enlaces al mapa y a «Cómo funciona». Al abrir una obra
de la municipalidad de demostración, ve una franja que dice «Municipalidad de demostración · datos
ficticios».

**Why this priority**: Hoy el inicio es solo un título y dos frases. Sin una entrada a las obras,
la app no se entiende ni se puede probar; y sin la franja, una persona podría tomar los datos de
demostración por reales.

**Independent Test**: Con las semillas de demostración, el inicio muestra las obras visibles en
tarjetas; buscar un CUI válido lleva a su página; la página de una obra de demostración muestra la
franja y la de otra municipalidad no.

**Acceptance Scenarios**:

1. **Given** obras activas o terminadas, **When** se abre `/`, **Then** se ven en tarjetas con
   nombre, CUI, municipalidad, estado y la marca de demostración cuando corresponde, en páginas
   de 12.
2. **Given** una obra inactiva, **When** se abre `/`, **Then** no aparece.
3. **Given** el buscador, **When** se escribe un CUI con el formato del perfil del país, **Then**
   se abre `/obras/{cui}`; **When** el formato no vale, **Then** se explica el formato sin salir.
4. **Given** una obra de la municipalidad de demostración, **When** se abre su página pública,
   **Then** aparece la franja «Municipalidad de demostración · datos ficticios».
5. **Given** una obra de cualquier otra municipalidad, **When** se abre su página, **Then** no hay
   franja.
6. **Given** que no hay obras visibles o no hay conexión, **When** se abre `/`, **Then** se ve un
   estado vacío que explica la situación, con el buscador y el enlace a «Cómo funciona».

---

### User Story 4 - Entender cómo funciona antes de participar (Priority: P2)

Una persona que llega por primera vez abre «Cómo funciona» y lee, en lenguaje claro, los 5 pasos
(llegar al punto, tomar la foto, opinar, la municipalidad modera y responde, seguir el avance), las
salvaguardas que de verdad tiene el sistema, un glosario de términos de obra pública peruana y una
tarjeta «Pruébalo» que lleva a obras de demostración.

**Why this priority**: Explica la propuesta y da confianza, pero la app funciona sin ella.

**Independent Test**: Se abre `/como-funciona` en español y en inglés, sin conexión después de una
primera visita; las cifras de las salvaguardas coinciden con el catálogo de parámetros y la tarjeta
«Pruébalo» abre una obra de demostración.

**Acceptance Scenarios**:

1. **Given** `/como-funciona`, **When** se abre, **Then** muestra 5 pasos numerados, las
   salvaguardas, el glosario y la tarjeta «Pruébalo», todo desde el catálogo es/en.
2. **Given** las salvaguardas, **When** se leen, **Then** citan valores del catálogo
   (`opinion.por_telefono_punto_semana`, `opinion.minimo_publicar`, `ia.tope_mensual_usd`) y no
   números escritos en el texto.
3. **Given** una instalación con municipalidad de demostración, **When** se pulsa «Pruébalo»,
   **Then** se abre una obra de demostración; **When** no hay ninguna, **Then** la tarjeta no
   aparece.
4. **Given** la guía, **When** se busca un reproductor de guion, un modo demostración global o un
   texto por municipalidad, **Then** no existe.

---

### User Story 5 - Vistas públicas con el sistema de diseño (Priority: P2)

Las pantallas de los vecinos (mapa, página de la obra, preguntar, preguntas frecuentes, mis casos,
detalle del caso, denuncia, emergencia, captura en el punto, opinión y propuestas) usan los mismos
componentes: tarjetas, chip de CUI, insignias de estado, barras de avance, avisos y estados vacíos.
El comportamiento no cambia.

**Why this priority**: Es la mayor parte de la superficie visible, pero depende de US1 y no cambia
lo que la app hace.

**Independent Test**: Las pruebas existentes de cada pantalla pasan sin cambiar sus expectativas de
comportamiento; las pruebas de accesibilidad automáticas no encuentran infracciones nuevas; una
revisión visual a 360 px y a 1280 px muestra los componentes base.

**Acceptance Scenarios**:

1. **Given** cualquier vista pública, **When** se abre a 360 px de ancho, **Then** no hay
   desplazamiento horizontal y los controles táctiles miden al menos 44 × 44 px.
2. **Given** una lista sin elementos (casos, propuestas, pendientes), **When** se abre, **Then**
   se ve el estado vacío común con un texto que dice qué hacer.
3. **Given** cualquier vista pública, **When** se comparan los flujos antes y después, **Then**
   los pasos, los textos de error y los envíos son los mismos.

---

### User Story 6 - Panel municipal y operación con el sistema de diseño (Priority: P3)

La funcionaria trabaja en un panel con navegación en píldoras, chips para los datos ocultados,
tarjetas de evidencia fotográfica, el fragmento para insertar con botón Copiar, avisos y ajustes
con el mismo estilo. La persona de operación ve su panel con el mismo sistema, sin ningún contenido
de los vecinos.

**Why this priority**: Mejora el trabajo diario, pero el panel y la operación ya funcionan.

**Independent Test**: Las pruebas existentes del panel y de la operación pasan; el panel de
operación no importa ningún componente que muestre contenido ciudadano; una revisión visual
confirma la navegación en píldoras y los chips.

**Acceptance Scenarios**:

1. **Given** el panel, **When** se navega entre secciones, **Then** la sección actual se marca
   como página actual para lectores de pantalla y se ve como píldora activa.
2. **Given** una pregunta con datos ocultados, **When** se muestra en el panel, **Then** cada
   `[dato oculto]` / `[hidden]` se ve como chip con un nombre accesible que explica que el dato se
   ocultó.
3. **Given** el borrador de IA de un caso, **When** se muestra, **Then** lleva la etiqueta de IA,
   el modelo y la fecha, y nada que sugiera citas o cifras verificadas.
4. **Given** `/operacion`, **When** se usa cualquier pantalla, **Then** no aparece ni se pide
   contenido de vecinos, igual que en la 009.

---

### Edge Cases

- El navegador no permite el portapapeles: el botón Copiar avisa que no pudo copiar y la clave
  sigue visible para copiarla a mano.
- La librería del QR no carga (sin conexión en el primer ingreso): se muestra directamente el
  bloque «¿No puedes escanear?» abierto, y el alta sigue funcionando con la clave.
- Correos con `+`, tildes o mayúsculas: el nombre de la cuenta en la app autenticadora queda
  codificado y legible.
- Una instantánea guardada antes de la 010 no tiene `demostracion`: la respuesta pública trata
  la falta como `false` hasta la siguiente regeneración, que la tarea programada hace dentro de
  su plazo de frescura.
- Una obra pasa a inactiva entre dos páginas de la lista: deja de aparecer sin romper la página
  siguiente.
- Pantallas muy angostas (320 px) o texto ampliado al 200%: el contenido se reacomoda sin
  cortarse.
- El sistema pide colores forzados (alto contraste de Windows): bordes y foco siguen visibles.
- El icono de 512 px tiene esquinas transparentes: el icono adaptable de Android usa una versión
  a sangre, para que no aparezcan esquinas blancas.

## Requirements *(mandatory)*

### Functional Requirements

**Sistema de diseño y marca**

- **FR-001**: La app MUST tener un único conjunto de tokens de diseño globales (colores de la
  paleta final del prototipo, radios, espaciados, tamaños de letra, puntos de quiebre, foco y
  sombras), definido en [contracts/tokens.md](./contracts/tokens.md). Ningún componente MUST usar
  colores literales fuera de ese conjunto.
- **FR-002**: Todo par de texto y fondo que use la app MUST cumplir contraste WCAG 2.2 AA (4,5:1 en
  texto normal, 3:1 en texto grande y en bordes de controles y foco).
- **FR-003**: Todo elemento enfocable MUST mostrar un foco visible con al menos 2 px de grosor y
  contraste 3:1, también con colores forzados.
- **FR-004**: Con «reducir movimiento» activado, la app MUST NOT mostrar transiciones ni
  animaciones.
- **FR-005**: Las tres familias tipográficas MUST servirse desde el propio origen de la app y
  quedar disponibles sin conexión. La app MUST NOT pedir nada a servicios de fuentes externos
  (principio I y modo sin conexión).
- **FR-006**: El nombre del producto MUST mostrarse como texto del catálogo (`app.nombre`) junto al
  icono, nunca dentro de una imagen.
- **FR-007**: La PWA MUST declarar iconos de 192 y 512 px, un icono adaptable a sangre de 512 px,
  un icono de inicio para iOS de 180 px opaco y un favicon, todos derivados del icono del kit y
  generados en local; y los colores de tema `#071A3A` y de fondo `#F5F7FB`.
- **FR-008**: La app MUST NOT incluir el logotipo horizontal del kit, ningún archivo con el texto
  «Portal Ciudadano de Obras» / «Citizen Works Portal», nombres de lugares reales ni sellos de
  terceros del prototipo (principio X).
- **FR-009**: La app MUST ofrecer componentes base reutilizables (cabecera y pie, tarjeta, chip de
  CUI, insignia, barra de avance, aviso, estado vacío, navegación en píldoras y botones) con altura
  táctil mínima de 44 px, descritos en [contracts/componentes.md](./contracts/componentes.md).

**Alta del doble factor**

- **FR-010**: El panel municipal y el panel de operación MUST usar el mismo componente de alta del
  doble factor, también para el alta que sigue a un reinicio de factor (009 US4).
- **FR-011**: El alta MUST mostrar un QR de unos 200 px con margen blanco y nombre accesible del
  catálogo, armado en el navegador con la URI `otpauth://totp/ObraVecina:<correo>?secret=<clave>&issuer=ObraVecina`
  (ver [contracts/alta-totp.md](./contracts/alta-totp.md)). La clave MUST NOT enviarse a ningún
  servicio ni guardarse en el navegador.
- **FR-012**: El alta MUST ofrecer «¿No puedes escanear?» con la clave en grupos de 4 caracteres y
  un botón Copiar que copia la clave sin espacios y anuncia el resultado.
- **FR-013**: La respuesta `202` con `paso: 'configurar'` de `POST /api/v1/panel/sesion` y de
  `POST /api/v1/operacion/sesion` MUST llevar `Cache-Control: no-store`, sin `Set-Cookie`, con una
  prueba en cada ruta. La forma `{ paso, secreto }` MUST NOT cambiar.
- **FR-014**: El componente del QR MUST cargarse aparte, de modo que las pantallas de los vecinos
  no descarguen su código.

**Inicio, lista de obras y franja de demostración**

- **FR-015**: El servidor MUST ofrecer `GET /api/v1/publica/obras`, una lista pública paginada de
  las obras visibles (activas o terminadas), leída solo de las instantáneas públicas y sujeta a
  row-level security, sin cookies, con la caché pública de la 007 (ver
  [contracts/publica.openapi.yaml](./contracts/publica.openapi.yaml)).
- **FR-016**: Cada obra de la lista MUST traer solo CUI, nombre, estado, municipalidad,
  `demostracion` y datos ya públicos de su instantánea (cantidad de puntos y fecha de la última
  foto aprobada). Nunca comentarios, casos, propuestas ni datos de control de la instantánea.
- **FR-017**: `GET /api/v1/publica/obras/{cui}` MUST incluir `obra.demostracion` (booleano), tomado
  de la marca de la municipalidad al regenerar la instantánea; la falta en instantáneas antiguas
  MUST leerse como `false`.
- **FR-018**: La página pública de una obra de demostración MUST mostrar la franja «Municipalidad de
  demostración · datos ficticios»; ninguna otra obra MUST mostrarla.
- **FR-019**: La página de inicio MUST mostrar las tarjetas de la lista, un buscador por CUI que
  valida con el patrón del perfil de país vigente, y enlaces a `/mapa` y `/como-funciona`, con
  estado vacío y aviso sin conexión.
- **FR-020**: Ningún cambio de la 010 MUST requerir migraciones, ni cambiar la respuesta de la API
  de integración de la 008.

**Guía**

- **FR-021**: La app MUST tener la ruta `/como-funciona`, estática en el cliente y en es/en, con 5
  pasos, salvaguardas, glosario y tarjeta «Pruébalo» (ver
  [contracts/pantallas.md](./contracts/pantallas.md)).
- **FR-022**: Las cifras de las salvaguardas MUST leerse del catálogo de parámetros; ningún número
  de comportamiento MUST escribirse en los textos (principio XIII).
- **FR-023**: La tarjeta «Pruébalo» MUST enlazar solo a obras con `demostracion = true` de la lista
  pública, y ocultarse si no hay ninguna. MUST NOT existir modo demostración global, reproductor de
  guion ni claves nuevas por municipalidad.

**Aplicación del sistema**

- **FR-024**: Las vistas públicas (inicio, `/mapa`, `/obras/:cui`, `/obras/:cui/preguntar`,
  `/obras/:cui/preguntas-frecuentes`, `/casos` con su detalle, denuncia, emergencia,
  `/p/:codigo/captura`, opinión y propuestas) MUST usar los componentes base sin cambiar su
  comportamiento ni sus pruebas de comportamiento.
- **FR-025**: El panel municipal MUST usar navegación en píldoras con página actual anunciada,
  chips para `[dato oculto]` / `[hidden]`, tarjetas de evidencia fotográfica, el fragmento para
  insertar con botón Copiar, avisos y ajustes con los componentes base.
- **FR-026**: El borrador de IA del panel MUST mostrar solo lo que la respuesta ya trae (texto,
  idioma, fuera de tema, idioma no soportado, modelo y fecha) con una etiqueta de IA; MUST NOT
  mostrar citas, fuentes ni verificación de cifras (principio IV).
- **FR-027**: El panel de operación MUST usar los componentes base y MUST NOT importar ni mostrar
  componentes de contenido ciudadano; su aislamiento de la 009 MUST seguir igual.
- **FR-028**: Todo texto visible o leído por lectores de pantalla que agregue la 010 MUST estar en
  los catálogos es y en (principio IX); la regla `obravecina/sin-textos-fijos` MUST seguir pasando.

**Limpieza**

- **FR-029**: El registro de construcción y las verificaciones de la 009 MUST dejar de decir que
  faltan tareas o corridas de Marco que ya se hicieron en `preview` el 2026-12-20.
- **FR-030**: La licencia del icono (Apache-2.0, como el resto del repositorio) y la de las
  tipografías (SIL OFL 1.1) MUST registrarse en el plan y en el registro de construcción.

### Key Entities

- **Token de diseño**: nombre, valor y uso (color, radio, espacio, letra, quiebre, foco). Fuente
  única del aspecto de la app.
- **Obra en lista**: vista pública reducida de una instantánea: CUI, nombre, estado,
  municipalidad, demostración, cantidad de puntos y fecha de la última foto.
- **Alta del doble factor**: correo escrito por la persona y clave entregada por el servidor; con
  ellos el navegador arma la URI y el QR, sin guardarlos.
- **Paso de la guía / término del glosario**: textos del catálogo es/en, sin datos de servidor
  salvo los valores del catálogo de parámetros.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 0 pedidos a dominios ajenos al de la app al cargar cualquier pantalla, con o sin
  conexión.
- **SC-002**: 100% de los pares de color usados cumplen WCAG 2.2 AA, y las pruebas automáticas de
  accesibilidad de las pantallas públicas no encuentran infracciones nuevas.
- **SC-003**: Una persona que nunca configuró un doble factor termina el alta con QR en menos de 2
  minutos (medido a mano en el stack local).
- **SC-004**: El código que descarga la página de inicio crece como mucho 15% frente a la 009, sin
  contar las tipografías; el código del QR no está en esa descarga.
- **SC-005**: Desde el inicio, una persona llega a la página de una obra en 2 toques o menos.
- **SC-006**: 100% de las pruebas de comportamiento existentes de la 001 a la 009 pasan sin cambiar
  lo que verifican.
- **SC-007**: 0 textos fijos nuevos en `apps/web` y catálogos es/en con las mismas claves.

## Alcance y fuera de alcance

### Frontera de núcleo abierto (Open Core) y extensiones externas

Esta subsección fija qué vive en este repositorio público y qué se construye fuera de él. No cambia
ningún FR ni SC, no agrega código de aplicación y no modifica el alcance de la 010.

**Núcleo público (Apache-2.0, en este repositorio):**

- Experiencia ciudadana, panel municipal y `/operacion` como aplicación autónoma, ejecutable de
  extremo a extremo.
- Aislamiento de roles y de datos (`ov_operacion`, RLS) y privacidad local (difuminado ONNX en el
  cliente).
- Flujo base de casos y preguntas frecuentes, con aprobación humana.
- Ingesta genérica por API y CSV, y especificación de webhooks firmados (008).
- Alcance de la 010: `tokens.css`, tipografías autoalojadas, iconos, `/como-funciona`, `AltaTotp`
  con QR local, `GET /v1/publica/obras` y `demostracion: boolean` en `GET /v1/publica/obras/{cui}`.

**Extensiones fuera del núcleo público (repositorios externos, integradas por la API y el CSV de
la 008 y por sus webhooks):**

- Conectores automatizados hacia sistemas externos de contratación o de seguimiento de obra, por
  ejemplo sincronizaciones específicas de un país.
- Inteligencia y analítica avanzada: verificación automatizada de cifras, detección de anomalías o
  paralizaciones, analítica comparativa entre municipalidades y tableros ejecutivos de SLA y riesgo.
- Capa de operación comercial como servicio: aprovisionamiento multi-tenant automatizado,
  facturación, empaquetados regulatorios por país y runbooks de operación gestionada.

**Regla de arquitectura:** las extensiones consumen el núcleo solo por los contratos públicos (la
API y el CSV de la 008 y sus webhooks firmados) y por los puertos de adaptadores
(`packages/adapters-*`). No requieren bifurcar el núcleo ni poner secretos o lógica propietaria en
este repositorio (principios VI y X).

## Assumptions

- La referencia visual es el prototipo entregado por Marco (tema claro). El tema oscuro del
  prototipo queda fuera de la 010.
- El icono del kit es obra del proyecto y se publica bajo Apache-2.0, como el resto del
  repositorio; solo se copian los tres archivos de icono sin texto.
- Space Grotesk, Inter y Noto Sans Mono se usan bajo SIL OFL 1.1, compatible con la revisión de
  dependencias del CI (que solo niega licencias copyleft fuertes).
- Para español e inglés basta el subconjunto latino de las tipografías.
- La municipalidad de demostración ya existe en las semillas y su marca no cambia después de
  creada (principio II); por eso `demostracion` puede vivir en la instantánea.
- La 010 no agrega parámetros al catálogo: el tamaño de página de la lista es un valor del
  contrato, como en la 009.
- Las pruebas visuales se hacen a mano; la 010 no agrega pruebas E2E de UI.
