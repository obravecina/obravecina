---
description: "Lista de tareas de los puntos propuestos por vecinos"
---

# Tasks: Puntos propuestos por vecinos

**Input**: Documentos de diseño en `specs/005-puntos-propuestos/`

**Prerequisites**: [plan.md](./plan.md), [spec.md](./spec.md), [research.md](./research.md),
[data-model.md](./data-model.md), [contracts/propuestas.openapi.yaml](./contracts/propuestas.openapi.yaml),
[contracts/pantallas.md](./contracts/pantallas.md), [quickstart.md](./quickstart.md). Requiere la
001, la 002, la 003 y la 004 ya unidas a `main`.

**Tests**: Distancia, área, duplicado, cupo semanal, permisos y máximo de puntos son críticos
(principio VIII, FR-017). Sus pruebas van primero y deben fallar. Cada FR-### tiene al menos una
prueba con su ID en el nombre.

**Organization**: Por historia. Primero las P1 (US1, US2, US3) y después las P2 (US4, US5).

## Format: `[ID] [P?] [Story] Descripción`

- **[P]**: puede correr en paralelo (archivos distintos, sin dependencias pendientes).
- **[Story]**: historia de la especificación (US1 a US5).

## Reglas para quien implemente

- **Hexagonal**: `packages/domain` no importa SDK de nube, `fetch`, React ni nada de `apps/web`.
  Toda lógica de AWS o de infraestructura va en `packages/adapters-*` (principio VI).
- **Migraciones**: nuevas y aditivas, con marca de tiempo UTC `AAAAMMDDHHMMSS_nombre.sql`. Se
  crean con `local migration create`; los nombres de aquí solo marcan el orden. No se edita una
  migración ya aplicada. Compatibles con la anterior (columnas nullable, `CHECK` ampliados).
- **RLS y auditoría**: una política por operación y rol, con `(select auth.uid())`, sin
  `SECURITY DEFINER`. Cada decisión escribe en `auditoria` (FR-015).
- Los números salen de `parametro_vigente` (D-17), nunca de literales.
- Los textos de `apps/web` solo entran por `apps/web/src/i18n/es.ts` y `en.ts`.
- Ningún secreto en el repositorio. Solo datos de demostración (principio X).
- **Fuera de alcance**: no se edita `specs/009`, ni el backlog diferido (mosaicos del mapa y CSP,
  silueta `K7MPQ2RX`, brújula e inclinación, difuminado manual extra, estilo de estado activo de
  la encuesta).
- **Git**: autor `mbejar <23174416+mbejar@users.noreply.github.com>`, sin `Co-authored-by`. No
  correr `scripts/desplegar-preview.sh` ni los otros scripts exclusivos de Marco.
- **Gate de cierre de fase**: `pnpm lint && pnpm typecheck && pnpm test`; con migraciones
  tocadas, también `pnpm test:db`.

---

## Phase 1: Setup

**Purpose**: Claves del catálogo, tipos compartidos y semillas. Sin dependencias.

