---
description: "Lista de tareas de la UI del mapa y del panel"
---

# Tasks: Mapa y panel más claros

**Input**: Documentos de diseño en `specs/013-ui-mapa-panel/`

**Prerequisites**: [plan.md](./plan.md) (D-181 a D-189, choques C-1 a C-3), [spec.md](./spec.md).

**Tests**: la visibilidad por rol de la navegación del panel es un permiso (principio VIII): su
prueba va primero. Cada FR-001 a FR-021 y SC-001 a SC-006 tiene al menos una prueba o
verificación con su ID.

**Reglas**: sin `cd` en cadenas con `&&`; cerrar cada fase con `pnpm lint`, `pnpm typecheck` y
`pnpm test` en verde; nada en `server/`, `packages/` ni `migrations/`.

## Format: `[ID] [P?] [Story] Description`

---

## Phase 1: Setup

- [x] T001 [P] Tokens `--ambar-fondo`, `--ambar-borde` y `--urgente-borde` en
  `apps/web/src/estilos/tokens.css`; casos nuevos en `contraste.test.ts` (FR-019)
- [x] T002 [P] Tono `demo` en `apps/web/src/componentes/ui/Aviso.tsx` y su prueba en `ui.test.tsx`

## Phase 2: Foundational (funciones puras)

- [x] T003 [P] Prueba `apps/web/src/mapa/lista.test.ts` (FR-003, FR-004, FR-009, SC-001). Debe
  fallar
- [x] T004 [P] Prueba `apps/web/src/panel/navegacion.test.ts` (FR-010, FR-011, FR-012) con cada
  rol. Debe fallar
- [x] T005 [P] Prueba `apps/web/src/panel/cola-casos.test.ts` (FR-013, FR-014, FR-015, FR-017,
  SC-004). Debe fallar
- [x] T006 [P] `apps/web/src/mapa/lista.ts` (D-181) hasta pasar T003
- [x] T007 [P] `apps/web/src/panel/navegacion.ts` (D-187) hasta pasar T004
- [x] T008 [P] `apps/web/src/panel/cola-casos.ts` (D-188) hasta pasar T005

## Phase 3: User Story 1 - Por obra o Cercanos (P1) 🎯 MVP

- [x] T009 [US1] Claves `mapa.vista.*`, `mapa.obraCabecera.*`, `mapa.cercanosNoDisponible` en es y
  en (FR-020)
- [x] T010 [US1] Pruebas en `Mapa.test.tsx` (FR-001, FR-002, FR-005): por defecto según estado,
  elección que no se pisa, fila elegida sin duplicar la tarjeta; ajustar C-3
- [x] T011 [US1] `useVistaLista.ts` y `SelectorVista.tsx` (D-182, D-183)
- [x] T012 [US1] Lista agrupada y lista por cercanía en `Mapa.tsx`
- [x] T013 [US1] Ajustar `tests/e2e/mapa.spec.ts` (C-1) y crear `tests/e2e/mapa-vistas.spec.ts`
  (FR-001 a FR-005)

## Phase 4: User Story 4 - Preguntas de vecinos (P1)

- [x] T014 [US4] Claves `panel.casos.kpi.*`, `.filtro.*`, `.idioma.*`, `.vaciaFiltro` en es y en
  (FR-020)
- [x] T015 [US4] Prueba `apps/web/src/panel/Preguntas.test.tsx` (FR-013 a FR-018): KPI, filtros con
  conteo, urgentes primero, un chip, etiqueta de idioma, rol de solo totales
- [x] T016 [US4] KPI, filtros y filas en `Preguntas.tsx` (FR-016: rejilla con «Abrir» a la
  derecha, apilada en el teléfono); estilos en `administracion.css`
- [x] T017 [US4] Franja demo con `<Aviso tono="demo">` en `Panel.tsx` (FR-019)

## Phase 5: User Story 3 - Navegación del panel (P2)

- [x] T018 [US3] Claves `panel.seccion.*` y `panel.configuracion.sub.*` en es y en (FR-020)
- [x] T019 [US3] Fila de secciones y subnavegación de Configuración en `Panel.tsx` con
  `gruposPanel` (FR-010, FR-011)
- [x] T020 [US3] Ajustar las e2e del panel que usan píldoras (C-2) y crear
  `tests/e2e/panel-navegacion.spec.ts` (FR-010, FR-011, SC-003)

## Phase 6: User Story 2 - Mapa en dos columnas (P2)

- [x] T021 [US2] Prueba `apps/web/src/mapa/ControlSinConexion.test.tsx` (FR-006): cuatro estados
  dentro de la barra
- [x] T022 [US2] Barra de una línea en `ControlSinConexion.tsx` (D-184)
- [x] T023 [US2] `AtribucionMapa.tsx` (D-186) y prueba de su nombre accesible (FR-008)
- [x] T024 [US2] Dos columnas y lienzo fijo en `mapa.css` (D-185, FR-007)
- [x] T025 [US2] Ampliar `tests/e2e/mapa-vistas.spec.ts` a 1280 y 360 px (FR-007, SC-002)

## Phase 7: Polish

- [x] T026 [P] axe en `/mapa` y «Preguntas de vecinos» (SC-005) en `panel-a11y.spec.ts`
- [x] T027 [P] Verificar FR-021 y SC-006 con el diff contra `main`
- [x] T028 [P] Fila en `docs/build-log.md`
- [ ] T029 `pnpm lint`, `pnpm typecheck`, `pnpm test` y `pnpm test:e2e` en verde

## Dependencies & Execution Order

- Phase 1 → Phase 2 → (US1 ∥ US4) → US3 → US2 → Polish.
- US1 toca `mapa/`; US4 y US3 tocan `panel/`: pueden ir en paralelo entre sí. US2 vuelve a
  `Mapa.tsx` y va después de US1.

## Notas de relevo

Codex retomó el trabajo parcial y completó T001 a T028. Las pruebas y funciones de T003 a T008
ya coexistían al reanudar la sesión. No se verificó su fallo inicial. T029 queda pendiente de
las suites completas. Véase el registro de compilación de la 013.

- [ ] Revisar en preview el mapa a 360 y 1280 px, el permiso de ubicación, el enlace
      `?punto=`, la copia sin conexión y los créditos desplegables.
- [ ] Revisar en preview el panel por rol, la franja demo, el foco con teclado, las filas de
      preguntas en ambos idiomas y el reflujo con texto al 200 %.
