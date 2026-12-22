---
description: "Lista de tareas de la política de seguridad del HTML en producción"
---

# Tasks: Política de seguridad del HTML en producción

**Input**: Documentos de diseño en `specs/014-csp-html-produccion/`

**Prerequisites**: [plan.md](./plan.md) (D-191 a D-197; D-196 pendiente de Marco),
[spec.md](./spec.md).

**Tests**: es seguridad (principio VIII): la prueba de la función de política y la instantánea de
`cabecerasMarco` van primero y deben fallar (la primera) o fijar lo de hoy (la segunda). Cada
FR-001 a FR-018 y SC-001 a SC-005 tiene al menos una prueba o verificación con su ID; SC-004 la hace
Marco en `preview`.

**Reglas**: sin `cd` en cadenas con `&&`; cerrar cada fase con `pnpm lint`, `pnpm typecheck` y
`pnpm test` en verde; `scripts/desplegar-preview.sh` se edita y se prueba, nunca se ejecuta.

## Format: `[ID] [P?] [Story] Description`

---

## Phase 1: Foundational (bloquea todo)

- [x] T001 Prueba `server/src/app.csp.test.ts` con la instantánea de las cabeceras actuales de
  `/insertar/obras/{cui}` (FR-009, SC-003). Debe pasar ya, antes de cualquier cambio
- [x] T002 Prueba `packages/domain/src/seguridad/politica.test.ts` (FR-001, FR-002, FR-003, FR-006,
  FR-007, FR-018): directivas exactas; `cspMeta` sin `frame-ancestors` y `cspCabecera` con
  `frame-ancestors 'none'`; `validarOrigen` acepta `https://…`, `http://localhost:8333` y
  `http://minio:9000`, y rechaza `http://` a un dominio público, rutas y comodines. Debe fallar
- [x] T003 `politicaSeguridad` y `validarOrigen` en `packages/domain/src/seguridad/politica.ts`
  (D-191), exportadas desde el índice del dominio, hasta pasar T002

## Phase 2: User Story 1 - El HTML de producción trae su política (P1) 🎯 MVP

- [x] T004 [US1] Prueba `apps/web/vite.csp.test.ts` (FR-004, FR-006, FR-012, FR-017, FR-018): con
  `OBRAVECINA_CSP_ORIGENES` vacía el build termina bien con un aviso y la política solo con
  `'self'`; con un origen local compatible con S3 también; con un origen inválido falla; la meta
  nunca lleva `frame-ancestors`. Debe fallar
- [x] T005 [US1] Plugin `obravecina:csp-meta` y `cabecerasApp`/`preview.headers` desde la función
  en `apps/web/vite.config.ts` (D-192) hasta pasar T004
- [x] T006 [US1] `tools/web/csp.ts` + prueba + script `csp:verificar` en `package.json` + paso en
  `.github/workflows/ci.yml` después del build de la web (FR-013)
- [x] T007 [US1] Revisar el `dist/index.html` y los CSS: sin `<style>` ni `style=` en el HTML (D-197)
- [x] T008 [US1] Proyecto `produccion` en `playwright.config.ts` (build + `vite preview` con `/api`
  al servidor local) y `tests/e2e/csp-produccion.spec.ts` (FR-010, FR-011, SC-001, SC-002)
- [ ] T009 [US1] Correr `rendimiento-difuminado.spec.ts` en el proyecto `produccion` (SC-005)
  _Pendiente: la prueba importa `/src/difuminado/cliente.ts`, que solo existe en el servidor de
  desarrollo. Sigue en `chromium-movil`; la captura con difuminado bajo la política de producción la
  cubre `csp-produccion.spec.ts`. Medir el tiempo en el build pide otra forma de cargar el cliente._

## Phase 3: User Story 2 - Cabeceras desde el service worker (P1)

- [x] T010 [US2] Prueba `apps/web/src/sw.cabeceras.test.ts` (FR-005, FR-009, FR-018): agrega las
  cabeceras (con `frame-ancestors 'none'`) a las navegaciones de la app; para `/insertar/obras/{cui}`
  no responde ni cambia ninguna cabecera (D-198). Debe fallar
