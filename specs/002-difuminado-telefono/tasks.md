---
description: "Lista de tareas del difuminado en el teléfono"
---

# Tasks: Difuminado en el teléfono

**Input**: Documentos de diseño en `specs/002-difuminado-telefono/`

**Prerequisites**: [plan.md](./plan.md), [spec.md](./spec.md), [research.md](./research.md),
[data-model.md](./data-model.md), [contracts/edge-blur.md](./contracts/edge-blur.md),
[quickstart.md](./quickstart.md). Requiere la fase 2 de
[001/tasks.md](../001-captura-guiada/tasks.md) (base común).

**Tests**: El difuminado es crítico (principio VIII): todas las pruebas se escriben primero y
deben fallar. Cada FR-### tiene al menos una prueba con su ID en el nombre.

**Organization**: Por historia, en orden de prioridad: US1 y US3 (P1), luego US2 y US4 (P2).

## Format: `[ID] [P?] [Story] Descripción`

- **[P]**: puede correr en paralelo (archivos distintos, sin dependencias pendientes).
- **[Story]**: historia de la especificación (US1 a US4).

## Reglas para quien implemente

Las mismas de [001/tasks.md](../001-captura-guiada/tasks.md): trabajo solo local, sin desplegar;
ningún texto fijo; ningún SDK de nube fuera de los adaptadores. Además: solo modelos con licencia
compatible con Apache-2.0 (research.md D-31); ninguna foto real de personas en el repositorio
(research.md D-39); los números de comportamiento llegan a `procesarFoto` en `parametros`, leídos
del catálogo (001/research.md D-17), y las pruebas usan sus valores por defecto.

---

## Phase 1: Setup

- [x] T001 Agregar `onnxruntime-web` a `apps/web/package.json`, `onnxruntime-node` y `sharp` a `server/package.json`, y `fast-check` a `packages/edge-blur/package.json` (plan.md, Technical Context).
- [x] T002 [P] Crear `docs/modelos/README.md` con la plantilla de tarjeta de modelo (origen, licencia, datos de entrenamiento, versión, SHA-256, métricas en el conjunto de evaluación) según research.md D-31.
- [x] T003 [P] Crear `tools/modelos/obtener.ts` y el script `pnpm modelos:obtener`: descarga los ONNX de la versión vigente a `apps/web/public/modelos/`, verifica cada SHA-256 contra `packages/edge-blur/src/manifiesto.ts` y falla si no coincide (research.md D-36).
- [x] T004 [P] Agregar a la respuesta de las rutas de la app las cabeceras `Cross-Origin-Opener-Policy: same-origin` y `Cross-Origin-Embedder-Policy: credentialless`, y en la CSP `script-src` y `connect-src` sin orígenes externos para modelos y WASM, en `server/src/app.ts` y en la configuración de Vite (research.md D-35 y D-36).

---

## Phase 2: Foundational

**⚠️ CRITICAL**: Bloquea todas las historias de la 002.

### Pruebas primero (deben fallar)

- [x] T005 [P] Pruebas de propiedades en `packages/edge-blur/src/cajas.test.ts` con el nombre `FR-002`: el margen agrega `difuminado.margen_pct` por lado y se recorta a la imagen; la unión (NMS con IoU de 0,4) nunca pierde una caja aislada; las coordenadas de mosaico vuelven bien a la foto original.
- [x] T006 [P] Pruebas en `packages/edge-blur/src/mosaicos.test.ts` con los nombres `FR-003` y `FR-017`: los mosaicos de 640 px con 25% de traslape cubren toda la foto; la detección corre sobre la resolución original antes de reducir.
- [x] T007 [P] Batería de contrato de `edge-blur` en `packages/edge-blur/src/contrato.test.ts`, con las seis garantías de contracts/edge-blur.md y nombres `FR-002`, `FR-006`, `FR-007` y `FR-017`, usando un `Detector` falso y un `Lienzo` de referencia en memoria.

### Implementación

