# Feature Specification: Área de la obra en el mapa y triage en el panel

**Feature Branch**: `016-poligono-mapa-y-triage-panel`

**Created**: 2026-12-21

**Status**: Draft

**Input**: User description: "016 · Dibujar el polígono semitransparente de cada obra en `/mapa`
(evaluar extender `GET /api/v1/mapa/puntos` frente a un endpoint dedicado y cacheable, eligiendo el
más seguro y económico) y dejar que `<MinimapaPMTiles />` (011) lo use de forma opcional. Agregar
metadatos de triage en las filas de «Preguntas de vecinos» en `/panel`: antigüedad y vencimiento, y
el estado del borrador de la IA («Borrador IA listo», «Sin borrador», «Ficha oficial»), compatible
con el rediseño de la 013."

## Clarifications

### Session 2026-12-21

Decisiones tomadas al revisar el código (`server/src/rutas/v1/puntos.ts`, `propuestas.ts`,
`fichas.ts`, `panel.casos.ts`, `migrations/20261219004600_casos_vistas.sql`,
`apps/web/src/panel/Preguntas.tsx`) y los planes de la 011 y la 013:

- Q: ¿Extender `GET /api/v1/mapa/puntos` o crear un endpoint aparte? → A: Aparte:
  `GET /api/v1/obras/{cui}/area`, junto a `GET /api/v1/obras/{cui}/ficha`, con el mismo
  `Cache-Control: public, max-age=300` y un `ETag` que responde `304`. Motivos: `/mapa/puntos`
  responde `no-store` (lleva URLs firmadas de la silueta) y se pide en cada movimiento del mapa;
  meter el área repetiría el mismo polígono en cada punto de la obra y lo volvería a bajar en cada
  movimiento. Por CUI, cada área se pide una vez y la reutiliza la caché del navegador: menos bytes,
  menos cómputo y ningún cambio en un contrato que ya usan la 001, la 011 y la 013.
- Q: ¿Qué devuelve para una obra sin área o no visible? → A: Obra `activa` o `terminada` sin área:
  `200` con `area: null` (cacheable, sin ruido de errores). Obra `inactiva` o inexistente: `404
  obra_no_encontrada`, como `/ficha`.
- Q: ¿El polígono es interactivo en `/mapa`? → A: No. La selección sigue en los marcadores y en la
  lista (013); tocar el área no elige nada, para no competir con «elegir y luego ir». El polígono es
  decorativo para lectores de pantalla: la lista «Por obra» (013) ya nombra cada obra.
- Q: ¿Cómo lo usa el minimapa? → A: `MinimapaPMTiles` ya acepta `area` (011, D-165, FR-014). La
  llegada puede pasarle el área de `GET /obras/{cui}/area` cuando el punto trae `obra.cui`. Es
  opcional (P3) y no cambia las props de la 011.
- Q: ¿La cola del panel ya trae antigüedad y vencimiento? → A: En parte. Trae `creadoEn` y
  `vencido`, que la vista `v_panel_casos` calcula con `caso.respuesta_objetivo_dias` por
  municipalidad y obra. No trae la fecha de vencimiento. Se agrega `vence_en` al final de la vista
  (migración aditiva) y `venceEn` a la cola, con la misma regla que `vencido`. La antigüedad se
  calcula en la web desde `creadoEn`.
- Q: ¿La cola ya trae el estado del borrador? → A: No. El puerto `CasoPanel` tiene `ultimoBorrador`
  (el texto), pero `vistaCola` no lo expone, y el detalle (`GET /casos/{id}`) trae el borrador solo
  de a un caso. La cola gana `borrador: 'listo' | 'ficha_disponible' | 'sin'`, nunca el texto.
  Regla aprobada por Marco el 2026-12-21 (P-1 del plan), sin columna nueva: `listo` = hay un
  borrador guardado y el caso todavía admite borrador (`admiteBorrador`: consulta, sin marca, sin
  requerir persona, abierto o en revisión); `ficha_disponible` = no hay borrador, el caso admite
  borrador y la obra tiene ficha oficial, así que el borrador saldrá de datos oficiales; `sin` =
  todo lo demás.
