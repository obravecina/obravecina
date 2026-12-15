---
description: "Lista de tareas de la opinión de 10 segundos"
---

# Tasks: Opinión de 10 segundos

**Input**: Documentos de diseño en `specs/003-opinion-rapida/`

**Prerequisites**: [plan.md](./plan.md), [spec.md](./spec.md), [research.md](./research.md),
[data-model.md](./data-model.md), [contracts/opinion.openapi.yaml](./contracts/opinion.openapi.yaml),
[quickstart.md](./quickstart.md). Requiere la fase 2 y la historia 1 de
[001/tasks.md](../001-captura-guiada/tasks.md).

**Tests**: Los límites de envío y el filtro de datos personales son críticos (principio VIII,
FR-018): sus pruebas van primero y deben fallar. Cada FR-### tiene al menos una prueba con su ID.

**Organization**: Por historia, en orden de prioridad: US1, US2 y US3 (P1); US4 y US5 (P2); US6
(P3, opcional en el MVP).

## Format: `[ID] [P?] [Story] Descripción`

- **[P]**: puede correr en paralelo (archivos distintos, sin dependencias pendientes).
- **[Story]**: historia de la especificación (US1 a US6).

## Reglas para quien implemente

Las mismas de [001/tasks.md](../001-captura-guiada/tasks.md). Además: la IP nunca se guarda ni
se registra (FR-019), el comentario nunca es público (FR-009) y el filtro de datos personales no
usa IA (research.md D-42).

---

## Phase 1: Setup

- [ ] T001 [P] Crear `packages/domain/src/semana-lima.ts` con su prueba `packages/domain/src/semana-lima.test.ts` (lunes a domingo en `America/Lima`; los cambios de semana a medianoche de Lima, no de UTC) según research.md D-41.
- [ ] T002 [P] Crear `tools/evaluacion/comentarios.json` con 200 comentarios de demostración con DNI, teléfonos y nombres sembrados (todos inventados) y sus marcas esperadas, y el script `pnpm evaluacion:comentarios` (research.md D-42).

---

## Phase 2: Foundational

**⚠️ CRITICAL**: Bloquea todas las historias de la 003.

- [ ] T003 Migración `migrations/0008_temas.sql`: tabla de data-model.md `temas` (`municipalidad_id`, `texto_es`, `texto_en`, `orden`, `estado`) con 8 activos como máximo por municipalidad (disparador de validación sin `SECURITY DEFINER`), lectura pública de los activos y escritura solo para el rol de administración (la tabla de roles llega con 004: dejar la política escrita contra `roles_funcionario` y crear ahora una tabla mínima si aún no existe), más las semillas de temas base de demostración (research.md D-47).
- [ ] T004 Actualizar `packages/ports/src/index.ts`: `Opinion` y `RepositorioOpiniones` según data-model.md `opiniones`, más `RepositorioTemas`, `RepositorioHuellas`, `RepositorioGrupos`, `RepositorioAdopciones` y `CifradorCorreos`; extender la batería `tests/contrato/puertos.ts` y los adaptadores en memoria de `packages/adapters-local/src/memoria.ts`.

---

## Phase 3: User Story 1 - Opinar en 10 segundos después de la foto (Priority: P1) 🎯 MVP

**Goal**: Después de enviar la foto, el vecino califica de 1 a 5, marca hasta 3 temas y deja un
comentario opcional, o salta el paso.

**Independent Test**: quickstart.md, escenarios 1 y 8.

### Tests for User Story 1 ⚠️