- [x] T001 [P] Agregar a `packages/domain/src/configuracion/catalogo.ts` las 10 claves de la 005 y su prueba en `packages/domain/src/configuracion/catalogo.test.ts`, con los rangos y niveles del inventario de la 009 (solo lectura, sin editarla): `propuesta.distancia_max_m` (300 m, 100–1000, obra), `propuesta.duplicado_distancia_m` (15 m, 5–50, municipalidad), `propuesta.duplicado_rumbo_grados` (30°, 10–90, municipalidad), `propuesta.por_telefono_obra_semana` (1, 1–3, municipalidad), `propuesta.motivo_max_caracteres` (200, 100–500, municipalidad, solo bajar), `propuesta.atrasada_dias` (**7 días**, 3–14, municipalidad; D-70), `obra.puntos_max_activos` (12, 3–30, obra), `propuesta.cupo_retencion_semanas` (2, 1–2, instalación, solo bajar) y `propuesta.codigo_consulta_dias` (90, 30–180, municipalidad, solo bajar) (research.md D-70, D-71). Agregar además una migración aditiva `migrations/<UTC>_parametros_propuestas.sql` que inserte esas claves en `parametros_defecto`, generada desde el catálogo como hizo la 004 con `migrations/20261217170000_parametros_panel.sql`, y su prueba en `tests/db/parametros_propuestas.test.sql`. Debe quedar antes de T011.
- [x] T002 [P] Crear `packages/domain/src/motivos-rechazo-propuesta.ts` con la lista cerrada de cinco motivos (`no_muestra_la_obra`, `ya_existe_punto`, `lugar_no_seguro`, `lugar_privado`, `otro`) y su prueba `packages/domain/src/motivos-rechazo-propuesta.test.ts` con el nombre `FR-006` (research.md D-71).
- [x] T003 [P] Crear `packages/domain/src/codigo-propuesta.ts` (generar de 12 caracteres, normalizar sin guiones y en mayúsculas, hash sha256 en base64url) y su prueba `packages/domain/src/codigo-propuesta.test.ts` con el nombre `FR-005` (D-62). Citar `data-model.md` `propuestas_punto.codigo_hash`. Solo `node:crypto`/Web Crypto, sin SDK.
- [x] T004 [P] Crear la migración aditiva `migrations/<UTC>_semillas_propuestas.sql` (no existe un script de semillas: las actuales son migraciones, `20261215180635_semillas_demostracion.sql` y `20261217180100_panel_demo_obra.sql`) con la obra con área poligonal, tres puntos activos, máximo de 4, cuatro propuestas en revisión (válida, rumbo desviado, posible duplicado y para rechazar) y una obra en su máximo, con coordenadas generadas por `geo.desplazar` y sin direcciones reales. Debe ir después de T011 a T013 en el orden de marcas de tiempo. Probar en `tests/db/semillas_propuestas.test.sql`.
- [x] T005 [P] Crear el conjunto de evaluación `tools/evaluacion/duplicados-propuestas.json` con pares de propuesta y punto (duplicados reales a menos de 15 m y 30°, y no duplicados), solo con coordenadas sintéticas (SC-003).

**Gate**: `pnpm lint && pnpm typecheck && pnpm test`.

---

## Phase 2: Foundational

**Purpose**: Geometría, base de datos, puertos y adaptadores. Bloquea todas las historias.

**⚠️ CRITICAL**: Ninguna historia empieza antes de cerrar esta fase.

### Tests

- [x] T006 [P] Prueba de propiedades en `packages/domain/src/geo.poligono.test.ts` con los nombres `FR-003` y `SC-002`: `dentroDelArea` y `distanciaAlBordeM` contra haversine; huecos del polígono cuentan como fuera; 250 m fuera pasa, 350 m no; la precisión del GPS se aplica del lado conservador (D-60). Debe fallar antes de T010.
- [x] T007 [P] Prueba pgTAP en `tests/db/propuestas_rls.test.sql` con los nombres `FR-006`, `FR-015` y `FR-026`: `anon` no lee ni escribe `propuestas_punto`, `cupos_propuesta` ni `valores_parametro`; lectura solo hace `SELECT`; moderación y administración deciden solo desde `en_revision` con `decidida_por = (select auth.uid())`; no hay `SECURITY DEFINER`; otra municipalidad no ve nada. Debe fallar antes de T011.
- [x] T008 [P] Prueba pgTAP en `tests/db/propuestas_separacion.test.sql` con los nombres `FR-014`, `FR-019` y `SC-008`: `cupos_propuesta` no tiene hora ni referencia a la propuesta, `propuestas_punto` no tiene columna de identificador, token, IP ni huella. Debe fallar antes de T011.
- [x] T009 [P] Prueba pgTAP en `tests/db/puntos_maximo.test.sql` con los nombres `FR-012`, `SC-006` y `FR-026`: el disparador `puntos_foto_maximo` falla con `check_violation` sobre el máximo; dos altas simultáneas con un solo cupo, una pasa; `valores_parametro` rechaza un valor menor que los puntos activos y solo administración escribe. Debe fallar antes de T012.

### Implementation

