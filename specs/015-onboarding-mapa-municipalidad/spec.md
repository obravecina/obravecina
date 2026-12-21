# Feature Specification: Mapa real de cada municipalidad

**Feature Branch**: `015-onboarding-mapa-municipalidad`

**Created**: 2026-12-21

**Status**: Draft

**Input**: User description: "015 · Incorporar el mapa real de cada municipalidad. Columnas opcionales
`mapa_pmtiles_url`, `mapa_bbox`, `mapa_bytes` y `mapa_version` en `municipalidades` (migración
aditiva, ruta estrictamente del mismo origen, sin `SECURITY DEFINER`). Endpoint público
`GET /api/v1/mapa/zonas` con respaldo a `VITE_MAPA_PMTILES_URL` o `demostracion.pmtiles`. Script
reproducible `scripts/generar-mapa-zona.sh` que recibe el `bbox`, valida las 6 capas y las
propiedades `kind` y `name` que usa `estiloReal()` y nunca sube el `.pmtiles` a Git. Flujo en
`/operacion` que muestra el `bbox` sugerido a partir de las áreas de las obras y vincula la ruta del
`.pmtiles`. Copia sin conexión por municipalidad y versión, reutilizando `useFuenteMapa` (011),
`estiloReal()`, los glyphs OFL, `TarjetaPunto` y `FuenteBlob`, sin tocar `connect-src 'self'`
(014). Fuera de alcance (Fase 2): extracción automática en un worker remoto y un bucket o CDN
público separado del bucket privado de fotos."

## Clarifications

### Session 2026-12-21

Decisiones tomadas al revisar el código (`migrations/`, `server/src/rutas/v1/operacion.ts`,
`apps/web/src/operacion/`, `apps/web/src/mapa/`) y los planes de la 011, la 013 y la 014:

- Q: ¿`/operacion` ya tiene pantallas para municipalidades, o solo API? → A: Ya tiene pantallas.
  `Municipalidades.tsx` lista y crea municipalidades (`POST /api/v1/operacion/municipalidades`) y
  `Ficha.tsx` muestra cada una e invita a su primera administradora
  (`POST …/municipalidades/{id}/administradoras`). La 015 agrega una sección «Mapa de la zona» a
  la ficha; no crea pantallas ni rutas nuevas en la web.
- Q: ¿Dónde vive el `.pmtiles` de cada municipalidad? → A: En el mismo origen, bajo `/mapas/`
  (carpeta `apps/web/public/mapas/`, ignorada por Git como hoy `zona.pmtiles`). La base guarda solo
  la ruta. Servirlo desde un bucket o una CDN aparte queda para la Fase 2.
- Q: ¿Qué rutas se aceptan? → A: Solo `^/mapas/[a-z0-9][a-z0-9-]{0,62}\.pmtiles$`: sin
  subcarpetas, sin `..`, sin consulta ni fragmento, sin esquema ni `//`. Es más estricta que
  `rutaMismoOrigen` (que admite cualquier ruta absoluta) y se comprueba en tres lugares: dominio,
  base (restricción `check`) y web (al leer `/mapa/zonas`).
- Q: ¿Quién vincula el mapa? → A: Un operador de la instalación, desde `/operacion`. Queda en la
  auditoría de la instalación y en la municipal (`municipalidad.mapa_vinculado` y
  `municipalidad.mapa_desvinculado`), como las demás acciones de operación. La administradora
  municipal no lo hace en esta entrega.
- Q: ¿Cómo elige la web qué mapa usar? → A: `GET /api/v1/mapa/zonas` devuelve todas las
  municipalidades con mapa vinculado (id, nombre, ruta, `bbox`, bytes y versión). El teléfono elige
  la zona: primero la del `municipalidadId` del punto abierto (si existe), si no la que contiene el
  centro pedido. Sin zona aplicable, usa `configMapa()` (`VITE_MAPA_PMTILES_URL` o la demostración).
  El pedido no lleva ningún dato del vecino ni su ubicación.
- Q: ¿Qué estilo usan las zonas? → A: Siempre `estiloReal()` (Protomaps v4), con los glyphs de
  `VITE_MAPA_GLYPHS_URL` compartidos por todas. La municipalidad de demostración no necesita mapa
  vinculado: sigue con `demostracion.pmtiles` y `estiloDemo()` por el respaldo.
