---
description: "Lista de tareas del área de la obra en el mapa y el triage del panel"
---

# Tasks: Área de la obra en el mapa y triage en el panel

**Input**: Documentos de diseño en `specs/016-poligono-mapa-y-triage-panel/`

**Prerequisites**: [plan.md](./plan.md) (D-211 a D-219, choques C-1 a C-4, P-1 aprobada),
[spec.md](./spec.md). La 013 unida a `main` antes de la parte B; la 011 antes de la US4.

**Tests**: la equivalencia de `vence_en` con `vencido` y la ausencia del texto del borrador en la
cola son críticas (principio VIII): sus pruebas van primero y deben fallar. Cada FR-001 a FR-020 y
SC-001 a SC-006 tiene al menos una prueba o verificación con su ID en el nombre.

**Partes**: **A · mapa** (Phase 2A, US1, US4) y **B · panel** (Phase 2B, US2, US3) van en PRs
separados; no comparten archivos salvo `es.ts`, `en.ts`, `packages/ports` y los adaptadores.

**Reglas**: sin `cd` en cadenas con `&&`; cerrar cada fase con `pnpm lint`, `pnpm typecheck` y
`pnpm test` en verde (y `pnpm test:db` en la fase con SQL).

## Format: `[ID] [P?] [Story] Description`

---

## Phase 1: Setup

- [x] T001 [P] Claves nuevas en `apps/web/src/i18n/es.ts` y `en.ts`: `panel.casos.triage.*`
  (recibida en horas y en días, vence en días, vence hoy, vencida hoy, vencida en días) y
  `panel.casos.borrador.listo`, `.fichaDisponible` («Ficha disponible» / «Fact sheet available»),
  `.fichaDisponibleAyuda` («La obra tiene ficha oficial; aún sin borrador de IA» / «The project has
  an official fact sheet; no AI draft yet») y `.sin`, con singular y plural (FR-019)

## Phase 2A: Foundational · mapa (bloquea US1 y US4)

- [x] T002 Mover `coincideEtag` de `server/src/rutas/v1/api-publica.ts` a
  `server/src/rutas/v1/etag.ts` (D-211, C-4); `api-publica.test.ts` sigue en verde sin cambios
- [x] T003 Ampliar las pruebas de contrato de puntos en `packages/adapters-local` y
  `packages/adapters-aws` (FR-001): `areaDeObra` devuelve el área de una obra `activa` o
  `terminada`, `area: null` sin área y `undefined` con `inactiva` o CUI inexistente. Debe fallar
- [x] T004 `areaDeObra` en `packages/ports/src/index.ts` y en los dos adaptadores (D-211) hasta
  pasar T003

## Phase 2B: Foundational · panel (bloquea US2 y US3)

- [x] T005 Prueba `tests/db/casos_triage.test.sql` (FR-011, FR-020, SC-003): `vence_en < now()`
  equivale a `vencido` en `abierto`, `en_revision` y `atencion_personal`, antes, justo en y después
  del plazo, con el plazo por defecto y con un valor de municipalidad; `vence_en` nulo en
  `respondido`, `cerrado` y `archivado`; `tiene_ficha` verdadero y falso; las 23 primeras columnas
  con el mismo nombre y orden; `security_invoker` activo; `anon` no lee la vista; ninguna función
  `SECURITY DEFINER` nueva. Debe fallar
- [x] T006 Migración `migrations/20261221001600_casos_triage.sql` (D-215) hasta pasar T005
- [x] T007 Ampliar los contratos de casos en `packages/adapters-local` y `packages/adapters-aws`
  (FR-011, FR-020): `venceEn` y `tieneFicha` mapeados; `CasoPanel` en `packages/ports/src/index.ts`,
  `COLUMNAS_CASO_PANEL` y `aCasoPanel` en `backend.ts` y la consulta de `postgrest.ts` (D-216)

## Phase 3: User Story 1 - Ver el área de cada obra en el mapa (P1) · parte A 🎯 MVP

