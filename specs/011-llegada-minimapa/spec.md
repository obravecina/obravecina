# Feature Specification: Llegada al punto con minimapa

**Feature Branch**: `011-llegada-minimapa`

**Created**: 2026-12-21

**Status**: Draft

**Input**: User description: "011 · Llegada con minimapa. Componente reutilizable `<MinimapaPMTiles />`
de unos 220–260 px que reúsa `estiloReal()`, el PMTiles propio, `ubicacion.ts`, `cardinal()` y
`FuenteBlob`, sin peticiones externas ni un segundo registro del protocolo de MapLibre. En
`/p/:codigo/llegada`: con el vecino cerca (hasta el umbral de lejanía del mapa) se ven su ubicación,
el punto, la distancia legible (m/km), el rumbo cardinal en palabras, un indicador del radio de
validación (lejos / acercándose / «Listo para capturar») y un botón «Ver en el mapa». Lejos o sin
GPS: sin cifras de miles de kilómetros, aviso discreto y minimapa centrado en el punto. Evaluar y
especificar las props para reemplazar el SVG sin teselas de `MapaPropuesta.tsx`
(`/obras/:cui/proponer`). Preferir cero cambios de base de datos y backend."

## Clarifications

### Session 2026-12-21

Decisiones tomadas al revisar el código (`apps/web/src/mapa/`, `punto/`, `propuesta/`) y la API:

- Q: ¿Qué umbral separa «cerca» de «lejos»? → A: `UMBRAL_LEJOS_M` de
  `apps/web/src/mapa/zona.ts`, el mismo que ya usa `/mapa` (`estadoUbicacion`). No se crea un
  parámetro de catálogo: hacerlo exigiría una migración de `parametros_defecto` y la 011 no tiene
  migraciones. Ver la nota del principio XIII en [plan.md](./plan.md).
- Q: ¿Qué radio dibuja el indicador? → A: `punto.radioM`, que el servidor ya entrega desde
  `captura.radio_validacion_m` (rango 20–30 en el catálogo). El estado «Listo para capturar» es
  exactamente la condición que hoy habilita el botón de la cámara (001 FR-003: dentro del radio, o
  ubicación imprecisa después de `captura.espera_gps_s`). Una sola función decide las dos cosas.
- Q: ¿Cuándo es «acercándose»? → A: Fuera del radio y a una distancia de hasta
  `FACTOR_ACERCANDOSE × punto.radioM` (constante de presentación, valor 4: 100 m con el radio por
  defecto). Es solo un texto de ayuda: no valida nada; la validación sigue en `dentroDelRadio` y en
  el servidor. Queda junto a `UMBRAL_LEJOS_M` con el mismo criterio, sin migración ni entrada en el
  catálogo (D-163, aprobada por Marco el 2026-12-21).
- Q: ¿De dónde salen las teselas? → A: De `configMapa()`: con `VITE_MAPA_PMTILES_URL` (por ejemplo
  `/mapas/zona.pmtiles`) se usa `estiloReal()`; sin ella, `estiloDemo()` con
  `/mapas/demostracion.pmtiles`. Si la persona guardó la copia sin conexión en `/mapa`, el minimapa
  la usa a través del mismo `Protocol` (`protocoloPmtiles()` + `usarCopiaLocal`, que envuelve
  `FuenteBlob`).
- Q: ¿Se dibuja el polígono de la obra en la llegada? → A: No en la 011. `GET /api/v1/puntos/{codigo}`
  no trae el área y la 011 no cambia el backend. El área solo llega hoy por
  `GET /api/v1/obras/{cui}/propuestas/disponibilidad`, que ya usa `/proponer`. Mostrar el área en la
  llegada queda para la especificación 016.
- Q: ¿El minimapa es interactivo en la llegada? → A: No: sin arrastre ni zoom con gestos
  (`interactive: false`), para no atrapar el desplazamiento de la página en el teléfono. «Ver en el
  mapa» abre `/mapa` para explorar.