- Q: ¿Cómo se calcula el `bbox` sugerido? → A: El rectángulo que cubre las áreas de las obras
  `activa` o `terminada` de la municipalidad, ampliado por un margen de presentación de 1000 m por
  lado (`MARGEN_BBOX_SUGERIDO_M`). Es solo una propuesta que la persona puede editar antes de correr
  el script. Sin obras con área, no hay sugerencia y la persona escribe el `bbox`. Ver la nota XIII
  del [plan](./plan.md).
- Q: ¿Qué es `mapa_version`? → A: Un entero que el servidor sube en 1 cada vez que vincula,
  cambia o quita el mapa. Nadie lo escribe a mano. La web lo usa como parte de la clave de la copia
  sin conexión, para saber que hay un mapa nuevo.
- Q: ¿Quién mide `mapa_bytes`? → A: La pantalla de `/operacion` hace un `HEAD` de mismo origen a la
  ruta antes de enviar y toma `Content-Length`. Si el archivo no responde `200` con tamaño, no deja
  vincular. El servidor solo exige un entero mayor que 0. El tamaño se le muestra al vecino antes de
  descargar.
- Q: ¿Quién corre `scripts/generar-mapa-zona.sh`? → A: Una persona en su máquina, al instalar una
  municipalidad. Las pruebas automáticas lo corren solo con un `.pmtiles` local de prueba
  (`--fuente <archivo>`). Correrlo contra la fuente remota de Protomaps es un paso manual del
  operador, fuera de las pruebas y de los agentes. El script no entra en la lista del ADR 0006
  porque no despliega ni toca la nube ni datos (P-2, aprobada por Marco el 2026-12-21).

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Vincular el mapa de una municipalidad (Priority: P1)

Un operador de la instalación abre la ficha de una municipalidad en `/operacion`. La sección «Mapa
de la zona» le propone un rectángulo que cubre las obras cargadas y le muestra el comando para
generar el extracto. Corre el script en su máquina, publica el archivo con el siguiente despliegue y
vuelve a la ficha: escribe la ruta `/mapas/<nombre>.pmtiles`, la pantalla comprueba que el archivo
existe y mide su tamaño, y el operador lo vincula.

**Why this priority**: Hoy el mapa real es uno solo por instalación (`VITE_MAPA_PMTILES_URL`). Para
sumar una segunda municipalidad hay que volver a compilar y el mapa no sabe a quién pertenece cada
zona.

**Independent Test**: Con el stack local, una municipalidad con dos obras con área y un `.pmtiles`
de prueba en `apps/web/public/mapas/`, la ficha muestra el `bbox` sugerido; al escribir la ruta y
vincular, la ficha muestra el mapa vinculado con su tamaño y versión 1, y la auditoría registra
`municipalidad.mapa_vinculado`.

**Acceptance Scenarios**:

1. **Given** una municipalidad con obras con área, **When** el operador abre su ficha, **Then** ve
   el `bbox` sugerido (oeste, sur, este, norte), editable, y el comando del script con ese `bbox`.
2. **Given** una municipalidad sin obras con área, **When** abre la ficha, **Then** ve que no hay
   sugerencia y puede escribir el `bbox` a mano.
3. **Given** una ruta válida que existe en el mismo origen, **When** el operador vincula, **Then** la
   ficha muestra la ruta, el tamaño legible, el `bbox` y la versión, y queda la entrada de auditoría.
4. **Given** una ruta inválida (`https://…`, `//host/…`, `/mapas/../x.pmtiles`, `/otra/x.pmtiles`),
   **When** intenta vincular, **Then** ve el error junto al campo y no se envía nada; si se envía a
   la API igual, responde 422.
5. **Given** una ruta válida que no existe, **When** intenta vincular, **Then** ve «No encontramos
   ese archivo en este sitio» y no se envía nada.
6. **Given** un mapa vinculado, **When** el operador lo quita, **Then** la municipalidad vuelve al
   respaldo, la versión sube y queda `municipalidad.mapa_desvinculado` en la auditoría.

---

### User Story 2 - Ver el mapa real de mi municipalidad (Priority: P1)

