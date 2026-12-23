---
description: "Lista de tareas del mapa real de cada municipalidad"
---

# Tasks: Mapa real de cada municipalidad

**Input**: Documentos de diseño en `specs/015-onboarding-mapa-municipalidad/`

**Prerequisites**: [plan.md](./plan.md) (D-201 a D-210, choques C-1 a C-4, P-2 y P-3 aprobadas),
[spec.md](./spec.md). La 011 y la 013 unidas a `main` antes de las fases 4 y 5.

**Tests**: la validación de la ruta y los permisos de operación son críticos (principio VIII): sus
pruebas van primero y deben fallar. Cada FR-001 a FR-020 y SC-001 a SC-006 tiene al menos una
prueba o verificación con su ID en el nombre.

**Reglas**: sin `cd` en cadenas con `&&`; cerrar cada fase con `pnpm lint`, `pnpm typecheck` y
`pnpm test` en verde (y `pnpm test:db` en las fases con SQL). `scripts/generar-mapa-zona.sh` se
edita y se prueba solo con un `pmtiles` falso; no se corre contra la fuente remota. Nunca se
agrega un `.pmtiles` a Git.

## Format: `[ID] [P?] [Story] Description`

---

## Phase 1: Setup

- [x] T001 [P] Agregar `"mapas:validar": "tsx tools/mapas/validar-extracto.ts"` en `package.json`
  (D-209)
- [x] T002 [P] Claves nuevas en `apps/web/src/i18n/es.ts` y `en.ts`: `operacion.mapa.*` (título,
  estado, sugerido, sin sugerencia, comando, copiar, ruta, vincular, quitar, aviso de cambio de
  archivo, errores `ruta`, `bbox`, `no_encontrado`) y `mapa.sinConexion.versionNueva` (FR-020)

## Phase 2: Foundational (bloquea US1 a US3)

- [x] T003 Prueba `tests/db/municipalidades_mapa.test.sql` (FR-001, FR-002, FR-003, SC-003):
  columnas nulas y `mapa_version = 0` por defecto; tabla de rutas inválidas (`https://…`, `//h/…`,
  `/mapas/../x.pmtiles`, `/mapas/A.pmtiles`, `/otra/x.pmtiles`, `/mapas/x.pmtiles?v=1`) rechazadas;
  `bbox` con 3 valores, fuera de rango, invertido o `NaN` rechazado; «todo o nada»; `anon` y
  `authenticated` no escriben; ninguna función `SECURITY DEFINER` nueva. Debe fallar
- [x] T004 Migración `migrations/20261221001700_municipalidades_mapa.sql` (D-201) hasta pasar T003.
  Se ajustó el orden para que vaya después de la migración de casos de 016-B ya presente en `main`.
- [x] T005 [P] Prueba `packages/domain/src/mapa-zona.test.ts` (FR-002, FR-007, FR-009, FR-014,
  SC-003, SC-004): misma tabla de rutas que T003; `validarBbox`; `bboxSugerido` con una y varias
  áreas, `MultiPolygon` y margen de 1000 m; `elegirZona` por id, por centro, superposición (gana la
  menor) y sin zona. Debe fallar
- [x] T006 `packages/domain/src/mapa-zona.ts` (D-202) hasta pasar T005; exportarlo en el índice del
  dominio
- [x] T007 Ampliar las pruebas de contrato `packages/adapters-local/src/operacion.contrato.ts` y
  `packages/adapters-aws/src/operacion.contrato.test.ts` (FR-006): vincular sube la versión, cambiar
  la sube otra vez, quitar deja ruta, `bbox` y bytes nulos y sube la versión; `zonasMapa()` lista
  solo las vinculadas; `areasDeObras` solo `activa` y `terminada`
- [x] T008 Tipos y métodos en `packages/ports/src/index.ts` e implementaciones en
  `packages/adapters-local/src/postgrest.ts` y `packages/adapters-aws/src/backend.ts` (D-203) hasta
  pasar T007

## Phase 3: User Story 1 - Vincular el mapa de una municipalidad (P1) 🎯 MVP

**Independent Test**: municipalidad con dos obras con área y un `.pmtiles` de prueba → `bbox`
sugerido, vincular, versión 1 y auditoría `municipalidad.mapa_vinculado`.