- Q: ¿Cómo se nombra el estado `ficha_disponible` en el panel? → A: «Ficha disponible» («Fact sheet
  available»), con el texto de ayuda y nombre accesible «La obra tiene ficha oficial; aún sin
  borrador de IA» («The project has an official fact sheet; no AI draft yet»). No se usa «Ficha
  oficial» como etiqueta, para que nadie lo confunda con un caso ya respondido automáticamente
  (aprobado por Marco el 2026-12-21).
- Q: ¿Cómo convive con la 013? → A: La 013 (D-188) fija la fila en rejilla con categoría, pregunta,
  estado, idioma, fecha y «Abrir». La 016 no agrega columnas: la celda «fecha» pasa a mostrar
  antigüedad y vencimiento, y el chip del borrador va en la celda «estado», debajo del estado. La
  016 se implementa después de la 013.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Ver el área de cada obra en el mapa (Priority: P1)

Una vecina abre `/mapa` y, además de los marcadores, ve una mancha semitransparente con borde que
marca dónde se construye cada obra. Entiende por qué los puntos están donde están y qué calles toca
la obra.

**Why this priority**: Sin el área, los marcadores parecen sueltos; es la pregunta más común de
quien mira el mapa por primera vez («¿qué abarca esta obra?»).

**Independent Test**: Con las obras de demostración, `/mapa` dibuja un polígono por obra con área;
al mover el mapa no se vuelve a pedir ninguna área ya pedida; con el endpoint del área caído, los
marcadores se ven igual.

**Acceptance Scenarios**:

1. **Given** puntos de dos obras con área, **When** se abre `/mapa`, **Then** se ven las dos áreas
   con relleno semitransparente y borde, debajo de los marcadores.
2. **Given** el mapa ya dibujado, **When** la persona lo mueve y aparecen más puntos de las mismas
   obras, **Then** no se pide de nuevo el área de esas obras.
3. **Given** una obra sin área, **When** se abre `/mapa`, **Then** se ven solo sus marcadores, sin
   errores.
4. **Given** `GET /obras/{cui}/area` caído, **When** se abre `/mapa`, **Then** los marcadores, la
   lista y la selección funcionan igual.
5. **Given** el área dibujada, **When** se toca dentro de ella, **Then** no cambia la selección.

---

### User Story 2 - Priorizar preguntas por antigüedad y vencimiento (Priority: P1)

Un funcionario abre «Preguntas de vecinos». En cada fila lee «Recibida hace 3 días · vence en 2
días» o «Vencida hace 1 día», con un ícono además del color. Sabe qué atender primero sin abrir cada
caso.

**Why this priority**: Hoy la fila muestra una fecha y la marca de vencido; no dice cuánto falta,
que es lo que decide el orden del día.

**Independent Test**: Con casos de demostración creados hace 1, 4 y 9 días y un objetivo de 5 días,
las filas muestran «vence en 4 días», «vence en 1 día» y «Vencida hace 4 días»; la marca de vencido
coincide con el mini-KPI «vencidos» de la 013.

**Acceptance Scenarios**:

1. **Given** un caso por atender dentro del plazo, **When** se mira la fila, **Then** se ve la
   antigüedad y cuánto falta para vencer.
2. **Given** un caso por atender fuera del plazo, **When** se mira la fila, **Then** se ve «Vencida
   hace N días» con texto e ícono, no solo color.
3. **Given** un caso respondido, cerrado o archivado, **When** se mira la fila, **Then** se ve la
   antigüedad sin vencimiento.
4. **Given** un cambio de `caso.respuesta_objetivo_dias` en la municipalidad, **When** se recarga la
   cola, **Then** el vencimiento mostrado y la marca `vencido` cambian juntos.

---

### User Story 3 - Saber qué casos ya tienen borrador (Priority: P2)

El funcionario ve en cada fila un chip: «Borrador IA listo», «Ficha disponible» o «Sin borrador». Abre
primero los que ya tienen borrador para aprobarlos rápido.

**Why this priority**: Ahorra abrir casos que todavía no tienen nada preparado, pero la cola ya es
usable sin esto.

**Independent Test**: Con un caso con borrador guardado, otro que admite borrador en una obra con
ficha y otro sensible, la cola muestra los tres chips distintos y la respuesta de la cola no
contiene el texto de ningún borrador.