- [x] T010 Agregar `dentroDelArea` y `distanciaAlBordeM` a `packages/domain/src/geo.ts` (sin PostGIS, D-06, D-60) hasta que pase T006. Sin dependencias de nube ni de UI.
- [x] T011 Migración `migrations/<UTC>_propuestas_base.sql`: tablas `propuestas_punto` y `cupos_propuesta` con los campos de data-model.md `propuestas_punto.codigo_hash`, `propuestas_punto.secreto_subida_hash`, `propuestas_punto.estado`, `propuestas_punto.lat`, `propuestas_punto.lng`, `propuestas_punto.rumbo`, `propuestas_punto.rumbo_origen`, `propuestas_punto.inclinacion`, `propuestas_punto.motivo_vecino`, `propuestas_punto.capturada_en`, `propuestas_punto.objeto`, `propuestas_punto.foto_estado`, `propuestas_punto.duplicado_punto_id`, `propuestas_punto.duplicado_propuesta_id`, `propuestas_punto.area_revisar`, `propuestas_punto.area_no_cumple`, `propuestas_punto.motivo_rechazo`, `propuestas_punto.nota_interna`, `propuestas_punto.punto_id`, `propuestas_punto.ajustada`, `propuestas_punto.decidida_por`, `propuestas_punto.decidida_en`, `propuestas_punto.archivada_en`, `cupos_propuesta.id_anonimo_semana`, `cupos_propuesta.obra_id` y `cupos_propuesta.semana`; índices y disparador de transiciones; RLS y grants según data-model.md; hasta que pasen T007 y T008.
- [x] T012 Migración `migrations/<UTC>_propuestas_puntos_maximo.sql`: `valores_parametro` (data-model.md `valores_parametro.nivel`, `valores_parametro.clave`, `valores_parametro.valor`, `valores_parametro.cambiado_por`), `parametro_vigente` que lee ese valor antes del defecto (D-66), políticas `INSERT`/`UPDATE` en `puntos_foto` para moderación y administración (D-64, D-65) y disparador `puntos_foto_maximo` con `for update`, hasta que pase T009.
- [x] T013 Migración `migrations/<UTC>_propuestas_capturas_auditoria.sql`: columnas de data-model.md `capturas.origen` y `capturas.propuesta_id`, `capturas.id_anonimo_dia` nullable solo para `origen = 'propuesta'`, política `INSERT` de capturas (D-59), `CHECK` ampliado de `auditoria.elemento_tipo` con `propuesta` y `punto`, y disparador `obras_area_cambia` (D-68). No edita migraciones aplicadas.
- [x] T014 [P] Ampliar la interfaz `RepositorioPanel` en `packages/ports/src/index.ts` con los métodos de propuestas, puntos y máximo (listar cola, decidir, desactivar, reactivar, cambiar máximo, cupo, estado por código) y sus tipos, sin tipos de nube. Citar `data-model.md` `propuestas_punto.estado`.
- [x] T015 Implementar los métodos de T014 en `packages/adapters-local/src/postgrest.ts` y en `packages/adapters-local/src/memoria.ts`, con su prueba de contrato en `packages/adapters-local/src/postgrest.test.ts`.
- [x] T016 [P] Implementar los métodos de T014 en `packages/adapters-aws/src/backend.ts`, con su prueba en `packages/adapters-aws/src/backend.contrato.test.ts`. Antes de tocar `amplify.jsonc`, consultar el skill `aws-amplify` (principio XI); este plan no lo toca.
- [x] T017 [P] Ampliar `packages/domain/src/panel-roles.ts` con `puedeDecidirPropuesta` y `puedeCambiarMaximoPuntos`, con prueba `packages/domain/src/panel-roles.propuestas.test.ts` con los nombres `FR-006` y `FR-026`.

**Gate**: `pnpm lint && pnpm typecheck && pnpm test && pnpm test:db`.

---

## Phase 3: User Story 1 - Proponer un punto de foto nuevo (Priority: P1) 🎯 MVP

**Goal**: Una vecina propone un punto con ubicación, rumbo, foto difuminada y motivo, y recibe un código.

**Independent Test**: `pnpm test:e2e --grep "FR-001|FR-002|FR-005"` con la semilla de demostración.

### Tests for User Story 1

- [ ] T018 [P] [US1] Prueba de ruta en `server/src/rutas/v1/propuestas.reservar.test.ts` con los nombres `FR-001`, `FR-005` y `FR-013`: `POST /v1/propuestas` devuelve código y `secretoSubida` de un solo uso; el motivo pasa por el filtro de D-42; no se guarda token, IP ni huella. Debe fallar antes de T022.
- [ ] T019 [P] [US1] Prueba e2e en `tests/e2e/propuesta-vecina.spec.ts` con los nombres `FR-001`, `FR-002`, `FR-005`, `FR-016`: aviso «No ingreses a la obra», sin campo de dirección, rumbo por brújula simulada o por mapa, código de 12 caracteres, DNI del motivo como `[dato oculto]`, todo en inglés con `?lang=en`. Debe fallar antes de T025.
- [ ] T020 [P] [US1] Prueba en `apps/web/src/cola/propuesta.test.ts` con el nombre `FR-021`: la entrada de tipo `propuesta` de `cola_envio` guarda foto difuminada, ubicación, rumbo, motivo y hora de captura, y borra la ubicación con la entrada.