Una vecina abre `/mapa` o la llegada de un punto de su municipalidad. El mapa dibuja las calles de
su zona desde el extracto de esa municipalidad. Si su municipalidad todavía no tiene mapa, ve el
mapa de la instalación o el de demostración, como hoy.

**Why this priority**: Es lo que hace visible el paso anterior; sin esto, el vínculo no sirve.

**Independent Test**: Con dos municipalidades, una con mapa vinculado y otra sin él, `/mapa?punto=`
de cada una carga el `.pmtiles` que corresponde (el registro de red muestra la ruta de la zona o la
del respaldo), sin pedidos a otros orígenes.

**Acceptance Scenarios**:

1. **Given** un punto de una municipalidad con mapa, **When** se abre su llegada o `/mapa?punto=`,
   **Then** las teselas salen de la ruta de esa municipalidad con `estiloReal()`.
2. **Given** `/mapa` sin parámetro, **When** el centro inicial cae dentro del `bbox` de una zona,
   **Then** se usa esa zona.
3. **Given** un punto de una municipalidad sin mapa, **When** se abre, **Then** se usa
   `configMapa()` como hoy.
4. **Given** `/api/v1/mapa/zonas` sin respuesta o con un error, **When** se abre el mapa, **Then** se
   usa `configMapa()` sin dejar el mapa vacío.
5. **Given** una zona cuyo archivo no responde o no es un PMTiles válido, **When** se abre el mapa,
   **Then** se usa el respaldo.

---

### User Story 3 - Guardar sin conexión el mapa de mi municipalidad (Priority: P2)

Un vecino guarda el mapa para usarlo sin datos. Se guarda el de su municipalidad, con su versión.
Cuando el operador vincula un extracto nuevo, el vecino ve que hay una versión nueva; la copia vieja
sigue funcionando hasta que la nueva termine de bajar.

**Why this priority**: La copia sin conexión ya existe para un solo mapa; con varias zonas, sin una
clave por municipalidad, una copia podría pisar a otra o quedar vieja sin aviso.

**Independent Test**: Con la copia de la zona A guardada (versión 1), se sube la versión a 2: la
barra sin conexión avisa que hay una versión nueva; con la red cortada, el mapa sigue dibujando la
versión 1; al descargar la 2, la 1 se borra solo después de que la 2 quedó completa.

**Acceptance Scenarios**:

1. **Given** la zona A, **When** el vecino guarda el mapa, **Then** la copia queda guardada con la
   clave de A y su versión, y la barra muestra el tamaño de la zona.
2. **Given** copias guardadas, **When** el vecino abre la app sin red, **Then** el teléfono elige la
   zona con los datos guardados junto a cada copia, sin pedir `/mapa/zonas`.
3. **Given** una versión nueva de la zona, **When** el vecino abre `/mapa` con red, **Then** la barra
   avisa «Hay una versión nueva de este mapa» y ofrece actualizar.
4. **Given** una descarga de la versión nueva cortada a la mitad, **When** se vuelve a abrir el mapa,
   **Then** se sigue usando la copia anterior completa.
5. **Given** una copia guardada antes de la 015 (clave única de hoy), **When** se abre el mapa,
   **Then** se usa como copia del respaldo de la instalación, sin perderla.

---

### Edge Cases

- Dos zonas cuyo `bbox` se superpone: manda el `municipalidadId` del punto; sin punto, la zona de
  menor superficie que contiene el centro (la más específica).
- Un `bbox` sugerido que cruza el antimeridiano o es degenerado (una sola obra muy pequeña): el
  margen lo vuelve un rectángulo válido; el cruce del antimeridiano no se admite (no ocurre en
  Perú) y se rechaza con 422.
- El operador vincula una ruta que existe pero con un archivo de otra zona: el mapa se ve vacío en
  esa municipalidad; la ficha muestra el `bbox` declarado para que se note. La comprobación fina
  (que el `bbox` del archivo coincida) la hace el script al generarlo.
- El archivo se reemplaza en el despliegue sin volver a vincular: la versión no cambia y las copias
  guardadas siguen con el archivo anterior hasta que el operador vuelva a vincular. La ficha lo
  advierte: «Si cambias el archivo, vuelve a vincularlo».
- La municipalidad de demostración: se puede dejar sin mapa vinculado; el respaldo cubre su zona.
- El almacenamiento del teléfono no alcanza para otra zona: el error `sin_espacio` de hoy, sin
  borrar las copias que ya funcionan.
