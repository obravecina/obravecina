---
description: "Lista de tareas del panel municipal y la moderación"
---

# Tasks: Panel municipal y moderación

**Input**: Documentos de diseño en `specs/004-panel-municipal/`

**Prerequisites**: [plan.md](./plan.md), [spec.md](./spec.md), [research.md](./research.md),
[data-model.md](./data-model.md), [contracts/panel.openapi.yaml](./contracts/panel.openapi.yaml),
[contracts/pantallas.md](./contracts/pantallas.md), [quickstart.md](./quickstart.md). Requiere la
001, la 002 y la 003 ya unidas a `main`.

**Tests**: Permisos, aislamiento, rechazo de fotos y el evento de salida son críticos (principio
VIII, FR-021). Sus pruebas van primero y deben fallar. Cada FR-### tiene al menos una prueba con
su ID.

**Organization**: Por historia. Primero las P1 (US1, US2, US3, US4, US6, US7) y después la P2
(US5).

## Format: `[ID] [P?] [Story] Descripción`

- **[P]**: puede correr en paralelo (archivos distintos, sin dependencias pendientes).
- **[Story]**: historia de la especificación (US1 a US7).

## Reglas para quien implemente

- No editar una migración ya aplicada. El nombre `0012_` de aquí solo marca el orden; el archivo
  real se crea con `local migration create` y lleva marca de tiempo (ADR 0004).
- Políticas con `(select auth.uid())`, una por operación y rol, sin `SECURITY DEFINER`.
- Ningún SDK de nube fuera de `packages/adapters-*`. Ningún secreto en el repositorio.
- Los textos del panel solo entran por `apps/web/src/i18n/es.ts` y `en.ts`.
- La credencial no lleva el rol. Cada acción lee `roles_funcionario`.

---

## Phase 1: Setup

**Purpose**: Claves nuevas del catálogo, antes de las historias.

- [x] T001 [P] Agregar a `packages/domain/src/configuracion/catalogo.ts` las claves `panel.nota_rechazo_max_caracteres` (280, rango 0–500, municipalidad, solo bajar) y `panel.respuesta_max_caracteres` (1000, rango 280–2000, municipalidad, solo bajar), con su prueba en `packages/domain/src/configuracion/catalogo.test.ts` (research.md D-58). Generar la migración nueva desde el catálogo; no editar la de parámetros ya aplicada.

---

## Phase 2: Foundational

**Purpose**: Personas, actividad de sesión, auditoría y el estrecho de grupos. Bloquea todas las historias.

**⚠️ CRITICAL**: Ninguna historia empieza antes de cerrar esta fase.

### Tests

- [x] T002 [P] Prueba pgTAP en `tests/db/panel_grupos_roles.test.sql` con los nombres `FR-018`, `FR-021`, `FR-037` y `SC-011`: lectura hace `SELECT` de `grupos_sospechosos` y no puede `UPDATE` el grupo ni `opiniones.estado`; moderación y administración sí deciden; las políticas usan `(select auth.uid())` y no hay `SECURITY DEFINER`. Debe fallar antes de T005.
- [x] T003 [P] Prueba pgTAP en `tests/db/panel_auditoria.test.sql` con los nombres `FR-015` y `FR-021`: `anon` y `authenticated` no actualizan ni borran `auditoria`; `actividad_panel` no tiene columnas de IP ni de navegador. Debe fallar antes de T005.
- [x] T004 [P] Prueba en `packages/domain/src/panel-roles.test.ts` con el nombre `FR-018`: hay tres roles y no existe `aprobador`; lectura no modera ni publica; administración sí puede moderar y publicar.

### Implementation