- [ ] T005 [P] [US1] Prueba de contrato de `GET /v1/municipalidades/{id}/temas` y `POST /v1/opiniones` contra `contracts/opinion.openapi.yaml` en `tests/contrato/opinion.api.test.ts`.
- [ ] T006 [P] [US1] Pruebas de ruta en `server/src/rutas/v1/opiniones.test.ts` con los nombres `FR-001`, `FR-002` y `FR-007`: sin captura válida del mismo teléfono y punto, con menos de 24 h, responde 422 (research.md D-40); la fila guardada no tiene `captura_id` ni token; los límites de calificación, temas y comentario de data-model.md `opiniones` se validan.
- [ ] T007 [P] [US1] Prueba e2e en `tests/e2e/opinion.spec.ts` con los nombres `FR-001`, `FR-003`, `FR-004`, `FR-013` y SC-001: la pantalla aparece después del envío; con solo la calificación se envía en menos de 10 s; "Ahora no" vuelve al inicio sin tocar la foto; en inglés todo aparece en inglés, temas incluidos.
- [ ] T008 [P] [US1] Prueba e2e de accesibilidad en `tests/e2e/a11y-opinion.spec.ts` con el nombre `FR-014`: cada valor de la escala tiene etiqueta, se usa con teclado y lector de pantalla y no depende solo del color; axe sin errores críticos.

### Implementation for User Story 1

- [ ] T009 [US1] Migración `migrations/0009_opiniones.sql`: tabla de data-model.md `opiniones` (`punto_id`, `obra_id`, `semana`, `calificacion`, `temas`, `comentario`, `comentario_tuvo_ocultamiento`, `estado_comentario`, `id_anonimo_semana`, `estado`, `grupo_id`, `creada_en`), sin `captura_id`, con grants y RLS: `anon` no lee ni escribe; el comentario solo lo leen funcionarios de la municipalidad de la obra (research.md D-46).
- [ ] T010 [US1] Implementar `server/src/rutas/v1/temas.ts` y `server/src/rutas/v1/opiniones.ts` (validación contra la captura según D-40, filtro de T021 sobre el comentario, guardado sin unión con la captura), hasta que pasen T005 y T006.
- [ ] T011 [US1] Implementar `apps/web/src/opinion/` (pantalla única de research.md D-49: `radiogroup` de 5 botones con etiqueta, chips de temas con 3 como máximo, comentario plegado con el aviso "Solo lo lee la municipalidad", "Enviar" y "Ahora no") y mostrarla después del envío de la captura, hasta que pasen T007 y T008.
- [ ] T012 [US1] Agregar a `apps/web/src/cola/` el campo opcional `opinion` de data-model.md (teléfono) para enviarla con la captura cuando vuelva la conexión.
- [ ] T013 [US1] Agregar al catálogo `apps/web/src/i18n/es.ts` y `en.ts` la pregunta, las etiquetas "1 · Muy mal" a "5 · Muy bien", los botones, los avisos y los errores `errores.opinion.<codigo>` (FR-013).

---

## Phase 4: User Story 2 - Una opinión por teléfono, punto y semana (Priority: P1)

**Goal**: Un solo voto por teléfono, punto y semana, con un identificador que rota; la segunda
vez la app salta la opinión y agradece la foto.

**Independent Test**: quickstart.md, escenario 2.

### Tests for User Story 2 ⚠️

- [ ] T014 [P] [US2] Reescribir `packages/domain/src/opiniones.test.ts` con los nombres `FR-006` y `FR-025`: el identificador semanal usa la clave `opinion_semana`, la semana de Lima de la **captura** y nunca contiene el token; semanas distintas dan identificadores sin relación (fast-check).
- [ ] T015 [P] [US2] Prueba pgTAP en `tests/db/opiniones.test.sql` con el nombre `FR-006`: la unicidad de data-model.md `opiniones.id_anonimo_semana` rechaza la segunda fila.
- [ ] T016 [P] [US2] Prueba e2e en `tests/e2e/opinion-semanal.spec.ts` con el nombre `FR-025` y SC-003: una segunda captura otro día de la misma semana se acepta, la opinión se salta y aparece "Ya opinaste sobre este punto esta semana. ¡Gracias por la foto!"; la semana siguiente se puede opinar.

### Implementation for User Story 2

- [ ] T017 [US2] Reemplazar `packages/domain/src/opiniones.ts` por la regla de research.md D-41 (usa `identificador-rotativo.ts` y `semana-lima.ts`), hasta que pase T014.
- [ ] T018 [US2] Aplicar en `server/src/rutas/v1/opiniones.ts` el 409 `ya_opino_esta_semana` y agregar `POST /v1/capturas/disponibilidad` el dato `yaOpino` para que la app salte el paso, hasta que pasen T015 y T016.

