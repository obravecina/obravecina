# Feature Specification: Simulación de captura en obras de demostración

**Feature Branch**: `012-simulacion-demo-evaluacion`

**Created**: 2026-12-21

**Status**: Draft

**Input**: User description: "012 · Simulación de captura para quien evalúa el proyecto a distancia.
Botón «Probar captura en modo demostración» solo cuando la obra o el punto son de demostración
(nunca en obras reales). Permite recorrer la cámara, la silueta fantasma (opacidad 0.6) y el aviso
de difuminado, con la etiqueta visible «Simulación de demostración — no se publica en una obra
real». Sin saltarse la validación GPS del servidor, sin subir fotos falsas y sin debilitar
`tests/despliegue/sin-difuminado-falso.sh`. Revisar si choca con la constitución."

## Clarifications

### Session 2026-12-21

- Q: ¿Dónde está la marca «es de demostración»? → A: No hay columna `es_demostracion` en obras ni
  en puntos: vive en `municipalidades.es_demostracion`, que solo se pone al crear la municipalidad y
  no se puede quitar ni poner después (principio II, disparador `proteger_marca_demostracion`).
  `GET /api/v1/puntos/{codigo}` no la trae, pero `GET /api/v1/publica/obras/{cui}` ya devuelve
  `obra.demostracion` (010 FR-017). La 012 usa esa respuesta con el `obra.cui` del punto. Sin
  cambios de backend ni de base.
- Q: ¿Qué pasa si no se puede saber si es de demostración (sin CUI, 404, error o sin red)? → A: Se
  falla cerrado: no se ofrece la simulación.
- Q: ¿La simulación difumina de verdad? → A: Sí. Usa el mismo componente `Revision` y los mismos
  modelos que la captura real, en el teléfono. Si los modelos no cargan, se muestra el error y la
  foto se descarta: no hay resultado inventado ni se usa `VITE_DIFUMINADO_FALSO`.
- Q: ¿Pide la ubicación? → A: No. La simulación no lee el GPS ni lo necesita, porque no envía nada.
  La captura real no cambia: sigue exigiendo el radio en el teléfono y en el servidor
  (`fuera_del_radio`).
- Q: ¿Qué pasa con la foto? → A: Queda solo en la memoria de la pestaña. No se envía, no entra a la
  cola de envío (`cola_envio`) ni a la lista de fotos por difuminar, y se libera al terminar o al
  salir de la pantalla.
- Q: ¿Se puede opinar después? → A: No. La opinión exige una captura real (principio V: una opinión
  por persona, punto y semana); la simulación termina con «Probar otra vez» y «Volver al punto».
- Q: ¿Qué pasa si la persona evalúa desde un escritorio sin cámara, o niega el permiso? → A: Se
  muestra un mensaje claro según el motivo, con «Volver al punto»: sin cámara (`NotFoundError` o
  `OverconstrainedError`), permiso negado (`NotAllowedError` o `SecurityError`, con cómo volver a
  darlo en el navegador) o cámara ocupada por otra app (`NotReadableError`). No se ofrece una imagen
  de reemplazo, no se abre el difuminado y no se envía ni se guarda nada. La regla de «ningún pedido
  distinto de `GET` y ninguna escritura local» rige también en este camino.
- Q: ¿Choca con la constitución? → A: No, con las condiciones de arriba. La revisión principio por
  principio está en «Revisión constitucional». Si alguna condición no se pudiera cumplir, la
  alternativa más segura es no ofrecer la simulación y dejar solo el recorrido guiado de
  `/como-funciona` (010).

## Revisión constitucional

| Principio | Riesgo | Cómo se evita | Resultado |
|---|---|---|---|
| I. Privacidad primero | Que una foto sin difuminar salga del teléfono o se guarde; que se lea la ubicación | No hay envío ni almacenamiento; el difuminado es el real; no se pide la ubicación | Sin conflicto |
| II. Vecinos sin cuenta / demostración | Ampliar la excepción de demostración a otra cosa | La simulación no es una excepción: no da acceso a datos ni crea ninguno; solo se ofrece donde la marca inmutable de demostración está puesta | Sin conflicto |
| III. Seguridad verificable | Que el cliente decida algo que debe validar el servidor | El servidor no recibe nada; la marca de demostración la da el servidor y el cliente falla cerrado | Sin conflicto |
| IV. La IA ayuda | — | La simulación no usa IA de texto | No aplica |
| V. Sentimiento | Opiniones sin captura real | No se ofrece opinar | Sin conflicto |
| VIII. Pruebas primero | El difuminado y los límites de envío son críticos | Pruebas de «ningún envío ni almacenamiento» escritas antes; `sin-difuminado-falso.sh` sin cambios | Sin conflicto |
| IX. Bilingüe y accesible | Etiqueta solo visual | Etiqueta en es/en, siempre visible y leída por lectores de pantalla | Sin conflicto |
| X. Solo datos de demostración | Mostrar una obra real como demo | Solo con `obra.demostracion === true` | Sin conflicto |
| XIII. Configurable | Un parámetro que debilite I a V | La 012 no agrega parámetros | Sin conflicto |

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Probar la captura sin estar en el punto (Priority: P1)