- [x] T005 Migración `migrations/0012_panel_base.sql`: tablas y columnas de data-model.md `funcionarios.id`, `funcionarios.municipalidad_id`, `funcionarios.correo`, `funcionarios.nombre`, `funcionarios.estado`, `funcionarios.es_cuenta_demostracion`, `funcionarios.es_funcionario_prueba`, `funcionarios.creado_en`, `roles_funcionario.rol`, `roles_funcionario.asignado_por`, `roles_funcionario.asignado_en`, `actividad_panel.funcionario_id`, `actividad_panel.inicio`, `actividad_panel.ultimo_uso`, `auditoria.id`, `auditoria.municipalidad_id`, `auditoria.persona_id`, `auditoria.persona_nombre`, `auditoria.accion`, `auditoria.elemento_tipo`, `auditoria.elemento_id`, `auditoria.motivo`, `auditoria.nota_interna`, `auditoria.detalle`, `auditoria.creada_en` y `auditoria.anonimizar_en`. Reemplaza las políticas de `grupos_sospechosos` y del `UPDATE` de `opiniones` según research.md D-55, sin editar `migrations/20261217161000_huellas_y_grupos.sql`, hasta que pasen T002 y T003.
- [x] T006 [P] Implementar `packages/domain/src/panel-roles.ts` con la matriz de research.md D-50, hasta que pase T004.
- [x] T007 Ampliar `IdentidadFuncionarios` en `packages/ports/src/index.ts` con inicio de sesión, `cerrarSesion`, `purgarSesionesVencidas`, `entrarComoDemostracion`, `invitar`, `reiniciarSegundoFactor` y `darDeBaja` (research.md D-51 y D-18 de la 001). Actualizar el adaptador en memoria de `packages/adapters-local/src/memoria.ts` y la batería `tests/contrato/puertos.ts`.
- [x] T008 [P] Implementar los métodos nuevos del puerto en `packages/adapters-local/src/identidad.ts` (Better Auth propio, esquema `identidad`), después de T007, sin dejar el SDK fuera de ese paquete.
- [x] T009 [P] Implementar los métodos nuevos del puerto en `packages/adapters-aws/src/identidad.ts` (Better Auth gestionado), después de T007. La purga de sesiones vencidas entra por el adaptador, no por una migración de `public` (research.md D-51). La prueba de contrato vive en `packages/adapters-aws/src/identidad.contrato.test.ts` y se salta sola si faltan las variables del entorno.

**Checkpoint**: La base distingue los tres roles y la auditoría no se edita.

---

## Phase 3: User Story 1 - Entrar al panel con doble factor (Priority: P1) 🎯 MVP

**Goal**: Sin el código no se ve ningún dato. La sesión del servicio vence a las 12 horas y la
inactividad cierra antes.

**Independent Test**: [quickstart.md](./quickstart.md), escenarios 1 y 2.

### Tests for User Story 1

- [x] T010 [P] [US1] Pruebas de ruta en `server/src/rutas/v1/panel.sesion.test.ts` con los nombres `FR-001`, `FR-002`, `FR-003`, `FR-004`, `FR-022`, `FR-023`, `FR-034` y `SC-002`: sin el segundo factor no hay datos; el primer ingreso obliga a configurarlo; los códigos de recuperación se muestran una vez; el reinicio del segundo factor lo hace otra administración y queda auditado; ninguna sesión pasa de 12 horas ni se alarga por el uso.
- [x] T011 [P] [US1] Ampliar `server/src/middleware/segundo-factor.test.ts` con los nombres `FR-001` y `FR-034`: una sesión vencida o inactiva responde 401, y la excepción de demostración no alcanza a una municipalidad sin la marca.
- [x] T012 [P] [US1] Prueba de purga en `packages/adapters-local/src/identidad-sesion.test.ts` con los nombres `FR-035` y `SC-010`: al cerrar o al correr la purga no quedan la IP ni el navegador, y no se copian a la auditoría.
- [x] T013 [P] [US1] Prueba e2e en `tests/e2e/panel-entrar.spec.ts` con los nombres `FR-019` y `FR-033`: el aviso de la sesión (IP y navegador, para qué, cuánto y que no van a la auditoría) está en español y en inglés antes del primer ingreso.

### Implementation for User Story 1

- [x] T014 [US1] Fijar en `amplify.jsonc` `backend.auth.session.expiresIn` y `session.updateAge` en 43200, y el mismo par en la configuración de Better Auth de `platform/docker/`, con una prueba en `tests/despliegue/auth.test.ts` que rechaza un vencimiento de 7 días (research.md D-51). No desplegar.
- [x] T015 [US1] Implementar la sesión, la inactividad y el tope de la municipalidad en `server/src/rutas/v1/panel.ts` y `server/src/middleware/segundo-factor.ts`, escribiendo solo `actividad_panel.inicio` y `actividad_panel.ultimo_uso`, hasta que pasen T010 y T011.
- [x] T016 [US1] Agregar la purga a `server/src/rutas/cron.ts`, llamando al puerto y no a un SDK, hasta que pase T012.
- [x] T017 [US1] Crear `apps/web/src/panel/Entrar.tsx` según `contracts/pantallas.md` y las claves nuevas en `apps/web/src/i18n/es.ts` y `en.ts`, hasta que pase T013.

