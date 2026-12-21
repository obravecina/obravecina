# Feature Specification: Mapa y panel más claros

**Feature Branch**: `013-ui-mapa-panel`

**Created**: 2026-12-21

**Status**: Draft

**Input**: User description: "013 · UI de /mapa y /panel, solo frontend y CSS (cero cambios de
backend y base). /mapa: selector Por obra | Cercanos (Por obra por defecto sin GPS o lejos;
Cercanos ordenado por distancia cuando está cerca), cabecera única por obra (nombre + Ver la obra +
Proponer un punto) con filas compactas sin duplicar la tarjeta abierta, barra «Mapa sin conexión»
discreta en una línea («Disponible sin conexión · 4,7 MB — Guardar»), dos columnas en escritorio
(~60 % mapa / ~40 % lista y tarjeta, apilado en el teléfono) y atribución compacta en una línea
junto a (i). /panel (Preguntas de vecinos): una fila de 3–4 secciones (Obras, Cargar obras (CSV) y
Configuración, que agrupa General, Canales y palabras clave, API, Webhooks y Auditoría), 3
mini-KPI (por atender, derivados, vencidos), filtros Todos | Atención personal | Por atender con
emergencias y peligro arriba y un acento rojo sutil, filas tipo tabla con Abrir fijo a la derecha,
un solo chip de categoría en lugar de chips redundantes (Peligro, Denuncia, Sensible), etiqueta
EN/ES cuando el idioma de la pregunta difiere del panel y franja ámbar suave del modo demostración."

## Clarifications

### Session 2026-12-21

- Q: ¿Qué umbral decide «Cercanos»? → A: `estadoUbicacion` y `UMBRAL_LEJOS_M` de `/mapa`, como la
  011. «Cercanos» solo está disponible con el estado `ok`; con `sin_ubicacion`, `esperando` o
  `lejos` el selector queda en «Por obra» y «Cercanos» se ve deshabilitado con su motivo.
- Q: ¿Qué pasa si la ubicación llega después de elegir? → A: La elección de la persona manda. El
  valor por defecto solo se aplica mientras la persona no tocó el selector.
- Q: ¿«Cercanos» muestra todos los puntos? → A: Solo los que están a `UMBRAL_LEJOS_M` o menos,
  ordenados de menor a mayor distancia. Los demás siguen en «Por obra».
- Q: ¿Se envía la ubicación para ordenar? → A: No. El orden se calcula en el teléfono; la consulta
  sigue pidiendo el rectángulo visible del mapa (001 FR-004).
- Q: ¿Dónde va «Funcionarios» en el panel? → A: Es la cuarta sección, solo para quien la ve hoy. La
  fila queda: Obras · Cargar obras (CSV) · Funcionarios · Configuración. Sin permiso, cada sección
  desaparece como hoy.
- Q: ¿Cambian las rutas del panel? → A: No. Se agrupan en la navegación, pero `/panel/integracion/*`,
  `/panel/configuracion/preguntas` y `/panel/auditoria` siguen igual (enlaces y pruebas no se
  rompen). «Configuración» queda activa en todas esas rutas y muestra una subnavegación.
- Q: ¿Cómo se calculan los mini-KPI? → A: Con `GET …/casos/totales`, que ya existe: «por atender» =
  `abierto` + `en_revision` + `atencion_personal`; «derivados» = `boton` + `lista` + `indeterminado`
  de `derivadosPorBarrera` (el detalle por barrera sigue visible debajo); «vencidos» = `vencidos`.
- Q: ¿Cómo se consolida el chip de categoría? → A: Un solo chip con la categoría más grave, en este
  orden: Emergencia, Peligro, Denuncia, Sensible. Las demás categorías del caso se leen en el
  nombre accesible de la fila y en el detalle. Los estados (Atención personal, Vencido, Idioma no
  soportado) siguen siendo chips aparte.
- Q: ¿Qué es «emergencias y peligro arriba»? → A: Las filas con `via = 'emergencia'` o
  `marca = 'peligro'` van primero, conservando dentro de cada grupo el orden que ya da el servidor.
  Llevan un borde izquierdo rojo sutil y el chip con texto (no solo color).
- Q: ¿Cuándo aparece la etiqueta de idioma? → A: Cuando el idioma de la pregunta (`caso.idioma`)
  no coincide con el idioma actual del panel: muestra `EN` o `ES`, con un nombre accesible completo
  («Pregunta en inglés»).