- Idioma ES/EN: la sección de `/operacion` y los avisos de la barra cambian con el selector.

## Requirements *(mandatory)*

### Functional Requirements

#### Datos

- **FR-001**: La tabla `municipalidades` debe ganar, en una migración aditiva, las columnas
  opcionales `mapa_pmtiles_url`, `mapa_bbox`, `mapa_bytes` y `mapa_version` (esta última con valor
  por defecto `0`). El código anterior debe seguir funcionando sin leerlas (vuelta atrás segura).
- **FR-002**: La base debe rechazar una `mapa_pmtiles_url` que no cumpla
  `^/mapas/[a-z0-9][a-z0-9-]{0,62}\.pmtiles$`, un `mapa_bbox` que no tenga 4 números dentro de
  rango con oeste < este y sur < norte, y un `mapa_bytes` menor o igual que 0. Ruta, `bbox` y bytes
  van juntos: los tres presentes o los tres nulos.
- **FR-003**: La migración no debe crear funciones `SECURITY DEFINER` ni políticas nuevas de
  escritura para `anon` o `authenticated`; si alguna política nueva hace falta, debe usar
  `(select auth.uid())`. La escritura sigue siendo solo del servidor.

#### API

- **FR-004**: `GET /api/v1/mapa/zonas` debe devolver, sin sesión, la lista de municipalidades con
  mapa vinculado: `municipalidadId`, `nombre`, `pmtilesUrl`, `bbox`, `bytes` y `version`. Nunca
  devuelve municipalidades sin mapa, correos, operadores ni otros datos.
- **FR-005**: La respuesta de `/mapa/zonas` debe ser cacheable (`Cache-Control: public,
  max-age=300`, como `/obras/{cui}/ficha`).
- **FR-006**: `GET`, `PUT` y `DELETE /api/v1/operacion/municipalidades/{id}/mapa` deben permitir a un
  operador de la instalación leer el mapa vinculado y el `bbox` sugerido, vincular o cambiar el mapa
  (ruta, `bbox`, bytes) y quitarlo. Cada `PUT` y `DELETE` sube `mapa_version` en 1 y queda en la
  auditoría de la instalación y en la municipal.
- **FR-007**: El `PUT` debe validar en el dominio la ruta (misma regla que FR-002), el `bbox` y los
  bytes, y responder 422 con el puntero del campo inválido, como las demás rutas de operación.

#### Operación

- **FR-008**: La ficha de la municipalidad en `/operacion` debe mostrar la sección «Mapa de la zona»
  con el mapa vinculado (ruta, tamaño legible, `bbox`, versión) o su ausencia.
- **FR-009**: La sección debe proponer el `bbox` sugerido, calculado desde las áreas de las obras
  `activa` o `terminada` de la municipalidad más `MARGEN_BBOX_SUGERIDO_M` por lado, editable, y
  mostrar el comando de `scripts/generar-mapa-zona.sh` con ese `bbox` listo para copiar.
- **FR-010**: Antes de enviar, la pantalla debe comprobar con un `HEAD` de mismo origen que la ruta
  responde `200` con `Content-Length`, y usar ese valor como `bytes`. Si no, muestra el error y no
  envía.

#### Script

- **FR-011**: `scripts/generar-mapa-zona.sh` debe recibir `--bbox oeste,sur,este,norte` y
  `--nombre <nombre>`, generar `apps/web/public/mapas/<nombre>.pmtiles` con `--maxzoom` igual a
  `ZOOM_MAX_EXTRACTO` (15) y negarse a escribir fuera de esa carpeta.
- **FR-012**: El script debe validar que el archivo tiene las 6 capas que usa `estiloReal()`
  (`earth`, `landuse`, `water`, `buildings`, `roads`, `places`) y las propiedades `kind` y `name`;
  si falta alguna, borra el archivo generado y termina con un código distinto de 0.
- **FR-013**: El script debe comprobar con `git check-ignore` que el archivo está ignorado y
  terminar con error si no lo está. Nunca agrega ni confirma archivos en Git. Al terminar, imprime
  la ruta, los bytes y el `bbox` para pegar en `/operacion`.

#### Web