**Checkpoint**: Un funcionario entra con código y la sesión no dura más de 12 horas.

---

## Phase 4: User Story 2 - Probar el panel con la municipalidad de demostración (Priority: P1)

**Goal**: El botón entra sin doble factor. El funcionario de prueba entra con código. Los datos
de demostración se reinician y la cuenta de prueba permanece.

**Independent Test**: [quickstart.md](./quickstart.md), escenarios 3 y 4.

### Tests for User Story 2

- [x] T018 [P] [US2] Prueba e2e en `tests/e2e/panel-demostracion.spec.ts` con los nombres `FR-024`, `FR-025`, `FR-038` y `SC-008`: el botón entra sin contraseña, no puede invitar y no lee otra municipalidad; el funcionario de prueba entra con contraseña y código, con rol de moderación, y no consulta la auditoría. El secreto del código se genera en la prueba y no se escribe en el repositorio.
- [x] T019 [P] [US2] Prueba de ruta y de cron en `server/src/rutas/cron.demo.test.ts` con los nombres `FR-026`, `FR-027` y `SC-008`: el reinicio deja el estado inicial, conserva la cuenta de prueba, no toca otra municipalidad y el panel no puede poner ni quitar la marca de demostración.

### Implementation for User Story 2

- [x] T020 [US2] Implementar `POST /v1/panel/sesion/demostracion` en `server/src/rutas/v1/panel.ts` y el reinicio en `server/src/rutas/cron.ts`, hasta que pasen T018 y T019.
- [x] T021 [US2] Mostrar el aviso de reinicio en `apps/web/src/panel/Entrar.tsx` y en el resto del panel, con sus claves en `apps/web/src/i18n/es.ts` y `en.ts`.

**Checkpoint**: Quien evalúa puede usar el botón o la cuenta con código, solo en la demostración.

---

## Phase 5: User Story 3 - Ver el estado de cada obra (Priority: P1)

**Goal**: Una obra muestra preocupaciones, tendencia, puntos sin fotos y los cuatro contadores.

**Independent Test**: [quickstart.md](./quickstart.md), escenario 5.

### Tests for User Story 3

- [x] T022 [P] [US3] Prueba de contrato de `GET /v1/panel/obras` y `GET /v1/panel/obras/{obraId}` contra `contracts/panel.openapi.yaml` en `tests/contrato/panel.obra.api.test.ts`, con los nombres `FR-005`, `FR-006` y `FR-011`.
- [x] T023 [P] [US3] Prueba e2e en `tests/e2e/panel-obra.spec.ts` con los nombres `FR-005`, `FR-006`, `FR-019` y `SC-005`: con menos de 10 opiniones no hay cifra; un punto sin foto en 14 días aparece; los cuatro contadores enlazan su cola; la vista local responde en menos de 3 s.

### Implementation for User Story 3

- [x] T024 [US3] Implementar la vista de obra en `server/src/rutas/v1/panel.ts`, leyendo las vistas de la 003 y `panel.punto_sin_fotos_dias`, hasta que pase T022.
- [x] T025 [US3] Crear `apps/web/src/panel/Obra.tsx`, `apps/web/src/panel/Preguntas.tsx` y `apps/web/src/panel/Propuestas.tsx`. Preguntas y propuestas muestran el pendiente y dicen que la decisión llega con las especificaciones 006 y 005 (research.md D-57). Textos en `apps/web/src/i18n/es.ts` y `en.ts`, hasta que pase T023.

**Checkpoint**: La obra se entiende sin abrir cada foto.

---

## Phase 6: User Story 4 - Moderar fotos y comentarios (Priority: P1)

**Goal**: Moderación y administración aprueban, difuminan o rechazan. El rechazo borra el archivo
antes de confirmar. Lectura no actúa.

**Independent Test**: [quickstart.md](./quickstart.md), escenarios 6 y 7.

### Tests for User Story 4

- [x] T026 [P] [US4] Prueba en `packages/domain/src/motivos-rechazo.test.ts` con el nombre `FR-008`: los cinco códigos, incluido `borrosa_o_mal_encuadrada`, y ningún otro.
- [x] T027 [P] [US4] Pruebas de ruta en `server/src/rutas/v1/panel.moderacion.test.ts` con los nombres `FR-007`, `FR-008`, `FR-009`, `FR-010` y `SC-012`: el orden de la cola; el objeto se borra antes de confirmar; si el borrado falla no hay rechazo ni auditoría; la nota interna no sale en una respuesta pública; la segunda persona recibe 409; lectura recibe 403.
- [x] T028 [P] [US4] Prueba pgTAP en `tests/db/panel_capturas_roles.test.sql` con el nombre `FR-008`: solo `moderacion` y `administracion` actualizan una captura `revisada`.