**Independent Test**: obras de demostración → un polígono por obra con área; mover el mapa no repite
pedidos; con el endpoint caído, los marcadores se ven igual.

- [x] T008 [US1] Prueba `server/src/rutas/v1/obras.area.test.ts` (FR-001, FR-002, FR-003): `200` con
  área; `200` con `area: null`; `404 obra_no_encontrada` con `inactiva` e inexistente; `Cache-Control:
  public, max-age=300`; `ETag` estable; `304` sin cuerpo con `If-None-Match`; la ruta no lee
  cabeceras ni consultas del vecino. Debe fallar
- [x] T009 [US1] `crearRutaAreaObra` en `server/src/rutas/v1/fichas.ts` y montaje en
  `server/src/app.ts` junto a `crearRutaFicha` (D-211) hasta pasar T008
- [x] T010 [P] [US1] Ampliar `server/src/rutas/v1/puntos.test.ts` (FR-004): instantánea de los campos
  de `/mapa/puntos`, sin `area`
- [x] T011 [P] [US1] Prueba `apps/web/src/mapa/areas.test.ts` (FR-005, FR-008): un pedido por CUI
  aunque se pida tres veces; CUI nuevos se piden; un error deja la entrada vacía sin reintentar.
  Debe fallar
- [x] T012 [US1] `apps/web/src/mapa/areas.ts` con `useAreasObra` (D-212) hasta pasar T011
- [x] T013 [US1] Ampliar `apps/web/src/mapa/estilo.test.ts` y `Mapa.test.tsx` (FR-005, FR-006,
  FR-007, C-3): contraste del borde ≥ 3:1 sobre el fondo real y el demo; fuente `obras-areas` y capas
  `obras-area` y `obras-area-borde` antes de los marcadores; ningún manejador de clic en ellas;
  vuelven a agregarse si el mapa se recrea. Debe fallar
- [x] T014 [US1] `capasAreaObra` y colores en `apps/web/src/mapa/estilo.ts` (D-213) y uso en
  `Mapa.tsx` (D-212) hasta pasar T013; si la 011 ya está unida, `minimapa-area` pasa a usar
  `capasAreaObra`
- [x] T015 [US1] E2E `tests/e2e/mapa-areas.spec.ts` (FR-005, FR-008, FR-009, SC-001, SC-002): diez
  movimientos con un pedido por área como mucho; con `/obras/*/area` respondiendo 500, marcadores y
  lista funcionan; `page.on('request')` falla con otro origen

## Phase 4: User Story 2 - Priorizar por antigüedad y vencimiento (P1) · parte B

**Independent Test**: casos de 1, 4 y 9 días con objetivo de 5 → «vence en 4 días», «vence en 1
día» y «Vencida hace 4 días»; la marca de vencida coincide con el mini-KPI de la 013.

- [x] T016 [US2] Prueba `server/src/rutas/v1/panel.casos.triage.test.ts` (FR-012, SC-005): `venceEn`
  en ISO o `null`; `borrador` `listo`, `ficha_disponible` y `sin` (regla de P-1); ningún campo ni valor de la
  cola contiene el texto de un borrador guardado; `vencido`, `prioridad` y el orden sin cambios;
  ampliar `panel.casos.test.ts` con la forma nueva (C-1). **Primero**. Debe fallar
- [x] T017 [US2] `venceEn` y `borrador` en `vistaCola` (`server/src/rutas/v1/panel.casos.ts`) y en
  `CasoColaWeb` (`apps/web/src/panel/tipos.ts`) (D-217) hasta pasar T016
- [x] T018 [P] [US2] Prueba `apps/web/src/panel/triage.test.ts` (FR-013, FR-014, FR-015, SC-003):
  antigüedad en horas y días; faltan (hacia arriba), hoy, vencida (hacia abajo); `null` fuera de los
  estados por atender; con `vencido: true` siempre `vencida`. Debe fallar