Una persona evalúa el proyecto desde otra ciudad. Abre un punto de la obra de demostración y ve
«Probar captura en modo demostración». Al pulsarlo, se abre la cámara con la silueta fantasma
encima y una etiqueta fija que dice «Simulación de demostración — no se publica en una obra real».
Toma la foto, ve cómo el teléfono difumina las caras y las placas, y lee que la foto no salió de su
teléfono.

**Why this priority**: Hoy la captura solo se habilita dentro del radio del punto, así que quien
evalúa a distancia nunca ve la parte central del producto.

**Independent Test**: Con las semillas de demostración, la cámara falsa de Chromium y sin
ubicación cercana, se abre un punto de demostración, se pulsa el botón, se toma la foto y se ve la
revisión difuminada; el registro de red no muestra ningún envío y el almacenamiento local no cambia.

**Acceptance Scenarios**:

1. **Given** un punto de una obra con `obra.demostracion === true`, **When** se abre su ficha o su
   llegada, **Then** se ve el botón «Probar captura en modo demostración».
2. **Given** el botón, **When** se pulsa, **Then** se abre `/p/{codigo}/simulacion` con la cámara,
   la silueta al 60 % de opacidad (si el punto tiene silueta) y la etiqueta fija visible.
3. **Given** la cámara de la simulación, **When** se pulsa «Tomar foto», **Then** la foto pasa por
   el difuminado real del teléfono y se muestra la revisión con las zonas difuminadas.
4. **Given** la revisión, **When** se confirma, **Then** se ve «Así se protegería tu foto. Esta
   simulación no se envía ni se guarda.» con «Probar otra vez» y «Volver al punto», sin formulario
   de opinión.
5. **Given** toda la simulación, **When** se observa la red y el almacenamiento, **Then** no hay
   ningún pedido distinto de `GET` y nada se escribe en IndexedDB ni en OPFS.
6. **Given** un escritorio sin cámara, o el permiso de cámara negado, **When** se pulsa el botón de
   simulación, **Then** se ve un mensaje claro según el motivo (sin cámara, permiso negado con cómo
   volver a darlo, o cámara ocupada) y «Volver al punto», sin imagen de reemplazo, sin envíos y sin
   escrituras locales.

---

### User Story 2 - Nunca en una obra real (Priority: P1)

Un vecino abre un punto de una obra real. No ve el botón de simulación. Si alguien escribe a mano
`/p/{codigo}/simulacion` de un punto real, ve que la simulación no está disponible.

**Why this priority**: Una simulación en una obra real confundiría a los vecinos y mezclaría datos
reales con pruebas (principio X).

**Independent Test**: Con un punto de otra municipalidad (no de demostración), la ficha y la
llegada no tienen el botón, y la ruta directa muestra el aviso de no disponible.

**Acceptance Scenarios**:

1. **Given** un punto con `obra.demostracion` ausente o `false`, **When** se abre su ficha o su
   llegada, **Then** no hay botón de simulación.
2. **Given** un punto real, **When** se abre `/p/{codigo}/simulacion`, **Then** se ve «La
   simulación solo está disponible en obras de demostración.» y un enlace al punto, sin abrir la
   cámara.
3. **Given** que la consulta de la marca falla o no hay red, **When** se abre un punto, **Then** no
   hay botón (falla cerrado).

---

### Edge Cases

- Permiso de cámara denegado o sin cámara: se explica y no se ofrece ninguna imagen de reemplazo.
- Modelos de difuminado que no cargan: se muestra el error real del difuminado y la foto se
  descarta; no se guarda como «pendiente de difuminar».
- El punto no tiene silueta: la cámara se abre sin silueta y lo dice, como en la captura real.
- La persona sale de la pantalla a mitad de camino: se detiene la cámara y se libera la foto.
- La persona está, de hecho, dentro del radio de un punto de demostración: la captura real sigue
  disponible por su camino normal; la simulación es otro botón y no la reemplaza.
- Idioma cambiado a mitad de la simulación: la etiqueta y los textos cambian; la etiqueta nunca
  desaparece.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: La ficha (`/p/{codigo}`) y la llegada (`/p/{codigo}/llegada`) deben mostrar «Probar
  captura en modo demostración» solo si `GET /api/v1/publica/obras/{cui}` del `obra.cui` del punto
  responde `obra.demostracion === true`.