- Q: ¿Qué es «Disponible sin conexión · 4,7 MB»? → A: El tamaño que ya calcula
  `sondearRemoto` (`ControlSinConexion`). Sin tamaño conocido, la barra dice «Disponible sin
  conexión — Guardar».

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Elegir un punto por obra o por cercanía (Priority: P1)

Un vecino abre `/mapa` en la calle. Como está cerca, ve «Cercanos» elegido: la lista empieza por el
punto más próximo, con su distancia. Otra persona, sin GPS, ve «Por obra»: una cabecera por obra con
«Ver la obra» y «Proponer un punto», y debajo filas compactas con cada punto.

**Why this priority**: Hoy la lista repite la obra y el enlace «Proponer» en cada punto y no se
ordena por cercanía, aunque el teléfono sepa la distancia.

**Independent Test**: Con las semillas de demostración, una ubicación a 200 m de un punto muestra
«Cercanos» con la lista ordenada; con el permiso denegado muestra «Por obra» con una cabecera por
obra y sin enlaces repetidos.

**Acceptance Scenarios**:

1. **Given** la ubicación disponible y a `UMBRAL_LEJOS_M` o menos del punto más cercano, **When**
   se abre `/mapa`, **Then** «Cercanos» está elegido y la lista va de menor a mayor distancia.
2. **Given** sin ubicación o lejos, **When** se abre `/mapa`, **Then** «Por obra» está elegido y
   «Cercanos» se ve deshabilitado con su motivo.
3. **Given** «Por obra», **When** se mira la lista, **Then** cada obra tiene una sola cabecera con su
   nombre, «Ver la obra» y «Proponer un punto» (si la obra tiene CUI), y sus puntos van en filas
   compactas.
4. **Given** un punto elegido con su tarjeta abierta, **When** se mira su fila, **Then** la fila se
   resalta sin repetir el contenido de la tarjeta.
5. **Given** que la persona eligió «Por obra», **When** llega la ubicación, **Then** el selector no
   cambia solo.

---

### User Story 2 - Un mapa ordenado en escritorio y en el teléfono (Priority: P2)

En escritorio, el mapa ocupa la izquierda (~60 %) y la tarjeta y la lista la derecha (~40 %). En el
teléfono se apilan. La copia sin conexión ocupa una sola línea discreta y la atribución del mapa
también, con un botón (i) que despliega los créditos completos.

**Why this priority**: Hoy el bloque «Mapa sin conexión» y el pie empujan la lista hacia abajo y el
mapa usa todo el ancho en pantallas grandes.

**Independent Test**: A 1280 px se ven dos columnas; a 360 px, una; la barra sin conexión ocupa una
línea en reposo; el texto «© OpenStreetMap» se ve sin abrir nada.

**Acceptance Scenarios**:

1. **Given** un ancho de 64rem o más, **When** se abre `/mapa`, **Then** el mapa y la columna de
   lista y tarjeta quedan lado a lado (~60/40).
2. **Given** un ancho menor, **When** se abre `/mapa`, **Then** el orden es mapa, tarjeta y lista.
3. **Given** el mapa real sin copia guardada, **When** se mira la barra, **Then** dice «Disponible
   sin conexión · {tamaño} — Guardar» en una línea.
4. **Given** la descarga en curso, la copia guardada o un error, **When** se mira la barra, **Then**
   muestra el mismo estado que hoy (progreso y Cancelar, Guardado y Borrar, Actualizar, error)
   dentro de la barra.
5. **Given** el mapa real, **When** se mira debajo del mapa, **Then** se ve una línea con la
   atribución corta y un botón (i) que despliega los créditos completos.

---

### User Story 3 - Navegar el panel en una sola fila (Priority: P2)

Una funcionaria ve arriba cuatro secciones como máximo: Obras, Cargar obras (CSV), Funcionarios y
Configuración. Dentro de Configuración, una subnavegación lleva a General, Canales y palabras clave,
API, Webhooks y Auditoría.

**Why this priority**: Hoy hay hasta ocho píldoras en dos líneas y cuesta encontrar cada cosa.

**Independent Test**: Con la cuenta de administradora de demostración se ven 4 secciones; con un
rol de lectura, solo las que ese rol ve hoy; todas las rutas anteriores siguen abriendo lo mismo.