---

## Phase 5: User Story 3 - El comentario se limpia de datos personales y se modera (Priority: P1)

**Goal**: Nombres, DNI y teléfonos se ocultan antes de guardar; el comentario queda pendiente y
solo lo ve la municipalidad.

**Independent Test**: quickstart.md, escenarios 3 y 7.

### Tests for User Story 3 ⚠️

- [ ] T019 [P] [US3] Pruebas en `packages/domain/src/filtro-datos-personales.test.ts` con el nombre `FR-008`: los ejemplos de la especificación ("Llamen al 987654321, el ingeniero Juan Pérez no responde"), DNI con y sin separadores, celulares con `+51`, fijos y tratamientos; propiedades con fast-check (un DNI o un celular insertado en cualquier texto siempre se oculta; el texto sin datos no cambia).
- [ ] T020 [P] [US3] Prueba pgTAP en `tests/db/comentarios.test.sql` con el nombre `FR-009`: `anon` no lee ningún comentario; un funcionario de otra municipalidad tampoco; ninguna vista pública tiene la columna.

### Implementation for User Story 3

- [ ] T021 [US3] Implementar `packages/domain/src/filtro-datos-personales.ts` (research.md D-42) con la lista de nombres en `packages/domain/src/datos/nombres-frecuentes.json` (fuente y licencia anotadas en el archivo), hasta que pase T019 y `pnpm evaluacion:comentarios` cumpla SC-004.
- [ ] T022 [US3] Guardar en `server/src/rutas/v1/opiniones.ts` el comentario filtrado con `estado_comentario = 'pendiente'` y `comentario_tuvo_ocultamiento` (data-model.md `opiniones`), y devolver `comentarioTuvoOcultamiento` para que la app muestre el aviso, hasta que pase T020.

---

## Phase 6: User Story 4 - Resultados solo con 10 o más opiniones (Priority: P2)

**Goal**: Promedio, distribución y temas solo con 10 o más opiniones en las últimas 4 semanas,
con su base visible; la obra suma sus puntos; la tendencia semanal sigue la misma regla.

**Independent Test**: quickstart.md, escenario 4.

### Tests for User Story 4 ⚠️

- [ ] T023 [P] [US4] Prueba pgTAP en `tests/db/resultados.test.sql` con los nombres `FR-010`, `FR-022` y `FR-023` y SC-005: con 9 opiniones las cifras son nulas y `pocas_opiniones` verdadero; con 10 hay cifras y base; las de hace 5 semanas no cuentan; la obra suma sus puntos aunque ninguno llegue a 10; cada semana con menos de 10 sale sin cifra; las opiniones `separada` no cuentan.
- [ ] T024 [P] [US4] Prueba de contrato de `GET /v1/puntos/{codigo}/resultado` y `GET /v1/obras/{cui}/resultado` en `tests/contrato/resultados.api.test.ts`.

### Implementation for User Story 4

- [ ] T025 [US4] Migración `migrations/0010_vistas_resultados.sql`: las vistas de data-model.md `v_resultado_punto`, `v_resultado_obra` y `v_tendencia_semanal` (research.md D-45), con lectura para `anon` y sin `SECURITY DEFINER`, hasta que pase T023.
- [ ] T026 [US4] Implementar `server/src/rutas/v1/resultados.ts`, hasta que pase T024, y ajustar `packages/domain/src/resultados.ts` (con `puedePublicarResultado`, que ya existe) para que la API y la base apliquen la misma regla.

---

## Phase 7: User Story 5 - Aviso de opiniones coordinadas (Priority: P2)

**Goal**: Los grupos iguales desde pocas redes y pocos teléfonos se separan del resultado y se
advierten, sin bloquear ni borrar nada; las huellas viven 48 h.

**Independent Test**: quickstart.md, escenarios 5 y 6.

### Tests for User Story 5 ⚠️