- **FR-002**: Si el punto no tiene CUI, si la respuesta es 404 o error, si no hay red o si
  `demostracion` no es `true`, no debe aparecer el botón (falla cerrado).
- **FR-003**: `/p/{codigo}/simulacion` debe repetir la verificación de FR-001; si no se cumple, debe
  mostrar el aviso de no disponible y un enlace al punto, sin pedir la cámara.
- **FR-004**: Durante toda la simulación debe verse la etiqueta «Simulación de demostración — no se
  publica en una obra real» (es/en), sin forma de cerrarla, con `role="note"`, y el título de la
  página debe incluir «Simulación».
- **FR-005**: La cámara de la simulación debe mostrar la silueta del punto superpuesta con opacidad
  0.6 (token de diseño) y un botón «Tomar foto» disponible desde el inicio.
- **FR-006**: La foto tomada debe pasar por el mismo difuminado real del teléfono (`Revision` y sus
  modelos); si falla, debe mostrarse el error y descartarse la foto.
- **FR-007**: La simulación no debe hacer ningún pedido distinto de `GET`; en particular, ninguno a
  `/api/v1/capturas`, `/api/v1/capturas/disponibilidad`, `/api/v1/opiniones` ni a una URL de
  subida firmada.
- **FR-008**: La simulación no debe escribir en IndexedDB ni en OPFS (ni `cola_envio` ni fotos por
  difuminar) y debe liberar la foto y detener la cámara al terminar o al salir.
- **FR-009**: La simulación no debe pedir la ubicación ni leer el GPS.
- **FR-010**: La captura real no debe cambiar: el radio se sigue exigiendo en el teléfono y el
  servidor sigue rechazando con `fuera_del_radio`.
- **FR-011**: `tests/despliegue/sin-difuminado-falso.sh` y su paso en el CI no deben cambiar, y el
  código de la simulación no debe mencionar `VITE_DIFUMINADO_FALSO`.
- **FR-012**: Al final de la simulación no debe ofrecerse opinar; debe ofrecerse «Probar otra vez» y
  «Volver al punto».
- **FR-013**: La simulación debe explicar, en una frase, que la foto no sale del teléfono y que el
  difuminado es el mismo que en una captura real.
- **FR-014**: Sin cámara (`NotFoundError`, `OverconstrainedError`), con el permiso negado
  (`NotAllowedError`, `SecurityError`) o con la cámara ocupada (`NotReadableError`), la simulación
  debe mostrar un mensaje propio de cada motivo y «Volver al punto». No debe ofrecer una imagen de
  reemplazo ni abrir el difuminado, y en ese camino también rigen FR-007 y FR-008 (nada se envía ni
  se guarda).
- **FR-015**: Todos los textos nuevos deben estar en `es.ts` y `en.ts`; los controles deben tener
  al menos 44 px y foco visible; el foco pasa al encabezado de cada paso.
- **FR-016**: La 012 no debe cambiar el backend, la API pública ni la base de datos.

### Key Entities

- **Marca de demostración**: `obra.demostracion` de la vista pública (origen:
  `municipalidades.es_demostracion`, inmutable). Solo se lee.
- **Toma simulada**: la foto y su versión difuminada, solo en memoria; no tiene identificador ni se
  guarda.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: En la prueba de extremo a extremo de la simulación, cero pedidos distintos de `GET` y
  cero cambios en IndexedDB.
- **SC-002**: En obras que no son de demostración, el botón aparece 0 veces en las pruebas de ficha
  y llegada.
- **SC-003**: `sin-difuminado-falso.sh` pasa en el CI sin cambios en el script.
- **SC-004**: La revisión automática de accesibilidad (axe) no encuentra violaciones serias ni
  críticas en los pasos de la simulación.
- **SC-005**: Una persona que nunca usó ObraVecina recorre la simulación completa en menos de 2
  minutos (medido a mano, anotado en el build-log).

## Alcance y fuera de alcance

- **Dentro**: botón, ruta `/p/{codigo}/simulacion`, cámara con silueta, difuminado real, pantalla
  final, verificaciones de no envío y no almacenamiento.
- **Fuera**: simular la opinión, simular el envío o la moderación, guardar la foto en la galería,
  cualquier cambio en la captura real, alineación automática con brújula en la simulación.

## Assumptions

- La 010 (FR-017: `obra.demostracion` en la vista pública) está unida a `main`.
- Las obras de demostración tienen una instantánea pública; si falta, el botón no aparece (FR-002).
- Las e2e usan la cámara falsa de Chromium ya configurada en `playwright.config.ts`.