- [x] T019 [US2] `apps/web/src/panel/triage.ts` (D-218) hasta pasar T018
- [x] T020 [US2] Ampliar `apps/web/src/panel/Preguntas.test.tsx` (FR-013, FR-014, FR-017, FR-018,
  FR-019, C-2): celda «fecha» con antigüedad y vencimiento, en es y en; vencida con ícono y texto;
  seis celdas como en la 013; nombre accesible de la fila con el triage. Debe fallar
- [x] T021 [US2] Celda «fecha» en `apps/web/src/panel/Preguntas.tsx` (D-219) hasta pasar T020
- [x] T022 [US2] E2E `tests/e2e/panel-triage.spec.ts` (FR-014, SC-003, SC-006): casos de
  demostración de 1, 4 y 9 días; filas vencidas igual al mini-KPI «vencidos»; el caso que vence
  primero se identifica sin abrir ninguno

## Phase 5: User Story 3 - Saber qué casos ya tienen borrador (P2) · parte B

**Independent Test**: un caso con borrador, otro que admite borrador en obra con ficha y otro
sensible → tres chips distintos; la respuesta no trae texto de borrador.

- [x] T023 [US3] Ampliar `apps/web/src/panel/Preguntas.test.tsx` (FR-016, FR-018, FR-019): «Ficha
  disponible» con la ayuda y el nombre accesible «La obra tiene ficha oficial; aún sin borrador de
  IA», y ningún chip con «Ficha oficial» ni «respondido»; los tres
  chips con texto en es y en, dentro de la celda «estado», en el nombre accesible. Debe fallar
- [x] T024 [US3] Chip `Insignia` en la celda «estado» de `Preguntas.tsx` (D-219) hasta pasar T023
- [x] T025 [US3] Ampliar `tests/e2e/panel-triage.spec.ts` (FR-016, SC-005, SC-006): tres chips; el
  cuerpo de la respuesta de la cola no contiene el texto del borrador de semilla

## Phase 6: User Story 4 - El área en la llegada (P3, opcional) · parte A

- [x] T026 [US4] Ampliar `apps/web/src/punto/Llegada.test.tsx` (FR-010): con `obra.cui` pasa `area`
  a `MinimapaPMTiles`; sin CUI, sin área o con error, el minimapa se monta como en la 011. Debe
  fallar
- [x] T027 [US4] `useAreasObra` en `Llegada` (`apps/web/src/punto/PantallaPunto.tsx`) (D-214) hasta
  pasar T026; ampliar `tests/e2e/llegada-minimapa.spec.ts` (FR-009, SC-002) sin otros orígenes

## Phase 7: Polish

- [x] T028 [P] Ampliar `tests/e2e/panel-a11y.spec.ts` y `tests/e2e/mapa.spec.ts` (SC-004): axe sin
  violaciones serias ni críticas con áreas y triage
- [x] T029 [P] Verificar FR-009: `apps/web/src/sin-servicios-externos.test.ts` en verde y, si la 014
  ya está unida, `pnpm csp:verificar` sin orígenes nuevos
- [x] T030 [P] Fila en `docs/build-log.md` con la fecha, lo hecho y las pruebas, y filas en «Uso del
  skill aws-amplify»
- [ ] T031 `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm test:db` y `pnpm test:e2e` en verde

## Dependencies & Execution Order

- Parte A: Phase 1 (si toca textos) → Phase 2A (T002; T003 → T004) → US1 → US4 → Polish.
- Parte B: Phase 1 → Phase 2B (T005 → T006 → T007) → US2 → US3 → Polish.
- Las partes A y B no dependen entre sí. La B necesita la 013 unida; la US4 necesita la 011 unida.
- T010, T011 y T018 pueden escribirse en paralelo con las tareas de su fase.
- MVP: US1 (parte A) y US2 (parte B).

## Notas de relevo

El PR #56 cubre la parte B. T028 incluye axe para el panel y el mapa con áreas. T031 queda
para la ejecución completa en CI. En vista previa, comprobar el borde, el relleno, la selección
de marcadores y el minimapa con y sin área. Para la parte B, comprobar
SC-006 sin abrir casos, los tres chips en ambos idiomas y el total de vencidas.