- [x] T009 [US1] Prueba `server/src/rutas/v1/operacion.mapa.test.ts` (FR-006, FR-007): sin sesión
  401; con sesión de panel municipal 403/404 como el resto de operación; `GET` con sugerido; `PUT`
  válido 200 con versión; 422 con puntero `/pmtilesUrl`, `/bbox` y `/bytes`; campo extra 422; `DELETE`
  204; 404 con id inválido; dos auditorías por acción. **Primero** (permisos). Debe fallar
- [x] T010 [US1] Rutas `GET`, `PUT` y `DELETE /municipalidades/:municipalidadId/mapa` en
  `server/src/rutas/v1/operacion.ts` (D-204) hasta pasar T009
- [x] T011 [P] [US1] Prueba `apps/web/src/operacion/MapaZona.test.tsx` (FR-008, FR-009, FR-010,
  FR-020): sin mapa y con mapa; sugerido editable; sin sugerencia; comando con el `bbox`; `HEAD` 404
  muestra el error y no envía; `HEAD` 200 usa `Content-Length`; textos en es y en. Debe fallar
- [x] T012 [US1] `apps/web/src/operacion/MapaZona.tsx` y montaje en `Ficha.tsx` (D-205) hasta pasar
  T011
- [x] T013 [P] [US1] Prueba `tools/mapas/validar-extracto.test.ts` (FR-012): metadatos completos
  pasan; sin cada una de las 6 capas o sin `kind` o `name` falla con un mensaje que nombra lo que
  falta. Debe fallar
- [x] T014 [US1] `tools/mapas/validar-extracto.ts` (D-209) hasta pasar T013
- [x] T015 [US1] Prueba `tests/despliegue/generar-mapa-zona.test.ts` (FR-011, FR-012, FR-013) con un
  `pmtiles` falso en el `PATH`: sin `--bbox` o con nombre inválido sale con 1; no escribe fuera de
  `apps/web/public/mapas/`; pasa `--maxzoom=15`; con validación fallida borra el archivo; con un
  archivo no ignorado por Git termina con error; no llama a `git add` ni `git commit`; imprime ruta,
  bytes y `bbox`. Debe fallar
- [x] T016 [US1] `scripts/generar-mapa-zona.sh` (D-209) hasta pasar T015. Solo editar y probar
- [x] T017 [US1] E2E `tests/e2e/operacion-mapa.spec.ts` (FR-008, FR-010, SC-001, SC-002): vincular y
  quitar con un `.pmtiles` de prueba en `apps/web/public/mapas/` creado por la prueba y borrado al
  final; ningún pedido a otro origen; axe sin violaciones serias

## Phase 4: User Story 2 - Ver el mapa real de mi municipalidad (P1)

**Independent Test**: dos municipalidades, una con mapa y otra sin él → cada punto pide su
`.pmtiles` o el del respaldo; ningún otro origen.

- [x] T018 [P] [US2] Prueba `server/src/rutas/v1/mapa.zonas.test.ts` (FR-004, FR-005): solo
  municipalidades con mapa; exactamente `municipalidadId`, `nombre`, `pmtilesUrl`, `bbox`, `bytes`,
  `version`; `Cache-Control: public, max-age=300`. Debe fallar
- [x] T019 [US2] `.get('/zonas')` en `crearRutasMapa` de `server/src/rutas/v1/puntos.ts` (D-204)
  hasta pasar T018
- [x] T020 [P] [US2] Pruebas `apps/web/src/mapa/zonas.test.ts` y `useZonaMapa.test.ts` (FR-014,
  FR-015, FR-016): rutas inválidas de la respuesta descartadas; elección por `municipalidadId` y por
  centro; error de red o JSON inválido → `configMapa()`; la `ConfigMapa` devuelta lleva
  `copia.clave`. Debe fallar
- [x] T021 [US2] `apps/web/src/mapa/zonas.ts`, `useZonaMapa.ts` y el campo `copia` de `ConfigMapa`
  en `zona.ts` (D-206) hasta pasar T020; `useFuenteMapa` lee `cfg.copia?.clave` sin cambiar su
  firma (C-1)
- [x] T022 [US2] Usar `useZonaMapa` en `apps/web/src/mapa/Mapa.tsx`, en `Llegada`
  (`apps/web/src/punto/PantallaPunto.tsx`, con `municipalidadId` del punto) y en
  `apps/web/src/propuesta/Proponer.tsx` si ya monta `MinimapaPMTiles` (FR-015, FR-016): si la
  cabecera del `.pmtiles` de la zona no se puede leer, volver al respaldo