- [x] T008 Crear `packages/edge-blur/src/puertos.ts` con `Detector`, `Lienzo`, `ImagenRGBA`, `Caja` y `Rect` exactamente como en contracts/edge-blur.md.
- [x] T009 [P] Implementar `packages/edge-blur/src/cajas.ts` (margen, recorte y NMS) hasta que pase T005.
- [x] T010 [P] Implementar `packages/edge-blur/src/mosaicos.ts` (D-32) hasta que pase T006.
- [x] T011 Implementar `packages/edge-blur/src/tratamiento.ts` (pixelado de `max(8 px, lado/8)` más desenfoque de `max(6 px, lado/10)`, D-33) y `procesarFoto` en `packages/edge-blur/src/index.ts` (detectar, difuminar, reducir a `difuminado.lado_max_px`, codificar en WebP 0,8 y bajar hasta 0,6 si pasa de 700 KB, D-34), conservando `puedeSubirse`, hasta que pase T007.
- [x] T012 Crear `packages/edge-blur/src/manifiesto.ts` con nombre, versión y SHA-256 de cada modelo vigente, y la migración `migrations/0006_detectores.sql` con la tabla de data-model.md `detectores` (`nombre`, `version`, `sha256`, `estado`), con lectura pública y un solo `vigente` por nombre.
- [x] T013 Documentar los modelos en `docs/modelos/caras-yunet.md` y `docs/modelos/placas.md` según research.md D-31, con la licencia verificada de punta a punta (código, pesos y origen): LPD-YuNet de OpenCV Zoo (Apache-2.0, con su LICENSE y atribución) como candidato de placas, y open-image-models solo medido en local, sin publicar sus pesos, mientras no tengan licencia declarada. Sin entrenar ningún detector. Publicar los primeros ONNX con su huella en el manifiesto de T012.
- [ ] T043 Medición temprana, justo después de T013 y antes del conjunto de 200 fotos: medir LPD-YuNet en local con una muestra de 20 a 30 fotos de evaluación con placas peruanas (del bucket privado, D-39), con el script mínimo `tools/evaluacion/muestra.ts` y el comando `pnpm evaluacion:muestra` (que luego reutiliza T037), y publicar el resultado tal cual en `docs/modelos/placas.md` (cobertura por placa legible, tamaño de placa y tiempo).

**Checkpoint**: `edge-blur` completo y probado con detectores falsos.

---

## Phase 3: User Story 1 - La foto sale del teléfono ya protegida (Priority: P1) 🎯 MVP

**Goal**: El teléfono cubre caras y placas, incluso lejanas, con margen; el vecino ve la foto
protegida; el archivo sale sin metadatos y con `difuminado.lado_max_px` como máximo.

**Independent Test**: quickstart.md, escenarios 1, 2, 3, 8 y 10.

### Tests for User Story 1 ⚠️

- [x] T014 [P] [US1] Prueba de integración en `packages/edge-blur/src/modelos-reales.test.ts` con los nombres `FR-001` y `FR-003`: con los ONNX reales en Node, las imágenes sintéticas de `packages/edge-blur/src/__fixtures__/` (caras y placas a varias distancias, sin personas reales) salen con todas las zonas cubiertas, incluida una cara de 25 px en una foto de 4000 px.
- [x] T015 [P] [US1] Prueba en `packages/edge-blur/src/metadatos.test.ts` con el nombre `FR-006`: el archivo de salida no tiene EXIF, XMP ni IPTC aunque la entrada los tenga; lado mayor de 2048 px o menos.
- [x] T016 [P] [US1] Prueba e2e en `tests/e2e/difuminado.spec.ts` con los nombres `FR-004` y `FR-012`: durante el proceso hay un indicador de progreso que se anuncia y la interfaz responde; ningún pedido de red lleva la foto original.
- [x] T017 [P] [US1] Prueba e2e de rendimiento en `tests/e2e/rendimiento-difuminado.spec.ts` para SC-003, con la CPU limitada 4x: el 90% de 20 fotos sintéticas termina en menos de 4 s.

### Implementation for User Story 1