### Implementation for User Story 4

- [x] T029 [US4] Migración `migrations/0013_panel_moderacion.sql` con las columnas de data-model.md `capturas.motivo_rechazo`, `capturas.nota_interna`, `capturas.moderada_por` y `capturas.moderada_en`, y sus políticas, hasta que pase T028.
- [x] T030 [US4] Implementar `packages/domain/src/motivos-rechazo.ts` hasta que pase T026.
- [x] T031 [US4] Implementar aprobar, rechazar, comentarios y decidir grupo en `server/src/rutas/v1/panel.ts`. El cambio de fila usa la credencial del funcionario (research.md D-55) y el borrado usa `AlmacenFotos.borrar`. La auditoría se inserta después, como `service_role`. Hasta que pase T027.
- [x] T032 [US4] Crear `apps/web/src/panel/Fotos.tsx` y `apps/web/src/panel/Comentarios.tsx`, con teclado para aprobar o rechazar en una acción desde la fila (SC-004) y las claves en `apps/web/src/i18n/es.ts` y `en.ts`.

**Checkpoint**: Una foto rechazada ya no está en el almacén y lectura no pudo decidir el grupo.

---

## Phase 7: User Story 6 - Registro de auditoría (Priority: P1)

**Goal**: Cada acto queda anotado. Nadie del panel edita ni borra una entrada. Al vencer el plazo
se va el nombre.

**Independent Test**: [quickstart.md](./quickstart.md), escenario 9.

### Tests for User Story 6

- [x] T033 [P] [US6] Ampliar `tests/db/panel_auditoria.test.sql` con los nombres `FR-014`, `FR-031`, `FR-032`, `SC-003` y `SC-009`: aprobar una foto, rechazarla y cambiar un rol dejan entrada. La entrada de una respuesta publicada se afirma en T042, cuando exista esa acción. Con el reloj adelantado el nombre desaparece y la acción se queda; un cambio de plazo no reescribe lo ya vencido.
- [x] T034 [P] [US6] Prueba de ruta en `server/src/rutas/v1/panel.auditoria.test.ts` con el nombre `FR-015`: administración filtra por obra, persona y acción, solo de su municipalidad; moderación y lectura reciben 403; no hay ruta de edición ni de baja.

### Implementation for User Story 6

- [x] T035 [US6] Implementar el anonimizado en `server/src/rutas/cron.ts`: solo anula `auditoria.persona_id` y `auditoria.persona_nombre` cuando vence `auditoria.anonimizar_en`, hasta que pase T033.
- [x] T036 [US6] Implementar `GET /v1/panel/auditoria` en `server/src/rutas/v1/panel.ts` y `apps/web/src/panel/Auditoria.tsx`, con textos en `apps/web/src/i18n/es.ts` y `en.ts`, hasta que pase T034.

**Checkpoint**: La auditoría se consulta y no se reescribe.

---

## Phase 8: User Story 7 - Cada municipalidad ve solo lo suyo (Priority: P1)

**Goal**: Otra municipalidad responde como si no existiera. Un cambio de rol vale en la acción
siguiente. La credencial no trae el rol.

**Independent Test**: [quickstart.md](./quickstart.md), escenario 10.

### Tests for User Story 7

- [x] T037 [P] [US7] Prueba pgTAP en `tests/db/panel_aislamiento.test.sql` con los nombres `FR-016`, `FR-017`, `FR-018` y `SC-001`: un funcionario de A no lee ni escribe datos de B por las tablas del panel; `roles_funcionario` no se copia a la credencial.
- [x] T038 [P] [US7] Prueba de ruta en `server/src/rutas/v1/panel.roles.test.ts` con los nombres `FR-002`, `FR-017`, `FR-018` y `SC-006`: quitar el rol de moderación rechaza la siguiente moderación sin cerrar la sesión; administración puede moderar; lectura no.

### Implementation for User Story 7