### Implementation for User Story 1

- [ ] T021 [US1] Crear `packages/domain/src/propuestas.ts` con el resultado de lugar y las transiciones de estado (citar `data-model.md` `propuestas_punto.estado`), hasta que pasen las pruebas de T006 y T018.
- [ ] T022 [US1] Crear `server/src/rutas/v1/propuestas.ts` con `GET /v1/obras/{cui}/propuestas/disponibilidad` y `POST /v1/propuestas` según `contracts/propuestas.openapi.yaml`; registrar la ruta en el arranque del servidor.
- [ ] T023 [US1] Agregar la subida de la foto de la propuesta con `AlmacenFotos` y la cuarentena de la 002, citando `data-model.md` `propuestas_punto.objeto` y `propuestas_punto.foto_estado`.
- [ ] T024 [P] [US1] Agregar la entrada `propuesta` a `apps/web/src/cola/cola.ts` y `apps/web/src/cola/envio.ts`, y el almacén `mis_propuestas` (data-model.md, sección Teléfono).
- [ ] T025 [US1] Crear `apps/web/src/propuesta/Proponer.tsx` y rutas `/obras/:cui/proponer` y `/propuestas` según `contracts/pantallas.md`, con pasos ubicación, rumbo y foto, motivo y enviado. Reutiliza `apps/web/src/mapa/Mapa.tsx` y el difuminado existentes sin cambiarlos.
- [ ] T026 [P] [US1] Agregar el enlace «Proponer un punto en esta obra» en `apps/web/src/punto/PantallaPunto.tsx` y en el mapa (D-71).
- [ ] T027 [P] [US1] Agregar los textos de la pantalla de vecina a `apps/web/src/i18n/es.ts` y `apps/web/src/i18n/en.ts`, con paridad verificada por `apps/web/src/i18n/catalogos.test.ts` (FR-016).

**Gate**: `pnpm lint && pnpm typecheck && pnpm test`.

---

## Phase 4: User Story 2 - Revisiones automáticas antes de llegar a la municipalidad (Priority: P1)

**Goal**: El servidor revisa distancia, área, hora, cupo y duplicado antes de que la propuesta llegue a la cola.

**Independent Test**: `pnpm test --grep "FR-003|FR-004|FR-011|FR-019|FR-020|FR-021|FR-023"`.

### Tests for User Story 2

- [ ] T028 [P] [US2] Prueba en `packages/domain/src/propuestas.duplicado.test.ts` con los nombres `FR-004`, `FR-023`, `SC-003` y `D-63`: 10 m y 20° marca; 10 m y 90° no; la marca va en las dos direcciones; aprobar una pasa la marca de la otra al punto nuevo; el conjunto de T005 marca al menos el 95%. Debe fallar antes de T032.
- [ ] T029 [P] [US2] Prueba en `packages/domain/src/propuestas.cupo.test.ts` con los nombres `FR-011`, `FR-019` y `SC-004`: la semana sale de la hora de captura en `America/Lima`, reusando `lunesSemanaLima` y `mismaSemanaLima` de `packages/domain/src/semana-lima.ts`; el identificador semanal es el HMAC del ámbito `propuesta_semana` (D-07, D-61). Debe fallar antes de T032.
- [ ] T030 [P] [US2] Prueba de ruta en `server/src/rutas/v1/propuestas.confirmar.test.ts` con los nombres `FR-011`, `FR-020`, `FR-021`, `SC-007` y `SC-008`: segunda propuesta del mismo teléfono, obra y semana da 409; rechazo automático no gasta cupo; subida sin confirmar no gasta cupo; dos confirmaciones simultáneas, una pasa; propuesta enviada sin conexión se revalida; pasado `captura.envio_pendiente_max_horas` responde `captura_vencida`. Debe fallar antes de T033.
- [ ] T031 [P] [US2] Prueba pgTAP en `tests/db/propuestas_area.test.sql` con el nombre `FR-024`: cambiar `obras.area` solo pone `area_revisar = true` en las propuestas `en_revision`; no calcula geometría ni rechaza.