- [ ] T027 [P] [US5] Pruebas en `packages/domain/src/grupos-coordinados.test.ts` con los nombres `FR-011` y `FR-020` y SC-006 y SC-007: 25 iguales desde 2 redes y 2 teléfonos forman un grupo; 30 teléfonos distintos en una red con calificaciones variadas no; 25 iguales desde 1 red y 25 teléfonos (reunión) no; la detección nunca cambia la respuesta al vecino.
- [ ] T028 [P] [US5] Prueba pgTAP en `tests/db/huellas.test.sql` con el nombre `FR-019` y SC-008: `huellas_opinion` y `claves_rotativas` de `huella_red_dia` solo las lee `service_role`; después de 48 h (reloj adelantado) la tarea de limpieza no deja ninguna.
- [ ] T029 [P] [US5] Prueba de Hono en `server/src/middleware/sin-ip-en-registros.test.ts` con el nombre `FR-019`: ninguna línea de registro de la app contiene la IP del cliente.
- [ ] T030 [P] [US5] Prueba pgTAP en `tests/db/grupos.test.sql` con el nombre `FR-012`: reintegrar o mantener fuera un grupo cambia el estado de sus opiniones sin borrar ninguna; solo los funcionarios de la municipalidad pueden decidir.

### Implementation for User Story 5

- [ ] T031 [US5] Migración `migrations/0011_huellas_y_grupos.sql`: tablas de data-model.md `huellas_opinion` (`opinion_id`, `huella_red`, `id_anonimo_semana`, `borrar_despues_de`) y `grupos_sospechosos` (`punto_id`, `dia`, `calificacion`, `temas`, `cantidad`, `redes`, `telefonos`, `estado`, `decidido_por`, `decidido_en`), con grants y RLS, hasta que pasen T028 y T030.
- [ ] T032 [US5] Implementar `packages/domain/src/grupos-coordinados.ts` (umbrales de research.md D-44 como constantes), hasta que pase T027.
- [ ] T033 [US5] Implementar `server/src/middleware/sin-ip-en-registros.ts`, hasta que pase T029, y en `server/src/rutas/v1/opiniones.ts` el cálculo de la huella con la clave `huella_red_dia` (research.md D-43) y la detección después de cada opinión, sin cambiar la respuesta.
- [ ] T034 [US5] Agregar a `server/src/rutas/cron.ts` el borrado de huellas y claves de más de 48 h (FR-019).
- [ ] T035 [US5] Agregar a `packages/adapters-aws` y `packages/adapters-local` la lectura de la IP del cliente desde el encabezado correcto de cada nube, detrás de un puerto `OrigenPedido`, y probarla en la batería de contrato.
- [ ] T036 [US5] Actualizar en `apps/web/src/i18n/es.ts` y `en.ts` el texto del aviso de privacidad con la huella temporal de red (FR-021), de modo que cambie su versión y vuelva a mostrarse (001, FR-019), y agregar la prueba `FR-021` en `apps/web/src/privacidad/aviso.test.ts`.

La pantalla del panel que muestra la advertencia y los botones para reintegrar o mantener fuera
un grupo (FR-012) es de la especificación 004; aquí quedan la regla, la base y la auditoría que
la soportan.

---

## Phase 8: User Story 6 - Adoptar un punto y recibir recordatorios (Priority: P3, opcional)

**Goal**: El vecino adopta un punto con su correo cifrado y aparte, confirma, recibe un
recordatorio cada 14 días y puede darse de baja al instante.

**Independent Test**: quickstart.md, escenario 9, con el `Notificador` de consola.

### Tests for User Story 6 ⚠️

- [ ] T037 [P] [US6] Pruebas en `server/src/rutas/v1/adopciones.test.ts` con los nombres `FR-015` y `FR-016` y SC-009: la adopción queda `por_confirmar` hasta el enlace; el recordatorio sale a los 14 días en el idioma elegido; la baja borra el correo de inmediato; sin confirmar a los 7 días se borra; la respuesta a `POST /v1/adopciones` es siempre igual.
- [ ] T038 [P] [US6] Prueba pgTAP en `tests/db/adopciones.test.sql` con el nombre `FR-017`: `adopciones` no tiene relación con `opiniones`; solo `service_role` la lee; `correo_cifrado` nunca contiene texto plano.