**Acceptance Scenarios**:

1. **Given** un caso con borrador guardado, **When** se mira la fila, **Then** dice «Borrador IA
   listo».
2. **Given** un caso que admite borrador, sin borrador, en una obra con ficha oficial, **When** se
   mira la fila, **Then** dice «Ficha disponible» y su ayuda y nombre accesible dicen «La obra tiene
   ficha oficial; aún sin borrador de IA».
3. **Given** un caso sensible, de emergencia, que requiere persona, o en una obra sin ficha, **When**
   se mira la fila, **Then** dice «Sin borrador».
4. **Given** la cola, **When** se inspecciona la respuesta, **Then** no trae el texto del borrador.

---

### User Story 4 - El área en la llegada (Priority: P3)

En la llegada al punto (011), el minimapa muestra también el área de la obra, para que el vecino
vea que el punto está dentro de ella.

**Why this priority**: Mejora la orientación, pero la llegada ya funciona sin el área.

**Independent Test**: Con un punto cuya obra tiene área, el minimapa de la llegada dibuja la capa
del área; con el endpoint caído, la llegada se ve igual que en la 011.

**Acceptance Scenarios**:

1. **Given** un punto con `obra.cui` y área, **When** se abre la llegada, **Then** el minimapa
   dibuja el área.
2. **Given** el endpoint del área caído o una obra sin área, **When** se abre la llegada, **Then**
   el minimapa se ve como en la 011.

---

### Edge Cases

- Muchas obras visibles a la vez: se pide un área por obra nueva; las ya pedidas no se repiten en la
  sesión aunque el mapa se mueva.
- Un área con muchos vértices: el tamaño ya está acotado por `obra.area_max_vertices` (catálogo) al
  cargarla.
- Un área que cambia (carga CSV o API): la caché del navegador la renueva en 5 minutos como mucho;
  con el mismo `ETag` responde `304` sin cuerpo.
- Un caso que pasa a «respondido» con la cola abierta: su vencimiento desaparece al recargar.
- Borrador guardado en un caso que después pasa a atención personal: el chip pasa a «Sin
  borrador», porque ese caso ya no se responde con borrador (006 FR-010; ver P-1).
- Rol de solo totales: no ve filas, así que no ve triage (como hoy).
- Idioma ES/EN: antigüedad, vencimiento y chips cambian con el selector.

## Requirements *(mandatory)*

### Functional Requirements

#### Área de la obra

- **FR-001**: `GET /api/v1/obras/{cui}/area` debe devolver, sin sesión, `{ cui, area }` con `area`
  GeoJSON `Polygon` o `MultiPolygon`, o `null` si la obra no tiene área. Obras `inactiva` o
  inexistentes: `404 obra_no_encontrada`.
- **FR-002**: La respuesta debe llevar `Cache-Control: public, max-age=300` y un `ETag` derivado del
  área; con `If-None-Match` igual, debe responder `304` sin cuerpo.
- **FR-003**: El endpoint no debe recibir ni registrar datos del vecino; solo el CUI de la ruta.
- **FR-004**: `GET /api/v1/mapa/puntos` no debe cambiar su respuesta.
- **FR-005**: `/mapa` debe dibujar el área de cada obra distinta de los puntos cargados, pidiéndola
  una sola vez por CUI en la sesión de la pantalla.
- **FR-006**: El área debe verse como relleno semitransparente con borde, debajo de los marcadores y
  encima de las calles, con colores definidos una sola vez en `estilo.ts` y compartidos con la capa
  `minimapa-area` de la 011. El borde debe tener contraste de al menos 3:1 con el fondo del mapa
  (WCAG 1.4.11).
- **FR-007**: El área no debe ser interactiva: tocarla no cambia la selección ni abre tarjetas.
- **FR-008**: Si el pedido del área falla, el mapa debe seguir funcionando sin área y sin mostrar un
  error.
- **FR-009**: Los pedidos del área deben ir al mismo origen; ninguno a otro.
- **FR-010**: La llegada (011) puede pasar el área a `MinimapaPMTiles` cuando el punto trae
  `obra.cui`, sin cambiar las props de la 011 y con el mismo respaldo si falla.