- [x] T018 [US1] Implementar `apps/web/src/workers/difuminado.worker.ts`: `Detector` con `onnxruntime-web` (WASM con SIMD, hilos si hay aislamiento de origen, WebGPU si existe) y `Lienzo` con `OffscreenCanvas`; carga los modelos una vez y los reutiliza (research.md D-35).
- [x] T019 [US1] Implementar `apps/web/src/difuminado/` (pantalla de revisión de la foto protegida con progreso, estados anunciados por lector de pantalla y botón "Enviar") y conectarla después de la captura en lugar del difuminado falso de la tarea T054 de la 001, hasta que pasen T016 y T017.
- [x] T020 [US1] Hacer que la cola de envío de la 001 (`apps/web/src/cola/`) guarde el resultado `ok` de `procesarFoto` con sus campos de data-model.md `capturas` (`zonas_auto`, `zonas_vecino`, `version_detectores_tel`) y que la reserva de captura los envíe (FR-016).
- [x] T021 [US1] Agregar al catálogo `apps/web/src/i18n/es.ts` y `en.ts` los textos de progreso, revisión y errores `errores.difuminado.<motivo>` (FR-013).
- [x] T041 [P] [US1] Pruebas con el nombre `FR-018` en `packages/edge-blur/src/placas-bajo-meta.test.ts` y `tests/e2e/placas-bajo-meta.spec.ts`: con un detector `placas` vigente marcado `bajo_meta`, `procesarFoto` sigue difuminando placas y marca `placas_bajo_meta`; la captura registra la versión del detector; la pantalla de captura y la de revisión muestran el aviso "Esta versión puede no detectar todas las placas. Toca las que veas para cubrirlas." en es y en; con un detector que cumple la meta, el aviso no aparece y la marca es falsa.
- [x] T042 [US1] Implementar el aviso de detector bajo la meta (FR-018) hasta que pase T041: agregar a `detectores` las columnas de data-model.md `detectores.cobertura_medida` y `detectores.bajo_meta` en `migrations/0006_detectores.sql` (T012) y llevarlas al manifiesto; agregar la columna de data-model.md `capturas.placas_bajo_meta` en `migrations/0007_capturas_revision.sql` (T033), que la revisión del servidor (T034) también fija; y los textos `difuminado.placasBajoMeta.*` al catálogo.

**Checkpoint**: La historia 1 funciona sola.

---

## Phase 4: User Story 3 - Si el difuminado falla, la foto no se sube (Priority: P1)

**Goal**: Con modelos que no cargan, que no pasan la huella o que fallan, nada se sube; la foto
queda pendiente en el espacio privado del sitio hasta `difuminado.pendiente_max_horas`.

**Independent Test**: quickstart.md, escenarios 4 y 5.

### Tests for User Story 3 ⚠️

- [x] T022 [P] [US3] Prueba en `apps/web/src/workers/verificacion-modelos.test.ts` con el nombre `FR-008`: un modelo con otra huella se rechaza antes de cargarse; un modelo servido desde otro origen se rechaza.
- [x] T023 [P] [US3] Prueba en `apps/web/src/cola/pendientes-difuminar.test.ts` con el nombre `FR-007`: la foto original va a OPFS y nunca a la galería ni a `cola_envio`; reintenta cuando los modelos vuelven; a las 24 h se borra y emite el aviso.
- [x] T024 [P] [US3] Prueba e2e en `tests/e2e/falla-cerrada.spec.ts` con el nombre `FR-007` y SC-005: con el modelo alterado o la red de modelos cortada, no sale ningún pedido de subida; aparece el aviso de foto pendiente.

### Implementation for User Story 3

- [x] T025 [US3] Implementar en `apps/web/src/workers/difuminado.worker.ts` la descarga desde `/modelos/`, la verificación SHA-256 con `crypto.subtle` contra `manifiesto.ts` y la Cache Storage `modelos-v<n>` (data-model.md, teléfono), hasta que pase T022.
- [x] T026 [US3] Implementar `apps/web/src/cola/pendientes-difuminar.ts` con OPFS e IndexedDB según data-model.md (teléfono, `pendientes_difuminar`: `id`, `punto_codigo`, `capturada_en`, `intentos`), los reintentos y el borrado al cumplir `difuminado.pendiente_max_horas`, hasta que pasen T023 y T024.

**Checkpoint**: US1 y US3 juntas cumplen el principio I en el teléfono.

---

## Phase 5: User Story 2 - El vecino difumina zonas extra (Priority: P2)

**Goal**: El vecino toca zonas para difuminarlas con el mismo tratamiento y puede deshacer solo
las suyas.

**Independent Test**: quickstart.md, escenario 6.

### Tests for User Story 2 ⚠️

- [x] T027 [P] [US2] Prueba en `packages/edge-blur/src/zonas-vecino.test.ts` con el nombre `FR-005`: las zonas del vecino reciben el mismo tratamiento y margen; deshacer quita solo las del vecino.
- [x] T028 [P] [US2] Prueba e2e en `tests/e2e/zonas-vecino.spec.ts` con el nombre `FR-005`: tocar agrega una zona, "deshacer" la quita y las automáticas no se pueden quitar; se puede hacer con teclado.

### Implementation for User Story 2