- [x] T039 [US7] Completar invitación, baja y cambio de rol en `server/src/rutas/v1/panel.ts`, leyendo `roles_funcionario` en cada acción, hasta que pasen T037 y T038.
- [x] T040 [US7] Crear `apps/web/src/panel/Funcionarios.tsx` según `contracts/pantallas.md`, con textos en `apps/web/src/i18n/es.ts` y `en.ts`. El botón de demostración no llega a esta pantalla (FR-025).

**Checkpoint**: Dos municipalidades no se ven entre sí.

---

## Phase 9: User Story 5 - Publicar respuestas "nos dijeron, hicimos" (Priority: P2)

**Goal**: Hay borrador. Publicar es la aprobación y escribe un solo `respuesta.publicada`.
Editar o retirar no escriben otro.

**Independent Test**: [quickstart.md](./quickstart.md), escenario 8.

### Tests for User Story 5

- [x] T041 [P] [US5] Prueba en `packages/domain/src/respuestas.test.ts` con los nombres `FR-012` y `FR-036`: borrador no público; publicar una vez; editar y retirar no piden otro evento; `retirada` no vuelve a borrador.
- [x] T042 [P] [US5] Pruebas de ruta en `server/src/rutas/v1/panel.respuestas.test.ts` con los nombres `FR-012`, `FR-013`, `FR-014`, `FR-028`, `FR-029`, `FR-030`, `FR-036` y `SC-013`: un borrador no escribe en `eventos_salida`; publicar escribe exactamente una fila `respuesta.publicada` y su entrada de auditoría; editar marca `editada`, guarda la versión anterior y no escribe otro evento; el inglés solo entra al cuerpo si estaba aprobado.

### Implementation for User Story 5

- [x] T043 [US5] Migración `migrations/0014_panel_respuestas.sql` con data-model.md `respuestas.id`, `respuestas.obra_id`, `respuestas.texto_es`, `respuestas.texto_en`, `respuestas.texto_en_estado`, `respuestas.texto_en_aprobada_por`, `respuestas.estado`, `respuestas.editada`, `respuestas.publicada_en`, `respuestas.retirada_en`, `respuestas.motivo_retiro`, `respuestas.creada_por`, `respuestas.cita_opinion_id`, `respuestas.cita_fragmento`, `respuestas.captura_id`, `respuestas.creada_en`, `eventos_salida.id`, `eventos_salida.municipalidad_id`, `eventos_salida.tipo`, `eventos_salida.clave_idempotencia`, `eventos_salida.cuerpo` y `eventos_salida.creado_en`. T042 se escribe antes y sigue en rojo hasta T045.
- [x] T044 [US5] Implementar `packages/domain/src/respuestas.ts` hasta que pase T041.
- [x] T045 [US5] Implementar borrador, publicar, editar y retirar en `server/src/rutas/v1/panel.ts`. La fila de `eventos_salida` se inserta en la misma acción que el paso a `publicada` (research.md D-53). La propuesta en inglés usa `LlmProvider` y no se pide al guardar un borrador. Hasta que pase T042.
- [x] T046 [US5] Crear `apps/web/src/panel/Respuestas.tsx` y las claves de "Machine translation approved by the municipality" y "Published in Spanish" en `apps/web/src/i18n/es.ts` y `en.ts` (FR-030).

**Checkpoint**: Publicar avisa una vez. Un borrador no se ve fuera del panel.

---

## Phase 10: Polish

**Purpose**: Accesibilidad, catálogo bilingüe y la guía de validación.

- [x] T047 [P] Prueba e2e en `tests/e2e/panel-a11y.spec.ts` con el nombre `FR-020`: el panel se recorre con teclado y axe no reporta errores críticos, en español y en inglés.
- [x] T048 [P] Confirmar en `apps/web/src/i18n/catalogos.test.ts` que toda clave nueva del panel existe en `es.ts` y en `en.ts` (FR-019).
- [x] T049 [P] Agregar `panel.nota_rechazo_max_caracteres` y `panel.respuesta_max_caracteres` al inventario de `specs/009-configuracion-instalacion/spec.md`, con los mismos valores que T001 (research.md D-58).
- [x] T050 Recorrer [quickstart.md](./quickstart.md). `SC-004` y `SC-007` se anotan con personas sobre la semilla; no se convierten en un temporizador de CI. No desplegar. _(Comprobaciones automáticas locales pasadas —typecheck, lint, builds, `sin-difuminado-falso.sh`, `pnpm test:db` y Vitest no-ONNX—; Playwright e2e y pruebas ONNX quedan respaldadas por CI; `SC-004` y `SC-007` quedan pendientes de validación manual con personas.)_

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: sin dependencias.
- **Foundational (Phase 2)**: depende del setup y bloquea todas las historias.
- **US1, US2, US3, US4, US6 y US7**: dependen de la fase 2. US4 usa la cola de la 002 y los grupos de la 003. US6 consulta lo que US4 y US7 anotan; la tabla ya existe desde T005.
- **US5 (P2)**: depende de la fase 2. Puede citar una foto o un comentario aprobados en US4; el texto solo no los necesita.
- **Polish**: al final.

