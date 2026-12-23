---
description: "Lista de tareas de la simulación de captura en obras de demostración"
---

# Tasks: Simulación de captura en obras de demostración

**Input**: Documentos de diseño en `specs/012-simulacion-demo-evaluacion/`

**Prerequisites**: [plan.md](./plan.md) (D-171 a D-176), [spec.md](./spec.md) (revisión
constitucional). Requiere la 010 unida a `main` (FR-017, `obra.demostracion`).

**Tests**: privacidad y difuminado son críticos (principios I y VIII): las pruebas de «sin envío,
sin almacenamiento, sin GPS» van primero y deben fallar. Cada FR-001 a FR-016 y SC-001 a SC-004
tiene al menos una prueba o verificación con su ID; SC-005 se mide a mano.

**Reglas**: sin `cd` en cadenas con `&&`; cerrar cada fase con `pnpm lint`, `pnpm typecheck` y
`pnpm test` en verde; `tests/despliegue/sin-difuminado-falso.sh` no se toca.

## Format: `[ID] [P?] [Story] Description`

---

## Phase 1: Setup

- [x] T001 [P] Token `--silueta-simulacion-opacidad: 0.6` y tono ámbar de etiqueta en
  `apps/web/src/estilos/tokens.css` (FR-005)
- [x] T002 [P] Claves `simulacion.*` en `apps/web/src/i18n/es.ts` y `en.ts`: botón, etiqueta,
  título de página, tomar foto, final, probar otra vez, volver, no disponible, explicación, y los
  tres motivos de cámara: sin cámara, permiso negado (con cómo volver a darlo) y cámara ocupada
  (FR-004, FR-013, FR-014, FR-015)
- [x] T003 Bloque `no-restricted-imports` para `apps/web/src/simulacion/**` en `eslint.config.*`
  (D-172), con `sdkDeNube` repetido

## Phase 2: Foundational — pruebas de frontera (bloquea todo)

- [x] T004 [P] Prueba `apps/web/src/simulacion/frontera.test.ts` (FR-007, FR-008, FR-011): ningún
  archivo de `simulacion/` importa `cola/`, `opinion/` ni `dispositivo/token`, ni menciona
  `VITE_DIFUMINADO_FALSO`. Debe fallar hasta que exista la carpeta con un archivo
- [x] T005 [P] Prueba `apps/web/src/simulacion/demostracion.test.ts` (FR-001, FR-002): tabla
  `true`/`false`/ausente/404/500/rechazo/sin CUI. Debe fallar
- [x] T006 `useEsDemostracion` en `apps/web/src/simulacion/demostracion.ts` (D-171) hasta pasar T005

## Phase 3: User Story 1 - Probar la captura sin estar en el punto (P1) 🎯 MVP

**Independent Test**: punto de demostración, ubicación lejana, cámara falsa → foto difuminada,
cero envíos y cero escrituras.

- [x] T007 [US1] Prueba `apps/web/src/simulacion/Simulacion.test.tsx` (FR-004 a FR-009, FR-012 a
  FR-014): espías en `fetch` (solo `GET`), `indexedDB.open`, `navigator.storage.getDirectory` y
  `navigator.geolocation`; `Revision` simulado; etiqueta visible en cada paso. Debe fallar
- [x] T008 [P] [US1] `EtiquetaSimulacion.tsx` y `simulacion.css` (D-176)
- [x] T009 [US1] `CamaraSimulada.tsx` (D-173)
- [x] T010 [US1] `Simulacion.tsx` con los pasos cámara → revisión → final (D-174) hasta pasar T007;
  incluye el caso FR-006 (difuminado real con `Revision`; si falla, error y foto descartada)
- [x] T011 [US1] Botón en la ficha y en la llegada y paso `simulacion` con `React.lazy` en
  `apps/web/src/punto/PantallaPunto.tsx` (D-175)
- [x] T012 [US1] E2E `tests/e2e/simulacion-demo.spec.ts` (FR-001, FR-004 a FR-008, SC-001)
- [x] T013 [US1] Casos FR-014 en `Simulacion.test.tsx` (`getUserMedia` rechaza con
  `NotFoundError`, `NotAllowedError` y `NotReadableError`: mensaje propio, «Volver al punto», sin
  `Revision`, sin pedidos distintos de `GET` ni escrituras) y en la e2e un contexto sin el permiso
  `camera` (escritorio sin cámara)
- [x] T014 [US1] E2E `tests/e2e/a11y-simulacion.spec.ts` (FR-015, SC-004)

## Phase 4: User Story 2 - Nunca en una obra real (P1)

**Independent Test**: punto real → sin botón; ruta directa → aviso de no disponible.

- [x] T015 [US2] Prueba `apps/web/src/punto/PantallaPunto.simulacion.test.tsx` (FR-001, FR-002,
  FR-003, FR-010): sin marca no hay botón; la ruta directa no pide la cámara; la llegada real sigue
  exigiendo el radio
- [x] T016 [US2] Aviso de no disponible en `Simulacion.tsx` (FR-003)
- [x] T017 [US2] E2E `tests/e2e/simulacion-no-real.spec.ts` (FR-002, FR-003, SC-002)

## Phase 5: Polish

- [x] T018 [P] Verificar FR-011 y SC-003: `git diff main -- tests/despliegue/sin-difuminado-falso.sh
  .github/workflows/ci.yml` vacío en lo que toca a ese paso; el paso del CI pasa
- [x] T019 [P] Verificar FR-016: el diff no toca `server/`, `packages/` ni `migrations/`
- [ ] T020 [P] Medir SC-005 con una persona y anotarlo en `docs/build-log.md`
- [ ] T021 `pnpm lint`, `pnpm typecheck`, `pnpm test` y `pnpm test:e2e` en verde

## Dependencies & Execution Order

- Phase 1 → Phase 2 (T004, T005 → T006) → US1 → US2 → Polish.
- T003 antes de T008–T010 (la regla vigila desde el primer archivo).
- MVP: Phases 1–4 (US1 y US2 son P1 y van juntas: no se entrega la simulación sin la barrera de
  obras reales).

## Notas de relevo

- T018 se verificó localmente con el paso de CI sin cambios. Consultar el resultado remoto en el PR.
- T020 queda para la revisión en preview. Cronometrar el primer recorrido de una persona nueva
  desde la ficha hasta el final y anotar el tiempo en el registro de compilación (SC-005, menos
  de dos minutos). Revisar también la silueta, el cambio ES/EN y los avisos de cámara en escritorio.
- T021 queda pendiente de las suites completas. En esta sesión se usaron pruebas locales dirigidas.