- [x] T029 [US2] Agregar las zonas del vecino a `apps/web/src/difuminado/` (tocar, arrastrar para ajustar el tamaño, deshacer y alternativa con teclado) y pasarlas como `zonasVecino` a `procesarFoto`, hasta que pasen T027 y T028.

---

## Phase 6: User Story 4 - Segunda revisión en el servidor (Priority: P2)

**Goal**: Cada foto entra en cuarentena, el servidor quita los metadatos, la revisa con los
mismos detectores, corrige lo que falte y marca "corregida en servidor"; ninguna foto sin revisar
llega a moderación.

**Independent Test**: quickstart.md, escenario 7.

### Tests for User Story 4 ⚠️

- [x] T030 [P] [US4] Prueba pgTAP en `tests/db/capturas_revision.test.sql` con el nombre `FR-009`: una captura sin `revisada_en` no aparece en la vista de la cola de moderación; `anon` no lee capturas en cuarentena.
- [x] T031 [P] [US4] Pruebas de ruta en `server/src/rutas/v1/capturas.revision.test.ts` con los nombres `FR-010` y `FR-011`: una foto con una cara sin cubrir sale corregida y marcada; el objeto recibido se borra; una foto con EXIF se guarda sin él; se registran las versiones de detectores y los conteos (`FR-016`).
- [x] T032 [P] [US4] Prueba en `server/src/rutas/cron.revision.test.ts` con el nombre `FR-009`: las capturas que quedaron en cuarentena sin revisar se reintentan en lotes que caben en 50 s.

### Implementation for User Story 4

- [x] T033 [US4] Migración `migrations/0007_capturas_revision.sql`: agregar a `capturas` las columnas de data-model.md `capturas` (`zonas_auto`, `zonas_vecino`, `zonas_servidor`, `corregida_en_servidor`, `version_detectores_tel`, `version_detectores_srv`, `revisada_en`) y el estado `revisada` con sus transiciones, hasta que pase T030.
- [x] T034 [P] [US4] Implementar `server/src/difuminado/detector-node.ts` (`onnxruntime-node` con los mismos ONNX y el mismo manifiesto) y `server/src/difuminado/lienzo-sharp.ts` (quita metadatos y vuelve a codificar).
- [x] T035 [US4] Completar `POST /v1/capturas/{id}/confirmar` en `server/src/rutas/v1/capturas.ts`: descarga de `cuarentena/`, revisión con `procesarFoto`, guardado solo de la versión revisada en `revisadas/`, borrado del objeto recibido y marca "corregida en servidor" (research.md D-38), hasta que pase T031.
- [x] T036 [US4] Agregar a `server/src/rutas/cron.ts` la tarea de reintento de revisiones pendientes (research.md D-38), hasta que pase T032.

---

## Phase 7: Polish & Cross-Cutting Concerns

- [ ] T037 Crear `tools/evaluacion/` (manifiesto con SHA-256, anotaciones COCO y `medir.ts`) y el script `pnpm evaluacion`, que lee las fotos del bucket privado de evaluación por una ruta local configurable y falla si no se cumplen SC-001 y SC-002 (FR-014, research.md D-39). Sin fotos en el repositorio.
- [x] T038 [P] Prueba de tamaño en `packages/edge-blur/src/tamano.test.ts` para SC-007: el 95% de las imágenes sintéticas grandes sale con 700 KB o menos.
- [x] T039 [P] Prueba e2e de accesibilidad en `tests/e2e/a11y-difuminado.spec.ts`: axe sin errores críticos en la pantalla de revisión, en es y en en.
- [x] T040 Correr la guía de [quickstart.md](./quickstart.md), anotar en `docs/build-log.md` los tiempos medidos en el teléfono de referencia y revisar que FR-001 a FR-018 tengan su prueba.

---

## Dependencies & Execution Order

- **Fase 1**: sin dependencias. **Fase 2**: depende de la fase 1 y de la fase 2 de la 001.
- **US1 (fase 3)**: depende de la fase 2 y de la captura de la 001 (US1 de la 001, T052 a T054).
- **US3 (fase 4)**: depende de T018 (Worker).
- **US2 (fase 5)**: depende de T019 (pantalla de revisión).
- **US4 (fase 6)**: depende de la fase 2 y de la ruta `confirmar` de la 001 (T046).
- **T043**: justo después de T013; necesita la muestra de 20 a 30 fotos con placas
  (prerrequisito de Marco). No bloquea las historias, pero su resultado se conoce antes de
  armar el conjunto de 200.