### Implementation for User Story 6

- [ ] T039 [US6] Migración `migrations/0012_adopciones.sql`: tabla de data-model.md `adopciones` (`punto_id`, `correo_cifrado`, `version_clave`, `hash_correo`, `idioma`, `estado`, `token_confirmacion_hash`, `token_baja_hash`, `proximo_recordatorio`, `creada_en`), hasta que pase T038.
- [ ] T040 [US6] Implementar `CifradorCorreos` con AES-256-GCM de `node:crypto` en `server/src/cifrado/correos.ts` (claves de `CLAVE_CORREOS` y `CLAVE_HASH_CORREOS`, versión de clave), `server/src/rutas/v1/adopciones.ts` y el recordatorio en `server/src/rutas/cron.ts`, con el `Notificador` de consola en local, hasta que pase T037.
- [ ] T041 [US6] Agregar la opción "Adoptar este punto" al final de `apps/web/src/opinion/` y las páginas de confirmación y baja, con sus textos y las plantillas de correo en el catálogo es/en.

---

## Phase 9: Polish & Cross-Cutting Concerns

- [ ] T042 [P] Prueba de carga en `tests/carga/opiniones.test.ts`: 1000 opiniones en una semana de demostración, con registro más detección en menos de 300 ms en el percentil 95 (plan.md, Performance Goals).
- [ ] T043 Correr la guía de [quickstart.md](./quickstart.md), anotar el resultado en `docs/build-log.md` y revisar que FR-001 a FR-025 tengan su prueba (FR-024 se cubre en las tareas de 004).

---

## Dependencies & Execution Order

- **Fases 1 y 2**: dependen de la fase 2 de la 001.
- **US1**: depende de la fase 2 y de la ruta de capturas de la 001 (T046 de la 001).
- **US2 y US3**: dependen de T009 y T010 (US1). Pueden ir en paralelo entre sí.
- **US4**: depende de T009. **US5**: depende de T010.
- **US6**: independiente de US2 a US5; necesita el proveedor de correo solo para enviar de
  verdad (prerrequisito de Marco).
- FR-012 (pantalla) y FR-024 (citas) se terminan en la 004.

### Parallel Opportunities

- US2 (T014 a T018) y US3 (T019 a T022) en paralelo después de US1.
- US4 (T023 a T026) y US5 (T027 a T036) en paralelo.
- Todas las tareas de prueba [P] de cada historia a la vez.

## Parallel Example: User Stories 2 y 3

```bash
Task: "T014 packages/domain/src/opiniones.test.ts"
Task: "T019 packages/domain/src/filtro-datos-personales.test.ts"
Task: "T015 tests/db/opiniones.test.sql"
Task: "T020 tests/db/comentarios.test.sql"
```

## Implementation Strategy

1. Fases 1 y 2.
2. US1, US2 y US3 (las tres P1): **parar y validar** con quickstart.md, escenarios 1, 2, 3, 7 y 8.
3. US4 y US5 (P2).
4. US6 solo si alcanza el tiempo del MVP; si no, queda para el piloto sin bloquear la entrega.
5. Cada paso, un PR con el CI en verde.

## Cobertura de requisitos

| FR | Pruebas |
|---|---|
| FR-001 | T006, T007 |
| FR-002 | T006 |
| FR-003 | T007 |
| FR-004 | T007 |
| FR-005 | T005 (temas por municipalidad) y la política de T003 en pgTAP |
| FR-006 | T014, T015 |
| FR-007 | T006 |
| FR-008 | T019 |
| FR-009 | T020 |
| FR-010 | T023 |
| FR-011 | T027 |
| FR-012 | T030 (la pantalla, en 004) |
| FR-013 | T007 |
| FR-014 | T008 |
| FR-015 | T037 |
| FR-016 | T037 |
| FR-017 | T038 |
| FR-018 | Todas las de límites y filtro, escritas antes |
| FR-019 | T028, T029 |
| FR-020 | T027 |
| FR-021 | T036 |
| FR-022 | T023 |
| FR-023 | T023 |
| FR-024 | En las tareas de 004 |
| FR-025 | T014, T016 |