- Q: ¿Cómo abre «Ver en el mapa» el punto elegido? → A: `/mapa?punto=<codigo>`. `/mapa` lee el
  parámetro, centra el mapa en las coordenadas públicas del punto (las mismas de
  `GET /api/v1/puntos/{codigo}`) y lo deja elegido (paso 2 de «elegir y luego ir»). Es solo
  frontend.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Llegar al punto viendo dónde estoy (Priority: P1)

Una vecina escaneó el QR desde la calle y abre «Ir al punto». Ve un mapa pequeño con su ubicación y
el punto fijo, lee «Estás a 140 m. Camina hacia el noreste.» y un indicador que pasa de «Lejos» a
«Acercándote» y a «Listo para capturar» cuando entra al radio. Entonces el botón de la cámara se
habilita.

**Why this priority**: Hoy la llegada muestra metros y grados («rumbo 47°»), que casi nadie usa para
orientarse. Es el paso donde más vecinos se pierden antes de la foto.

**Independent Test**: Con el stack local y una ubicación simulada a 140 m del punto, la llegada
muestra el minimapa con dos marcadores, la distancia en metros, el rumbo en palabras y el estado
«Acercándote»; al mover la ubicación dentro del radio, el estado cambia a «Listo para capturar» y el
botón se habilita.

**Acceptance Scenarios**:

1. **Given** la ubicación a menos de `UMBRAL_LEJOS_M` del punto, **When** se abre
   `/p/{codigo}/llegada`, **Then** se ve el minimapa con la ubicación y el punto, la distancia
   (metros por debajo de 1000 m; kilómetros con un decimal desde 1000 m) y el rumbo cardinal en
   palabras, sin grados numéricos.
2. **Given** la ubicación fuera del radio y a más de `FACTOR_ACERCANDOSE × radioM`, **When** se mira
   el indicador, **Then** dice «Lejos del punto».
3. **Given** la ubicación fuera del radio pero a `FACTOR_ACERCANDOSE × radioM` o menos, **When** se
   mira el indicador, **Then** dice «Acercándote».
4. **Given** la ubicación dentro del radio (o imprecisa después de `captura.espera_gps_s`), **When**
   se mira el indicador, **Then** dice «Listo para capturar» y el botón «Abrir la cámara» está
   habilitado; en cualquier otro estado está deshabilitado.
5. **Given** el minimapa, **When** se pulsa «Ver en el mapa», **Then** se abre `/mapa` centrado en
   el punto, con el punto elegido y su tarjeta abierta.
6. **Given** la copia del mapa guardada sin conexión y la red cortada, **When** se abre la llegada,
   **Then** el minimapa se dibuja igual.

---

### User Story 2 - Lejos o sin GPS, sin cifras absurdas (Priority: P1)

Alguien abre el enlace de un punto desde otra ciudad o con la ubicación apagada. No ve «Estás a
6 194 000 m», sino un aviso discreto («Estás lejos de este punto» o «No tenemos tu ubicación») y el
minimapa centrado en el punto, para saber dónde queda.

**Why this priority**: Una persona que evalúa el proyecto a distancia, o un vecino sin GPS, hoy ve
cifras enormes o solo «Buscando tu ubicación…» sin contexto.

**Independent Test**: Con la ubicación simulada a 1000 km o con el permiso denegado, la llegada no
muestra ninguna cifra de distancia, muestra el aviso correspondiente y el minimapa centrado en el
punto, con el botón de la cámara deshabilitado.

**Acceptance Scenarios**:

1. **Given** la ubicación a más de `UMBRAL_LEJOS_M`, **When** se abre la llegada, **Then** no
   aparece ninguna distancia ni rumbo, se ve el aviso de lejanía y el minimapa centrado en el punto.
2. **Given** el permiso de ubicación denegado o un navegador sin geolocalización, **When** se abre la
   llegada, **Then** se ve el aviso de ubicación no disponible y el minimapa centrado en el punto.
3. **Given** que todavía no hay posición y el permiso no se negó, **When** se abre la llegada,
   **Then** se ve «Buscando tu ubicación…» y el minimapa centrado en el punto.