- **FR-014**: La web debe elegir la zona en el teléfono con la lista de `/mapa/zonas`: primero la
  del `municipalidadId` del punto; si no, la de menor superficie cuyo `bbox` contiene el centro
  pedido. Sin zona, usa `configMapa()`. Ninguna ruta recibida que no cumpla la regla de FR-002 se
  usa.
- **FR-015**: `/mapa`, la llegada (`MinimapaPMTiles`, 011) y `/proponer` deben usar la misma zona
  resuelta, el mismo `Protocol` y `useFuenteMapa` (011), sin un segundo registro del protocolo.
- **FR-016**: Si `/mapa/zonas` falla o el archivo de la zona no se puede leer, el mapa debe usar el
  respaldo sin quedar vacío y sin mostrar un error técnico.
- **FR-017**: La copia sin conexión debe guardarse con la clave `municipalidadId` + `version` (OPFS
  o IndexedDB, como hoy), junto con el `bbox` y el nombre de la zona, para poder elegir la zona sin
  red. Una copia guardada antes de la 015 se conserva como copia del respaldo.
- **FR-018**: Con una versión más nueva en `/mapa/zonas` que la guardada, la barra sin conexión debe
  avisar y ofrecer actualizar; la copia anterior se borra solo cuando la nueva quedó completa.
- **FR-019**: Ningún pedido nuevo debe ir a otro origen: `/mapa/zonas`, el `HEAD` de `/operacion`, el
  `.pmtiles` y los glyphs salen del mismo origen; la política `connect-src 'self'` de la 014 no
  cambia.
- **FR-020**: Todos los textos nuevos (sección de `/operacion`, errores, avisos de la barra) deben
  estar en `es.ts` y `en.ts`.

### Key Entities

- **Mapa de la municipalidad**: ruta del mismo origen, `bbox`, bytes y versión. Pertenece a una
  municipalidad; como mucho uno por municipalidad.
- **Zona de mapa** (vista pública): lo que la web necesita para elegir y descargar el mapa. Sin
  datos de personas.
- **Copia sin conexión de una zona**: el archivo más sus metadatos (`municipalidadId`, versión,
  `bbox`, nombre, bytes, fecha). Vive solo en el teléfono.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Un operador vincula el mapa de una municipalidad nueva, desde la ficha y con el
  archivo ya generado, en menos de 3 minutos y sin volver a compilar la web.
- **SC-002**: En las pruebas de `/mapa`, la llegada y `/operacion`, el registro de red no muestra
  ningún pedido a otro origen.
- **SC-003**: En el 100 % de los casos de la tabla de rutas inválidas, la base, la API y la web
  rechazan la ruta.
- **SC-004**: Con dos municipalidades, cada punto abre el mapa de su municipalidad en el 100 % de las
  pruebas, y el respaldo cuando la suya no tiene mapa.
- **SC-005**: Con la copia guardada y la red cortada, el mapa de la zona se dibuja; una descarga
  cortada nunca reemplaza la copia anterior.
- **SC-006**: El repositorio no contiene ningún `.pmtiles` nuevo después de correr el script
  (verificación en el CI).

## Alcance y fuera de alcance

- **Dentro**: columnas y validación en la base, `GET /api/v1/mapa/zonas`, rutas de operación para el
  mapa, sección en la ficha de `/operacion`, script de generación con validación, elección de zona y
  copia sin conexión por municipalidad y versión.
- **Fuera (Fase 2)**: un worker remoto que extraiga el mapa solo, sin intervención; un bucket o una
  CDN pública para mapas, separada del bucket privado de fotos; mapas que cambien de estilo por
  municipalidad; que la administradora municipal vincule su propio mapa.

## Assumptions

- La 011 (`useFuenteMapa`, `MinimapaPMTiles`) está unida a `main` antes de implementar la 015; si
  no, la 015 extrae el hook con la misma firma.
- La 014 está unida o se une después sin cambios: la 015 no agrega orígenes.
- Los `.pmtiles` de las municipalidades llegan al sitio con el despliegue normal (carpeta
  `apps/web/public/mapas/`, fuera de Git), igual que hoy `zona.pmtiles`.
- La herramienta `pmtiles` (go-pmtiles) está instalada en la máquina de quien corre el script; la
  fuente del extracto es la de `docs/mapas.md`.
- Solo datos de demostración en pruebas y semillas (principio X).