### User Story Dependencies

- **US1**: primera historia usable. No depende de otra historia del panel.
- **US2**: usa la sesión de US1 y la excepción que el middleware ya conoce.
- **US3**: lee vistas de la 003. No modera.
- **US4**: depende de T005 para que lectura no decida grupos.
- **US6**: la tabla nace en T005. La pantalla espera a que US4 anote actos reales.
- **US7**: puede probarse con dos municipalidades en cuanto existe T005.
- **US5**: después de las P1.

### Within Each User Story

- Las pruebas se escriben y fallan antes de la implementación.
- La migración va antes de la ruta que la usa.
- La ruta va antes de la pantalla.

### Parallel Opportunities

- T002, T003 y T004 en paralelo.
- T008 y T009 en paralelo, después de T007.
- Las pruebas de una misma historia, marcadas [P], en paralelo.

---

## Parallel Example: User Story 4

```bash
# Pruebas de US4 juntas, antes de implementar:
# tests/db/panel_capturas_roles.test.sql
# packages/domain/src/motivos-rechazo.test.ts
# server/src/rutas/v1/panel.moderacion.test.ts
```

---

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Terminar Phase 1 y Phase 2.
2. Terminar US1.
3. Parar y validar los escenarios 1 y 2 de quickstart.md.
4. No desplegar.

### Incremental Delivery

1. US1: entrar con código.
2. US2: botón y funcionario de prueba.
3. US3: ver la obra.
4. US4: moderar, con borrado inmediato.
5. US6 y US7: auditoría y aislamiento.
6. US5: respuestas y `respuesta.publicada`.

### Parallel Team Strategy

Con la fase 2 cerrada, US3 (solo lectura) y US7 (aislamiento) pueden avanzar a la vez. US4 y US5
comparten `server/src/rutas/v1/panel.ts`: mejor en serie, o en archivos de ruta separados si se
parten antes de empezar.

---

## Notes

- [P] son archivos distintos, sin depender de una tarea sin cerrar.
- Cada FR-### aparece en el nombre de una prueba.
- Commit después de cada tarea o de un grupo que ya pasa.
- No correr `scripts/desplegar-preview.sh` ni los otros scripts exclusivos de Marco.

## Notas de relevo

Todas las tareas automatizadas de `004-panel-municipal` (`T001`–`T050`) están marcadas como completadas. El lote F cierra US5 (respuestas «nos dijeron, hicimos» y evento `respuesta.publicada` único) y el cierre Polish (`T047`–`T050`): migración `20261218133000_panel_respuestas.sql` (`respuestas`, `eventos_salida`, `municipalidades.publicar_en_ingles`, `publicar_respuesta(...)` atómica sin `SECURITY DEFINER`, vistas `v_panel_respuestas` y `v_panel_capturas_aprobadas` con `security_invoker = true` solo para `service_role`, y actualización de `reiniciar_demostracion()`), dominio `packages/domain/src/respuestas.ts`, ampliación de `RepositorioPanel` y adaptadores (`RepositorioPanelPostgrest` y `RepositorioPanelAmplify`), rutas de respuestas y traducción con `LlmProvider` en `server/src/rutas/v1/panel.ts` (inyectado opcionalmente desde `server/src/arranque.ts`), pantalla `Respuestas.tsx` enlazada en `Obra.tsx`/`Panel.tsx`/`Auditoria.tsx` con las etiquetas literales de `FR-030` en `en.ts`/`es.ts`, prueba pgTAP `tests/db/panel_respuestas.test.sql`, prueba e2e `tests/e2e/panel-a11y.spec.ts` y cobertura bilingüe en `apps/web/src/i18n/catalogos.test.ts`.
Quedan pendientes de confirmación en CI las corridas de Playwright e2e (binario Chromium no descargado en la caché local) y las 5 pruebas dependientes de `onnxruntime-node` en `darwin/x64`, además de la validación manual con personas para `SC-004` y `SC-007`.