#### Triage del panel

- **FR-011**: La vista `v_panel_casos` debe ganar al final, en una migración aditiva, `vence_en`
  (fecha de vencimiento con la misma regla que `vencido`; nula fuera de los estados por atender) y
  `tiene_ficha` (la obra tiene ficha oficial), conservando `security_invoker` y sin `SECURITY
  DEFINER`.
- **FR-012**: `GET /api/v1/panel/obras/{obraId}/casos` debe agregar `venceEn` (ISO o `null`) y
  `borrador` (`listo`, `ficha_disponible` o `sin`) a cada caso, sin el texto del borrador. `vencido`,
  `prioridad` y el orden no cambian.
- **FR-013**: Cada fila debe mostrar la antigüedad («Recibida hace N días», o en horas el primer
  día) calculada desde `creadoEn`.
- **FR-014**: En los estados por atender, la fila debe mostrar cuánto falta para `venceEn` o «Vencida
  hace N días» con texto e ícono; nada de vencimiento en los demás estados.
- **FR-015**: La marca de vencida de la fila debe salir de `vencido` (servidor), no de un cálculo
  propio de la web, para coincidir con el mini-KPI de la 013.
- **FR-016**: Cada fila debe mostrar un chip con «Borrador IA listo», «Ficha disponible» o «Sin
  borrador» según `borrador`, con texto, no solo color. «Ficha disponible» lleva el texto de ayuda
  y el nombre accesible «La obra tiene ficha oficial; aún sin borrador de IA»; ninguna etiqueta
  debe sugerir que el caso ya fue respondido.
- **FR-017**: La 016 no debe agregar columnas a la fila de la 013: antigüedad y vencimiento van en la
  celda «fecha» y el chip en la celda «estado»; en el teléfono la fila se sigue apilando.
- **FR-018**: Antigüedad, vencimiento y chip deben formar parte del nombre accesible de la fila.
- **FR-019**: Todos los textos nuevos deben estar en `es.ts` y `en.ts`.
- **FR-020**: La migración debe ser compatible con el código anterior: el adaptador de hoy pide
  columnas por nombre y no ve las nuevas.

### Key Entities

- **Área de la obra** (vista pública): CUI y polígono. Sin datos de personas.
- **Triage de un caso**: `venceEn` y `borrador` (estado, nunca el texto). Se calcula en el servidor
  con la misma fuente que `vencido`.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: En `/mapa` con las obras de demostración, al mover el mapa diez veces, cada área se
  pide como mucho una vez.
- **SC-002**: En las pruebas de `/mapa` y la llegada, el registro de red no muestra pedidos a otros
  orígenes.
- **SC-003**: En el 100 % de los casos de la tabla de pruebas (antes, justo en y después del plazo;
  cada estado), la marca de vencida de la fila y el mini-KPI «vencidos» coinciden.
- **SC-004**: La revisión automática de accesibilidad (axe) no encuentra violaciones serias ni
  críticas en `/mapa` ni en «Preguntas de vecinos».
- **SC-005**: Ninguna respuesta de la cola contiene el texto de un borrador.
- **SC-006**: Un funcionario identifica en menos de 10 segundos, sin abrir casos, cuál vence
  primero y cuáles tienen borrador listo.

## Alcance y fuera de alcance

- **Dentro**: endpoint del área, capa del área en `/mapa`, área opcional en la llegada, columnas
  nuevas de la vista, `venceEn` y `borrador` en la cola, antigüedad, vencimiento y chip en las
  filas.
- **Fuera**: área sin conexión (los puntos tampoco se guardan sin conexión hoy), elegir obra tocando
  el área, filtros u orden nuevos en la cola, generar borradores en lote, cambiar
  `caso.respuesta_objetivo_dias`.

## Assumptions

- La 013 está unida a `main` antes de la US2 y la US3 (rejilla de la fila, `cola-casos.ts`).
- La 011 está unida antes de la US4 (`MinimapaPMTiles` con `area`).
- Las obras de demostración tienen área (las semillas de la 005 la cargan) y al menos una tiene
  ficha oficial (semillas de la 006).
- Solo datos de demostración en pruebas y semillas (principio X).