4. **Given** cualquiera de los tres casos anteriores, **When** se mira el botón de la cámara, **Then**
   sigue deshabilitado como hoy.

---

### User Story 3 - El mismo minimapa al proponer un punto (Priority: P3)

Un vecino propone un punto nuevo en `/obras/{cui}/proponer`. En lugar del dibujo plano actual, ve el
área de la obra sobre el mismo mapa con calles, su ubicación y la línea hacia donde mira la cámara;
toca el mapa para fijar el rumbo, como hoy.

**Why this priority**: Mejora la orientación, pero `/proponer` ya funciona con el SVG. La 011 deja
especificadas las props y la tarea es opcional para esta entrega.

**Independent Test**: Con una obra de demostración que acepta propuestas, `/proponer` muestra el
minimapa con el área, la ubicación y la línea de rumbo; tocar el mapa cambia el rumbo; sin WebGL se
ve el SVG actual.

**Acceptance Scenarios**:

1. **Given** una obra con área, **When** se abre `/proponer` con la ubicación disponible, **Then** el
   minimapa muestra el área, la ubicación y, si hay rumbo, la línea de rumbo.
2. **Given** el minimapa de `/proponer`, **When** se toca un lugar, **Then** el rumbo pasa a ser el
   de la ubicación hacia ese lugar, redondeado a grados enteros (igual que el SVG actual).
3. **Given** un navegador sin WebGL, **When** se abre `/proponer`, **Then** se ve el SVG actual
   (`MapaPropuesta`) sin perder ninguna función.

---

### Edge Cases

- Sin WebGL o con error al crear el mapa: la llegada sigue funcionando solo con texto (distancia,
  indicador y botón) y no queda un hueco vacío en la pantalla.
- La precisión del GPS cambia de buena a mala: el indicador sigue la misma regla que el botón
  (`impreciso` espera `captura.espera_gps_s`), sin parpadear entre estados en cada lectura.
- El punto está `inactivo`: no se monta el minimapa (se mantiene el mensaje de hoy).
- La copia sin conexión se borró en `/mapa` con la llegada abierta en otra pestaña: el minimapa
  sigue con la lectura remota la próxima vez que se monta.
- Idioma cambiado con el selector ES/EN: textos del indicador, aviso y nombre accesible cambian sin
  recrear el mapa.
- Lector de pantalla: los cambios de estado se anuncian una vez por cambio, no cada segundo.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Debe existir un componente reutilizable `MinimapaPMTiles` de altura fija entre 220 y
  260 px (token de diseño) que dibuje con el estilo de `configMapa()` (`estiloReal()` o
  `estiloDemo()`) y registre `pmtiles://` solo a través de `protocoloPmtiles()`, sin un segundo
  `addProtocol`.
- **FR-002**: El minimapa no debe hacer pedidos a otros orígenes: teselas, glyphs y estilo salen del
  mismo origen (`rutaMismoOrigen`). Ningún pedido del minimapa lleva la ubicación del vecino.
- **FR-003**: Si hay una copia del mapa guardada sin conexión, el minimapa debe usarla (la misma
  preparación que `/mapa`: `crearAlmacen().leer()` y `usarCopiaLocal`) y dibujar sin red.
- **FR-004**: Con la ubicación a `UMBRAL_LEJOS_M` o menos del punto, la llegada debe mostrar el
  minimapa con la ubicación y el punto, la distancia legible (`textoDistancia`: m o km) y el rumbo
  cardinal en palabras (`cardinal()`, claves `mapa.cardinal.*`). No debe mostrar grados numéricos.
- **FR-005**: La llegada debe mostrar un indicador del radio de validación con tres estados: «Lejos
  del punto», «Acercándote» (fuera del radio, a `FACTOR_ACERCANDOSE × radioM` o menos) y «Listo para
  capturar». El indicador y el botón de la cámara deben salir de la misma función pura; «Listo para
  capturar» equivale a botón habilitado (001 FR-003).
- **FR-006**: El indicador no debe depender solo del color: cada estado tiene texto y una forma o
  icono propios. Debe anunciarse con `role="status"` solo cuando cambia de estado.