- **Polish**: al final. T037 necesita las fotos de evaluación (prerrequisito de Marco).

### Parallel Opportunities

- Fase 2: T005 a T007 en paralelo; luego T009 y T010.
- US1: T014 a T017 en paralelo.
- US4 puede avanzar en paralelo con US1, US2 y US3 (servidor y teléfono no comparten archivos
  salvo `edge-blur`, ya terminado).

## Parallel Example: User Story 4 junto a User Story 1

```bash
Task: "T018 apps/web/src/workers/difuminado.worker.ts"        # US1, teléfono
Task: "T034 server/src/difuminado/detector-node.ts"            # US4, servidor
Task: "T031 server/src/rutas/v1/capturas.revision.test.ts"     # US4, pruebas
```

## Implementation Strategy

1. Fase 1, fase 2 (el paquete `edge-blur` probado con detectores falsos).
2. US1 y US3 juntas: es el mínimo que cumple el principio I en el teléfono. **Parar y validar.**
3. US4: segunda revisión; requisito para publicar cualquier foto (004).
4. US2: zonas del vecino.
5. Cada paso, un PR con el CI en verde.

## Cobertura de requisitos

| FR | Pruebas |
|---|---|
| FR-001 | T014 |
| FR-002 | T005, T007 |
| FR-003 | T006, T014 |
| FR-004 | T016 |
| FR-005 | T027, T028 |
| FR-006 | T007, T015 |
| FR-007 | T007, T023, T024 |
| FR-008 | T022 |
| FR-009 | T030, T032 |
| FR-010 | T031 |
| FR-011 | T031 |
| FR-012 | T016 |
| FR-013 | T021, T039 |
| FR-014 | T037 (pendiente: fotos privadas); T040 deja `tests/evaluacion/fr-014.test.ts` |
| FR-015 | Todas: escritas antes de implementar; T040 deja `packages/edge-blur/src/pruebas-antes.test.ts` |
| FR-016 | T020, T031 |
| FR-017 | T006, T007 |
| FR-018 | T041 (T043 y T037 publican el resultado medido) |

## Notas de relevo

T043 no se midió: la muestra de 20 a 30 fotos de evaluación con placas (D-39) no está en esta
máquina. `pnpm evaluacion:muestra` ya existe y falla si falta `OBRAVECINA_EVALUACION_MUESTRA`.
Cuando Marco deje la carpeta, hay que correr el comando y publicar el JSON tal cual en
`docs/modelos/placas.md`. El resto de la fase 1 y de la fase 2 (T001 a T013) quedó hecho.
La migración real es `migrations/20261217014500_detectores.sql`; `0006_detectores.sql` solo
marca el orden (ADR 0004).

Historia 1 (T014 a T021, T041 y T042) quedó hecha. T043 sigue pendiente: no hay muestra
privada de evaluación. Las columnas de T042 no se agregaron a la migración ya aplicada de
T012 ni a la de revisión de la historia 4: van en
`migrations/20261217020100_detectores_bajo_meta.sql` y
`migrations/20261217020101_capturas_difuminado.sql`. Mientras no se mida SC-002, el detector
de placas publicado queda `bajo_meta` y el aviso de FR-018 aparece.

T038, T039 y T040 quedaron hechos. T037 y T043 siguen sin marcar: faltan las fotos privadas
de evaluación (D-39). `pnpm evaluacion` no existe hasta T037. Los tiempos de SC-003 se
midieron en Chromium emulado (Pixel 7, CPU 4x), no en un teléfono físico.

Historias 3 y 2 (T022 a T029) quedaron hechas. T043 sigue sin marcar. La caché de modelos
usa `modelos-v1`. Las fotos sin difuminar viven en OPFS `pendientes/<id>` y en IndexedDB
`pendientes_difuminar`; la versión de la base del teléfono pasó a 3.

Historia 4 (T030 a T036) quedó hecha. T043 y T037 siguen sin marcar: falta la muestra
privada de evaluación. La migración real es
`migrations/20261217033000_capturas_revision.sql`; `0007_capturas_revision.sql` solo marca
el orden. Las columnas `zonas_auto`, `zonas_vecino` y `version_detectores_tel` ya estaban
en `migrations/20261217020101_capturas_difuminado.sql`. El código anterior sigue pudiendo
pasar `en_cuarentena` a `aprobada` o `rechazada`.