### Implementation for User Story 2

- [ ] T032 [US2] Ampliar `packages/domain/src/propuestas.ts` (reusar `semana-lima.ts` e `identificador-rotativo.ts`, no reimplementar la semana) con resultado de lugar (`fuera_seguro`, `cerca_seguro`, `impreciso`), duplicado, semana y cupo, hasta que pasen T006, T028 y T029.
- [ ] T033 [US2] Implementar `POST /v1/propuestas/{id}/confirmar` en `server/src/rutas/v1/propuestas.ts`: revalida distancia, área, hora y cupo; inserta en `cupos_propuesta` y pasa a `en_revision` en una sola transacción (D-61, D-67).
- [ ] T034 [US2] Registrar en el registro de tareas de `server/src/rutas/cron.ts` (nombre único en `cron_tareas.tarea`, idempotente, con su prueba en `server/src/rutas/cron.test.ts`) la limpieza de reservas vencidas (fila y objeto) y de `cupos_propuesta` más viejos que `propuesta.cupo_retencion_semanas`, y el recálculo de área marcada (D-68).
- [ ] T035 [P] [US2] Agregar a `apps/web/src/propuesta/Proponer.tsx` los errores de distancia, área, cupo y captura vencida con su texto en `es.ts` y `en.ts` y la lista de motivos en «Mis propuestas».

**Gate**: `pnpm lint && pnpm typecheck && pnpm test && pnpm test:db`.

---

## Phase 5: User Story 3 - La municipalidad decide (Priority: P1)

**Goal**: Moderación o administración aprueba, ajusta, fusiona o rechaza; aprobar crea el punto con su QR.

**Independent Test**: `pnpm test --grep "FR-006|FR-007|FR-008|FR-009|FR-018"` y `pnpm test:db --grep "FR-006|FR-015"`.

### Tests for User Story 3

- [ ] T036 [P] [US3] Prueba de ruta en `server/src/rutas/v1/panel.propuestas.test.ts` con los nombres `FR-006` a `FR-009`, `FR-015`, `FR-018` y `FR-023`: aprobar crea el punto activo con QR y la captura `revisada`; ajustar dentro de la obra da 422; fusionar con una propuesta da 409; rechazar borra el objeto antes de confirmar; segunda decisión da 409; lectura es rechazada; cada decisión queda en `auditoria`; el nombre público pasa por el filtro de D-42; **con el área cambiada (`area_revisar`), `GET` de la cola recalcula `area_no_cumple` con la regla y el motivo sugerido, sin rechazar solas (FR-024)**. Debe fallar antes de T039.
- [ ] T037 [P] [US3] Prueba pgTAP en `tests/db/propuestas_decision.test.sql` con los nombres `FR-006`, `FR-015` y `FR-022`: las decisiones corren con la credencial del funcionario, desactivar y reactivar un punto conservan las fotos, y la auditoría no guarda motivo ni ubicación.
- [ ] T038 [P] [US3] Prueba e2e en `tests/e2e/panel-propuestas.spec.ts` con los nombres `FR-006`, `FR-007`, `FR-009` y `FR-016`: cola con orden, aprobar con nombre, ajustar, fusionar, rechazar con motivo, teclado y en inglés.

### Implementation for User Story 3

- [ ] T039 [US3] Agregar a `server/src/rutas/v1/panel.ts` los endpoints de cola, aprobar, fusionar y rechazar según `contracts/propuestas.openapi.yaml`, con la credencial del funcionario y la auditoría (D-55, D-56, D-64). El `GET` de la cola, antes de responder, recalcula con `dentroDelArea` y `distanciaAlBordeM` las propuestas con `propuestas_punto.area_revisar` y fija `propuestas_punto.area_no_cumple` (FR-024, D-68).
- [ ] T040 [US3] Implementar en el dominio `packages/domain/src/propuestas.ts` la decisión (aprobar, ajustar, fusionar, rechazar) y la regla de ajuste fuera de la obra, y enlazar la captura `origen='propuesta'` a la cola de fotos de la 004 (D-59). Al fusionar (FR-008) no se crea punto: la primera foto pasa a la cola del punto existente.
- [ ] T041 [US3] Reemplazar el aviso de `apps/web/src/panel/Propuestas.tsx` por la cola real con las acciones de `contracts/pantallas.md`, y ampliar `apps/web/src/panel/tipos.ts`.
- [ ] T042 [P] [US3] Agregar los textos del panel de propuestas a `apps/web/src/i18n/es.ts` y `en.ts` y los motivos de rechazo traducidos.