**Acceptance Scenarios**:

1. **Given** una administradora, **When** abre el panel, **Then** ve una fila con Obras, Cargar obras
   (CSV), Funcionarios y Configuración.
2. **Given** cualquier ruta de configuración, API, webhooks o auditoría, **When** se abre, **Then**
   «Configuración» se marca como actual y la subnavegación marca la página.
3. **Given** un rol sin acceso a una página, **When** abre el panel, **Then** esa entrada no aparece
   ni en la fila ni en la subnavegación.

---

### User Story 4 - Atender primero lo urgente en Preguntas de vecinos (Priority: P1)

Un funcionario abre «Preguntas de vecinos» de una obra. Arriba ve tres cifras: por atender,
derivados y vencidos. Filtra por «Atención personal» o «Por atender». Las emergencias y los
peligros van arriba con un borde rojo sutil. Cada fila muestra un chip de categoría, la pregunta,
el estado y la fecha, y «Abrir» siempre a la derecha. Si la pregunta está en inglés y el panel en
español, una etiqueta `EN` lo avisa.

**Why this priority**: La cola es donde se pierde tiempo y donde una emergencia puede quedar
escondida entre consultas.

**Independent Test**: Con las semillas de casos de demostración, las cifras coinciden con
`/casos/totales`, los filtros reducen la lista, las emergencias quedan primero y ninguna fila
muestra más de un chip de categoría.

**Acceptance Scenarios**:

1. **Given** los totales, **When** se abre la página, **Then** se ven tres mini-KPI con «por
   atender», «derivados» y «vencidos».
2. **Given** la cola, **When** se elige «Atención personal», **Then** solo quedan los casos que
   requieren persona; **When** se elige «Por atender», **Then** solo los abiertos, en revisión o en
   atención personal; **When** se elige «Todos», **Then** vuelven todos.
3. **Given** casos de emergencia o peligro, **When** se mira la lista, **Then** van primero, con
   borde rojo sutil y el chip con texto.
4. **Given** un caso de denuncia marcado como sensible, **When** se mira su fila, **Then** hay un
   solo chip de categoría («Denuncia»), y el nombre accesible de la fila menciona las dos.
5. **Given** una pregunta en un idioma distinto del panel, **When** se mira su fila, **Then** se ve
   la etiqueta `EN` o `ES`.
6. **Given** la sesión de demostración, **When** se abre el panel, **Then** la franja de
   demostración es ámbar suave, con contraste AA.
7. **Given** un rol que solo ve totales, **When** abre la página, **Then** ve los mini-KPI y el
   aviso de hoy, sin filtros ni filas.

---

### Edge Cases

- `/mapa` sin puntos: el selector no aparece; se ve el vacío de hoy.
- Una obra sin CUI: su cabecera no tiene «Ver la obra» ni «Proponer un punto».
- Sin WebGL: la columna de lista y tarjeta ocupa todo el ancho.
- Texto ampliado al 200 %: la barra sin conexión y la atribución pueden ocupar dos líneas sin
  cortar texto (WCAG 1.4.4 y 1.4.10).
- Cola vacía tras filtrar: «No hay preguntas con este filtro» y el filtro sigue visible.
- Idioma de la pregunta no soportado: chip «Idioma no soportado» y, además, la etiqueta de idioma.

## Requirements *(mandatory)*

### Functional Requirements

#### `/mapa`

- **FR-001**: `/mapa` debe ofrecer un selector «Por obra | Cercanos» accesible (grupo de botones con
  estado presionado), visible cuando hay puntos.
- **FR-002**: El valor por defecto debe ser «Cercanos» con `estadoUbicacion === 'ok'` y «Por obra»
  en los demás estados; debe aplicarse solo mientras la persona no haya elegido.
- **FR-003**: «Cercanos» debe listar solo los puntos a `UMBRAL_LEJOS_M` o menos, de menor a mayor
  distancia, calculando en el teléfono; fuera del estado `ok` debe verse deshabilitado con su
  motivo.
- **FR-004**: «Por obra» debe agrupar los puntos por obra con una sola cabecera por obra (nombre,
  «Ver la obra» y «Proponer un punto» si hay CUI) y una fila compacta por punto (nombre, distancia
  si aplica y «Ver»).