- [x] T011 [US2] Manejador de navegación con cabeceras en `apps/web/src/sw.ts` (D-193, D-198) hasta
  pasar T010
- [x] T012 [US2] `tests/e2e/csp-service-worker.spec.ts` (FR-005, FR-009): segunda navegación con
  cabeceras, `crossOriginIsolated` en Chromium, y `/insertar/obras/{cui}` con el service worker
  activo conserva exactamente `cabecerasMarco` (`frame-ancestors *`, sin COOP ni COEP)

## Phase 4: User Story 3 - Cabeceras desde Hono (P1)

- [x] T013 [US3] Casos de `/mapa` y `/obras/{cui}` en `server/src/app.csp.test.ts` (FR-008). Deben
  fallar
- [x] T014 [US3] `cabecerasHtml` en `conFallbackSpa` (`server/src/app.ts`) y su armado en
  `server/src/main.ts` con los orígenes de fotos de la configuración (D-194)
- [x] T015 [US3] `pnpm --filter @obravecina/server build` + `bash tests/despliegue/humo-servidor.sh`
  en verde

## Phase 5: Despliegue y documentación

> T016 y T017 van en el **PR de implementación de la 014**, no en la rama de documentación
> (decisión de Marco del 2026-12-21).

- [x] T016 Ampliar `tests/despliegue/desplegar-preview.test.ts` (D-195, FR-016): si no se resuelve
  el origen de S3, el script termina con un error explícito y código distinto de 0 **antes** del
  build y del `deploy`; con el origen resuelto, lo exporta en `OBRAVECINA_CSP_ORIGENES`. Debe fallar
- [x] T017 Editar `scripts/desplegar-preview.sh` para resolver, validar y exportar
  `OBRAVECINA_CSP_ORIGENES` antes del build, sin fallar en silencio (FR-016). Se edita y se prueba;
  no se ejecuta (solo Marco lo corre)
- [x] T018 [P] Sección «Política de seguridad del HTML» en `docs/despliegue-aws.md` (FR-014): las tres
  capas; que la meta no admite `frame-ancestors` (lo emiten Hono y el service worker); el parche del
  manifiesto de `desplegar-preview.sh` en el que se apoya la 014 (D-196, opción «a») y lo que pasaría
  con el build en la nube; la variable en `preview`, CI, local y Docker; el riesgo de la primera
  visita a `/`; la verificación con `curl -sI` y la meta
- [x] T019 [P] Fila en `docs/build-log.md` con los archivos del skill `aws-amplify` consultados

## Phase 6: Polish

- [x] T020 [P] Verificar FR-015: el diff no toca `migrations/` ni el contrato
  `server/src/contrato/openapi.v1.json`
- [x] T021 `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm test:e2e` y los pasos del CI en verde
- [x] T022 Para Marco: verificar SC-004 en `preview` y anotarlo en el build-log
- [x] T023 Para Marco, en `preview` (D-196): comprobar con `curl -sI <url>/` si `/` recibe la CSP
  como cabecera HTTP desde Hono (pasa por el cómputo) o si sale del `index.html` estático y depende
  solo de la meta y del service worker; anotar el resultado en el build-log y, si es lo segundo,
  confirmar que el «Riesgo aceptado» del plan sigue valiendo

## Dependencies & Execution Order

- T001 primero (fija lo de hoy). T002 → T003 bloquean US1 a US3.
- US1 → US2 (el SW reúsa la política que arma el build) ∥ US3 → Fase 5 → Polish.
- US3 es la capa que más cubre en el despliegue real (primera visita de las rutas de la SPA); si el
  tiempo aprieta, el orden mínimo es Fase 1 → US3 → US1 → US2.
- D-196 quedó decidido en la opción (a). La opción (b) (`--route` en `deploy.build`) solo se
  retoma si vuelve el build en la nube.