**Gate**: `pnpm lint && pnpm typecheck && pnpm test && pnpm test:db`.

---

## Phase 6: User Story 4 - La vecina ve qué pasó con su propuesta (Priority: P2)

**Goal**: Con el código, cualquier persona ve el estado hasta que se archiva.

**Independent Test**: `pnpm test --grep "FR-010|FR-025|SC-005"`.

### Tests for User Story 4

- [ ] T043 [P] [US4] Prueba de ruta en `server/src/rutas/v1/propuestas.estado.test.ts` con los nombres `FR-010`, `FR-025` y `SC-005`: `POST /v1/propuestas/estado` con el código en el cuerpo; cada estado en español e inglés; el motivo si fue rechazada y el enlace si fue aprobada; nunca foto, motivo ni ubicación; un código desconocido responde como archivado. Debe fallar antes de T045.
- [ ] T044 [P] [US4] Prueba en `server/src/rutas/cron.propuestas.test.ts` con los nombres `FR-025`, `D-69` y `D-70`: a `propuesta.codigo_consulta_dias` días se archiva y se anulan ubicación y motivo; una foto pendiente pasada de `fotos.cuarentena_max_dias` se borra, queda en la auditoría y la propuesta sigue en revisión con «Foto vencida».

### Implementation for User Story 4

- [ ] T045 [US4] Implementar `POST /v1/propuestas/estado` en `server/src/rutas/v1/propuestas.ts` (consulta por lote, hash del código, D-62).
- [ ] T046 [US4] Registrar en `server/src/rutas/cron.ts`, como tareas nuevas con nombre único e idempotentes, el archivo (anula `propuestas_punto.lat`, `propuestas_punto.lng` y `propuestas_punto.motivo_vecino`, fija `archivada_en`) y el borrado de fotos vencidas con la fila de auditoría `fotos.borradas_por_plazo`.
- [ ] T047 [P] [US4] Crear la pantalla «Mis propuestas» y el detalle en `apps/web/src/propuesta/MisPropuestas.tsx` con el enlace a `/p/:codigo` si fue aprobada o fusionada, y los textos de estado en `es.ts` y `en.ts`.

**Gate**: `pnpm lint && pnpm typecheck && pnpm test && pnpm test:db`.

---

## Phase 7: User Story 5 - Límites de propuestas y de puntos (Priority: P2)

**Goal**: Máximo de puntos activos por obra, desactivar y reactivar puntos, y cambio del máximo solo por administración.

**Independent Test**: `pnpm test:db --grep "FR-012|FR-022|FR-026|SC-006"`.

### Tests for User Story 5

- [ ] T048 [P] [US5] Prueba de ruta en `server/src/rutas/v1/panel.puntos.test.ts` con los nombres `FR-012`, `FR-022` y `FR-026`: aprobar en el máximo responde `obra_en_maximo`; desactivar saca el punto del mapa y el QR responde `punto_inactivo`; reactivar sin cupo da 409; solo administración cambia el máximo, nunca por debajo de los activos, con valor anterior y nuevo en la auditoría. Debe fallar antes de T050.

### Implementation for User Story 5

- [ ] T049 [US5] Agregar a `packages/domain/src/propuestas.ts` la regla del máximo y la de no bajar de los activos (citar `data-model.md` `valores_parametro.valor`).
- [ ] T050 [US5] Agregar a `server/src/rutas/v1/panel.ts` desactivar y reactivar punto y `PUT puntos-max-activos`, con la auditoría `configuracion.cambiada`.
- [ ] T051 [US5] Agregar a `apps/web/src/panel/Propuestas.tsx` la lista de puntos de la obra con desactivar, reactivar y el diálogo del máximo, y a la pantalla de la vecina el aviso de obra en su máximo (FR-012).
- [ ] T052 [P] [US5] Agregar los textos de esta historia a `apps/web/src/i18n/es.ts` y `en.ts`.

