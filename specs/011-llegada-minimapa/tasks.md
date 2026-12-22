---
description: "Lista de tareas de la llegada al punto con minimapa"
---

# Tasks: Llegada al punto con minimapa

**Input**: Documentos de diseño en `specs/011-llegada-minimapa/`

**Prerequisites**: [plan.md](./plan.md) (D-161 a D-167, choques C-1 y C-2), [spec.md](./spec.md).

**Tests**: la función que decide si se habilita la cámara es crítica (principio VIII): su prueba va
primero y debe fallar. Cada FR-001 a FR-015 y SC-001 a SC-005 tiene al menos una prueba o
verificación con su ID en el nombre.

**Reglas**: sin `cd` en cadenas con `&&`; cerrar cada fase con `pnpm lint`, `pnpm typecheck` y
`pnpm test` en verde; nada en `server/`, `packages/` (salvo leer el dominio) ni `migrations/`.

## Format: `[ID] [P?] [Story] Description`

---

## Phase 1: Setup

- [x] T001 [P] Agregar `--minimapa-alto: 15rem` en `apps/web/src/estilos/tokens.css` y la clase
  `.minimapa` en `apps/web/src/mapa/mapa.css` (FR-001)
- [x] T002 [P] Agregar `FACTOR_ACERCANDOSE = 4` en `apps/web/src/mapa/zona.ts` con su comentario
  (D-163, nota XIII del plan)

## Phase 2: Foundational (bloquea US1 a US3)

- [x] T003 Prueba `apps/web/src/punto/llegada.test.ts` (FR-005, FR-009, SC-003): tabla con los 8
  casos de D-162; `habilitado` es `true` solo en `listo`. Debe fallar
- [x] T004 `estadoLlegada` en `apps/web/src/punto/llegada.ts` (D-162) hasta pasar T003
- [x] T005 Prueba `apps/web/src/mapa/useFuenteMapa.test.ts` (FR-003): con copia guardada,
  `usarCopiaLocal` se llama antes de que el hook marque `listo`
- [x] T006 Extraer `useFuenteMapa(cfg)` de `apps/web/src/mapa/Mapa.tsx` a
  `apps/web/src/mapa/useFuenteMapa.ts` (D-164); `Mapa.test.tsx` sigue en verde (C-2)
- [x] T007 Prueba `apps/web/src/mapa/MinimapaPMTiles.test.tsx` (FR-001, FR-002, FR-007, FR-011,
  FR-012) con `maplibre-gl` simulado: estilo según `configMapa`, un solo `addProtocol`, capa
  `minimapa-radio`, `interactive: false` sin `alTocar`, `role="img"` con etiqueta, `alFallar` si el
  constructor lanza
- [x] T008 `MinimapaPMTiles` en `apps/web/src/mapa/MinimapaPMTiles.tsx` (D-165) y las capas nuevas
  en `apps/web/src/mapa/estilo.ts`, hasta pasar T007

## Phase 3: User Story 1 - Llegar viendo dónde estoy (P1) 🎯 MVP

**Independent Test**: ubicación simulada a 140 m → minimapa, «Acercándote», distancia en m y
rumbo en palabras; dentro del radio → «Listo para capturar» y botón habilitado.

- [x] T009 [P] [US1] Claves nuevas en `apps/web/src/i18n/es.ts` y `en.ts`: `llegada.estado.lejos`,
  `.acercandose`, `.esperandoGps`, `.listo`, `llegada.verEnMapa`, `llegada.minimapa` (nombre
  accesible con y sin distancia); borrar `llegada.distancia` (C-1) (FR-013)
- [x] T010 [US1] Prueba `apps/web/src/punto/Llegada.test.tsx` (FR-004, FR-005, FR-006, FR-013): por
  estado, en es y en; sin grados; `role="status"` cambia solo con el estado; contraste del círculo
  según el token elegido (CHK012)
- [x] T011 [US1] Reescribir `Llegada` en `apps/web/src/punto/PantallaPunto.tsx`: `estadoLlegada`,
  `MinimapaPMTiles` (punto, radio y posición), `textoDistancia`, indicador y botón
- [x] T012 [US1] Prueba en `apps/web/src/mapa/Mapa.test.tsx` (FR-008): `?punto=` centra y elige
- [x] T013 [US1] `/mapa?punto=<codigo>` en `apps/web/src/mapa/Mapa.tsx` (D-166) y enlace «Ver en el
  mapa» en `Llegada`
- [x] T014 [US1] E2E `tests/e2e/llegada-minimapa.spec.ts` (FR-002, FR-004, FR-005, SC-001): a 140 m,
  dentro del radio; `page.on('request')` falla con cualquier otro origen

## Phase 4: User Story 2 - Lejos o sin GPS (P1)

**Independent Test**: a 1000 km o con permiso denegado → sin cifras, aviso y minimapa centrado.

- [x] T015 [P] [US2] Claves `llegada.avisoLejos` y `llegada.avisoSinUbicacion` en es y en (FR-013)
- [x] T016 [US2] Casos lejos, denegado y buscando en `Llegada.test.tsx` (FR-009, FR-010): sin
  distancia ni rumbo; respaldo de texto si `alFallar`
- [x] T017 [US2] Implementar los avisos y el centrado en el punto en `Llegada`
- [x] T018 [US2] Ampliar `tests/e2e/llegada-minimapa.spec.ts` (FR-009, SC-002): 1000 km y permiso
  denegado; ningún texto con cifra de distancia
- [x] T019 [US2] E2E `tests/e2e/a11y-llegada.spec.ts` (FR-006, FR-012, SC-004): axe en cerca, lejos
  y sin GPS
- [x] T020 [US2] Ampliar `tests/e2e/sin-conexion.spec.ts` (FR-003, SC-005): copia guardada, red
  cortada, la llegada dibuja el minimapa

## Phase 5: User Story 3 - Minimapa al proponer (P3, opcional)

- [x] T021 [US3] Prueba `apps/web/src/propuesta/Proponer.minimapa.test.tsx` (FR-014): área, rumbo,
  `alTocar` redondea igual que `MapaPropuesta`; con `alFallar` se ve el SVG
- [x] T022 [US3] `Proponer.tsx` con `MinimapaPMTiles` y respaldo `MapaPropuesta` (D-167); las e2e
  `propuesta-*.spec.ts` siguen en verde

## Phase 6: Polish

- [x] T023 [P] Verificar FR-015: `git diff --stat main` no toca `server/`, `packages/` ni
  `migrations/`
- [x] T024 [P] Fila en `docs/build-log.md` con la fecha, lo hecho y las pruebas
- [x] T025 `pnpm lint`, `pnpm typecheck`, `pnpm test` y `pnpm test:e2e` en verde

## Dependencies & Execution Order

- Phase 1 → Phase 2 (T003 → T004; T005 → T006; T007 → T008) → US1 → US2 → US3 (opcional) → Polish.
- T009 y T015 pueden ir en paralelo con las pruebas de su fase.
- MVP: Phases 1–3. US2 es P1 también y entra en la misma entrega.