- [x] T023 [US2] E2E `tests/e2e/mapa-zonas.spec.ts` (FR-014, FR-015, FR-016, FR-019, SC-002,
  SC-004): rutas pedidas por cada punto, `/mapa/zonas` respondiendo 500, archivo de zona 404,
  `page.on('request')` falla con otro origen

## Phase 5: User Story 3 - Guardar sin conexión el mapa de mi municipalidad (P2)

**Independent Test**: copia de la zona A versión 1, sube a 2 → aviso; sin red se dibuja la 1; la 1
se borra solo cuando la 2 quedó completa.

- [x] T024 [US3] Ampliar `apps/web/src/mapa/sin-conexion/almacen.test.ts` y `descarga.test.ts`
  (FR-017, FR-018, SC-005), con OPFS e IndexedDB dobles: clave por zona; sin clave usa `actual`;
  `listar()` devuelve los metadatos con `bbox`; la versión vieja se borra solo después del cierre
  correcto de la nueva; una descarga cortada no la toca (C-3). Debe fallar
- [x] T025 [US3] `almacen.ts` y `descarga.ts` con claves (D-207) hasta pasar T024
- [x] T026 [P] [US3] Ampliar `apps/web/src/mapa/ControlSinConexion.test.tsx` (FR-018): con
  `versionNueva` muestra el aviso y la acción de actualizar, en es y en. Debe fallar
- [x] T027 [US3] `versionNueva` en `ControlSinConexion.tsx` sobre el marcado de la 013 (D-208, C-2)
  y cálculo en `Mapa.tsx` (versión de `/mapa/zonas` mayor que la guardada); elección sin red con
  `listar()` en `useZonaMapa`
- [x] T028 [US3] Ampliar `tests/e2e/sin-conexion.spec.ts` (FR-017, FR-018, SC-005): copia de zona,
  red cortada, mapa dibujado; versión nueva con aviso

## Phase 6: Polish

- [x] T029 [P] `tools/mapas/sin-pmtiles.test.ts` (SC-006, FR-013): el único `.pmtiles` versionado es
  `apps/web/public/mapas/demostracion.pmtiles` (D-210)
- [x] T030 [P] `docs/mapas.md`: zonas por municipalidad, sección de `/operacion`, uso del script,
  que correrlo contra la fuente remota de Protomaps es un paso manual del operador (P-2) y Fase 2
  (worker remoto, bucket o CDN aparte)
- [x] T031 [P] Fila en `docs/build-log.md` con la fecha, lo hecho y las pruebas, y filas en «Uso del
  skill aws-amplify»
- [x] T032 Verificar FR-019: ninguna URL absoluta nueva en `apps/web/src`
  (`sin-servicios-externos.test.ts` en verde) y, si la 014 ya está unida, `pnpm csp:verificar` sin
  orígenes nuevos
- [ ] T033 `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm test:db` y `pnpm test:e2e` en verde

## Dependencies & Execution Order

- Phase 1 → Phase 2 (T003 → T004; T005 → T006; T007 → T008) → US1 → US2 → US3 → Polish.
- US1 solo depende de la Phase 2. US2 necesita la 011 unida (`useFuenteMapa`). US3 necesita la 013
  unida (marcado de `ControlSinConexion`).
- T011, T013, T018, T020 y T026 pueden escribirse en paralelo con las tareas de su fase.
- MVP: Phases 1–4 (vincular y ver). US3 puede ir en un PR aparte.

## Notas de relevo

- 015-b completó T002 y T020 a T028. Las verificaciones locales figuran en `docs/build-log.md`.
- T033 queda abierta para las suites completas en CI.
- [ ] En `preview`, revisar las zonas y el respaldo en el mapa, llegada y propuesta. Comprobar
  la barra compacta en ambos idiomas, recargar sin red y actualizar una copia de versión anterior.
- [ ] En `preview`, confirmar la migración `20261221001700_municipalidades_mapa.sql` después de
  016-B, comprobar el archivo de mismo origen y probar la ficha con un operador con doble factor.
  Verificar sugerencia, versión, las dos auditorías y la lista pública al vincular, cambiar y quitar.
  La extracción remota es manual.