- **FR-007**: El minimapa debe dibujar el radio del punto (`radioM`) como un círculo alrededor del
  marcador del punto, para que el vecino vea a qué distancia se habilita la cámara.
- **FR-008**: La llegada debe ofrecer «Ver en el mapa», que abre `/mapa?punto=<codigo>`; `/mapa` debe
  centrar el mapa en el punto y dejarlo elegido con su tarjeta abierta.
- **FR-009**: Con la ubicación a más de `UMBRAL_LEJOS_M`, sin permiso o sin geolocalización, la
  llegada no debe mostrar distancias ni rumbos; debe mostrar un aviso discreto propio de cada caso y
  el minimapa centrado en el punto. El botón de la cámara queda deshabilitado.
- **FR-010**: Sin WebGL o si el mapa falla al crearse, la llegada debe seguir funcionando con texto,
  sin dejar el espacio del minimapa vacío.
- **FR-011**: En la llegada el minimapa no debe ser interactivo (sin arrastre ni zoom por gestos) y
  no debe animar la cámara cuando el sistema pide reducir el movimiento.
- **FR-012**: El minimapa debe tener un nombre accesible (`role="img"`) que diga qué muestra y, si
  aplica, la distancia en palabras; no debe recibir foco cuando no es interactivo.
- **FR-013**: Todos los textos nuevos (indicador, avisos, botón, nombre accesible) deben estar en
  `es.ts` y `en.ts`; ninguno fijo en el código.
- **FR-014**: `MinimapaPMTiles` debe aceptar, además, un área GeoJSON opcional, una línea de rumbo
  opcional y una función opcional al tocar, de modo que pueda reemplazar a `MapaPropuesta` en
  `/obras/{cui}/proponer` conservando su comportamiento (tocar fija el rumbo) y con el SVG actual
  como respaldo sin WebGL.
- **FR-015**: La 011 no debe cambiar el backend, la API pública ni la base de datos.

### Key Entities

- **Estado de llegada**: `lejos_umbral` (más allá de `UMBRAL_LEJOS_M`), `sin_ubicacion`, `buscando`,
  `lejos` (fuera del radio, más allá del factor), `acercandose`, `esperando_gps` (impreciso dentro
  de la espera) y `listo`. Se calcula en el teléfono; nunca se envía.
- **Minimapa**: centro, zoom y marcadores (ubicación, punto con su radio); en `/proponer`, además,
  área de la obra y línea de rumbo.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: En las pruebas de la llegada (cerca, lejos y sin GPS), el registro de red no muestra
  ningún pedido a otro origen.
- **SC-002**: En ninguna prueba de la llegada aparece una distancia mayor que `UMBRAL_LEJOS_M`.
- **SC-003**: El estado «Listo para capturar» y el botón habilitado coinciden en el 100 % de los
  casos de la tabla de pruebas de la función de estado.
- **SC-004**: La revisión automática de accesibilidad (axe) no encuentra violaciones serias ni
  críticas en la llegada en sus tres situaciones.
- **SC-005**: Con la copia sin conexión guardada y la red cortada, el minimapa de la llegada se
  dibuja.

## Alcance y fuera de alcance

- **Dentro**: componente `MinimapaPMTiles`, llegada con indicador y avisos, enlace `/mapa?punto=`,
  props especificadas para `/proponer` (implementación opcional, US3).
- **Fuera**: área de la obra en la llegada (016), cambios de API o de base, navegación giro a giro,
  brújula en la llegada, cargar MapLibre en un fragmento aparte (hoy `/mapa` ya lo trae en el
  fragmento de entrada; la 011 no lo empeora).

## Assumptions

- `/mapa` (historia 3 de la 001 y la mejora del mapa real) ya está unido a `main`, con
  `ControlSinConexion` y `FuenteBlob`.
- La geolocalización del navegador entrega precisión (`accuracy`); `dentroDelRadio` ya la usa.
- El extracto real (`zona.pmtiles`) cubre la zona de las obras de demostración; si un punto queda
  fuera del extracto, el minimapa muestra el fondo sin calles, sin errores.