- **FR-005**: La fila del punto elegido debe resaltarse sin repetir el contenido de la tarjeta.
- **FR-006**: La copia sin conexión debe mostrarse como una barra de una línea en reposo
  («Disponible sin conexión · {tamaño} — Guardar») y conservar todos los estados y acciones de
  `ControlSinConexion`.
- **FR-007**: Desde 64rem de ancho, `/mapa` debe mostrar dos columnas (~60 % mapa, ~40 % tarjeta y
  lista); por debajo, una columna en el orden mapa, tarjeta y lista.
- **FR-008**: La atribución debe ocupar una línea bajo el mapa, con el texto corto siempre visible
  y un botón (i) con nombre accesible que despliega los créditos completos (ODbL en el mapa real).
- **FR-009**: La ubicación no debe enviarse para ordenar ni agrupar; las consultas siguen usando el
  rectángulo visible (001 FR-004).

#### `/panel`

- **FR-010**: La navegación del panel debe mostrar como máximo cuatro secciones: Obras, Cargar obras
  (CSV), Funcionarios y Configuración, cada una solo para los roles que hoy ven sus páginas.
- **FR-011**: Configuración debe mostrar una subnavegación con General, Canales y palabras clave,
  API, Webhooks y Auditoría (según el rol), y quedar marcada como actual en todas esas rutas.
- **FR-012**: Ninguna ruta del panel debe cambiar.
- **FR-013**: «Preguntas de vecinos» debe mostrar tres mini-KPI: por atender, derivados y vencidos,
  calculados como en «Clarifications» desde `/casos/totales`.
- **FR-014**: Debe haber filtros «Todos | Atención personal | Por atender» que actúan sobre la cola
  ya cargada, con el número de casos de cada filtro y estado presionado accesible.
- **FR-015**: Las filas de emergencia o peligro deben ir primero, con borde izquierdo rojo sutil y
  texto, sin depender solo del color.
- **FR-016**: Cada fila debe tener una estructura fija (categoría, pregunta, estado, idioma, fecha) y
  «Abrir» alineado a la derecha; en el teléfono, la fila se apila y «Abrir» queda al final.
- **FR-017**: Cada fila debe mostrar un solo chip de categoría (la más grave: Emergencia, Peligro,
  Denuncia, Sensible); las demás categorías van en el nombre accesible y en el detalle.
- **FR-018**: Cuando `caso.idioma` difiere del idioma del panel, la fila debe mostrar `EN` o `ES` con
  un nombre accesible completo.
- **FR-019**: La franja del modo demostración del panel debe usar un tono ámbar suave con contraste
  AA (4.5:1 en el texto).
- **FR-020**: Todos los textos nuevos deben estar en `es.ts` y `en.ts`.
- **FR-021**: La 013 no debe cambiar el backend, la API ni la base de datos.

### Key Entities

- **Vista de lista del mapa**: `por_obra` | `cercanos`, elegida por la persona o por defecto.
- **Filtro de la cola**: `todos` | `atencion_personal` | `por_atender`, solo en el cliente.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: En «Por obra», cada obra aparece una vez y «Proponer un punto» aparece una vez por obra
  (hoy, una vez por punto).
- **SC-002**: A 1280 px, el mapa y la lista quedan lado a lado; a 360 px no hay desplazamiento
  horizontal.
- **SC-003**: La navegación del panel ocupa una sola línea a 1280 px con la cuenta de
  administradora.
- **SC-004**: En la cola de demostración, ninguna fila tiene más de un chip de categoría y todas las
  emergencias quedan antes que cualquier consulta.
- **SC-005**: axe no encuentra violaciones serias ni críticas en `/mapa` ni en «Preguntas de
  vecinos».
- **SC-006**: El diff de la 013 no toca `server/`, `packages/` ni `migrations/`.

## Alcance y fuera de alcance

- **Dentro**: selector, agrupación, barra sin conexión, dos columnas, atribución, navegación del
  panel, mini-KPI, filtros, filas, chip consolidado, etiqueta de idioma y franja ámbar.
- **Fuera**: nuevos datos o métricas del servidor, orden de la cola en el servidor, búsqueda de
  casos, paginación nueva, cambios en Fotos, Comentarios, Propuestas o Respuestas.

## Assumptions

- La 010 (sistema de diseño, `NavPildoras`, `Insignia`, `Aviso`) está unida a `main`.
- `/casos` devuelve la cola ya ordenada por `prioridad` y `/casos/totales` sus totales (006).