**Gate**: `pnpm lint && pnpm typecheck && pnpm test && pnpm test:db`.

---

## Phase 8: Polish

- [ ] T053 [P] Prueba pgTAP en `tests/db/propuestas_demo.test.sql` (con apoyo en `server/src/rutas/cron.demo.test.ts`) con el nombre `demo propuestas` y `004 FR-026`: el reinicio de demostración borra propuestas, cupos y valores de la municipalidad de demostración y no toca otras. Ampliar `reiniciar_demostracion()` (última versión en `migrations/20261218133000_panel_respuestas.sql`) en una migración nueva `migrations/<UTC>_propuestas_reinicio_demo.sql`.
- [ ] T054 [P] Prueba e2e de accesibilidad en `tests/e2e/propuesta-a11y.spec.ts` (teclado, foco, alternativa en texto del mapa) con el nombre `FR-016`. No toca el backlog diferido.
- [ ] T055 [P] Prueba e2e de privacidad en `tests/e2e/propuesta-privacidad.spec.ts` con los nombres `FR-014` y `FR-018`: la página del punto muestra el nombre del funcionario y nunca el motivo; la respuesta pública no trae datos del teléfono.
- [ ] T056 Verificar que todo FR-001 a FR-026 y SC-001 a SC-008 aparece en el nombre de al menos una prueba, y que `apps/web` no tiene textos fijos (`pnpm lint`, regla `obravecina/sin-textos-fijos`).
- [ ] T057 Correr la comprobación final de [quickstart.md](./quickstart.md): `pnpm lint && pnpm typecheck && pnpm test && pnpm test:db && pnpm test:e2e`. Anotar en la nota de relevo lo que quede pendiente de CI.
- [ ] T058 Agregar al `docs/build-log.md` las filas de «Uso del skill aws-amplify» que correspondan a este PR (regla del repositorio). No mencionar concursos.

**Gate**: `pnpm lint && pnpm typecheck && pnpm test && pnpm test:db`.

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (1)**: sin dependencias.
- **Foundational (2)**: depende de 1 en T001 y T004; bloquea las historias.
- **US1 (3)**, **US2 (4)** y **US3 (5)**: dependen de la fase 2. US2 amplía los archivos de US1, así que va después. US3 necesita propuestas en `en_revision` (US2).
- **US4 (6)** depende de US1 y US2. **US5 (7)** depende de US3.
- **Polish (8)**: depende de las historias que se entreguen.

### User Story Dependencies

- US1 → US2 → US3 → US5.
- US4 solo necesita US1 y US2; puede avanzar en paralelo con US3.

### Within Each User Story

- Pruebas primero, deben fallar. Después dominio, migración o puerto, servidor y pantalla.
- `packages/domain/src/propuestas.ts` y `server/src/rutas/v1/propuestas.ts` los tocan varias
  historias: no marcar esas tareas como [P] entre sí.

### Parallel Opportunities

- Fase 1: T001 a T005.
- Fase 2: pruebas T006 a T009; T014, T016 y T017.
- Cada historia: sus pruebas [P] entre sí y los textos `es.ts`/`en.ts`.

---

## Parallel Example: User Story 2

```text
T028 packages/domain/src/propuestas.duplicado.test.ts
T029 packages/domain/src/propuestas.cupo.test.ts
T030 server/src/rutas/v1/propuestas.confirmar.test.ts
T031 tests/db/propuestas_area.test.sql
```

---

## Implementation Strategy

### MVP First (US1 + US2 + US3)

1. Fases 1 y 2.
2. US1: proponer con código.
3. US2: revisiones automáticas y cupo.
4. US3: decidir. Con esto la propuesta llega a un punto con QR.
5. Validar con los escenarios 1 a 6 de [quickstart.md](./quickstart.md). No desplegar.

### Incremental Delivery

1. US1 y US2: la vecina propone y el servidor filtra.
2. US3: la municipalidad decide.
3. US4: estado por código y archivo.
4. US5: máximo, desactivar y reactivar.
5. Polish.

---

## Notes

- [P] son archivos distintos, sin depender de una tarea sin cerrar.
- Cada FR-### aparece en el nombre de una prueba.
- Commit después de cada tarea o de un grupo que ya pasa, con el autor indicado arriba.
- Las claves nuevas del inventario de la 009 se anotan en el checklist; esta rama no edita `specs/009`.
