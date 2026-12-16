---
description: "Lista de tareas de la captura guiada"
---

# Tasks: Captura guiada

**Input**: Documentos de diseño en `specs/001-captura-guiada/`

**Prerequisites**: [plan.md](./plan.md), [spec.md](./spec.md), [research.md](./research.md),
[data-model.md](./data-model.md), [contracts/](./contracts/), [quickstart.md](./quickstart.md)

**Tests**: Se piden de forma explícita: pruebas primero en lo crítico (principio VIII) y cada
FR-### con al menos una prueba que lleve su ID en el nombre. Las tareas de prueba van antes de
su implementación y deben **fallar** antes de implementar.

**Organization**: Tareas agrupadas por historia, para implementarlas y probarlas por separado.

## Format: `[ID] [P?] [Story] Descripción`

- **[P]**: puede correr en paralelo (archivos distintos, sin dependencias pendientes).
- **[Story]**: historia de la especificación (US1, US2, US3).
- Las rutas siguen la estructura de [plan.md](./plan.md).

## Reglas para quien implemente

- Trabajo solo local: ninguna tarea crea la app de Amplify, conecta integraciones, despliega,
  promueve ni borra datos (principio XII). Esas acciones las hace Marco (plan.md,
  "Prerrequisitos fuera del código").
- Ningún texto fijo en `apps/web`: todo va a `apps/web/src/i18n/es.ts` y `en.ts` (principio IX).
- Ningún SDK de nube fuera de `packages/adapters-*` (principio VI).
- Ningún número de comportamiento fijo en el código: se lee del catálogo de parámetros por su
  clave (principio XIII, research.md D-17). Las pruebas usan los valores por defecto del
  catálogo, no literales.
- Antes de cada PR: `pnpm lint`, `pnpm typecheck` y `pnpm test`.

---

## Phase 1: Setup (infraestructura compartida)

**Purpose**: Preparar el monorepo para el backend de Amplify, las pruebas y el cron.

- [x] T001 Crear `amplify.jsonc` en la raíz con `name`, `deploy.install` (`corepack enable && pnpm install --frozen-lockfile`), `deploy.build` con `@aws-amplifygen3/adapter-nodejs build --entrypoint server/dist/main.js --route /api --static-dir apps/web/dist` y `spa_fallback: "/index.html"` según research.md D-01, sin `backend.auth` todavía.
- [x] T002 Agregar a `server/package.json` el script `build` que compila `server/src` a `server/dist` (esbuild o tsc) y la dependencia `@aws-amplifygen3/adapter-nodejs` como devDependency.
- [x] T003 [P] Crear la carpeta `migrations/` con un `README.md` que explique la regla de research.md D-03 (un archivo por cambio, nunca editar uno aplicado, grants, RLS y políticas con `(select auth.uid())`).
- [x] T004 [P] Agregar `fast-check` y `@playwright/test` como devDependencies en `package.json` de la raíz, y los scripts `test:e2e` (Playwright) y `test:db` (pgTAP) según research.md D-14.
- [x] T005 [P] Crear `playwright.config.ts` en la raíz con Chromium móvil, cámara falsa (`--use-fake-device-for-media-stream` con un archivo `tests/e2e/recursos/punto-demo.y4m`), geolocalización emulada y `@axe-core/playwright`.
- [x] T006 [P] Crear `platform/docker/compose.yaml` con PostgreSQL 17, PostgREST y SeaweedFS (servicio `almacen`, que reemplaza a MinIO) para pruebas y desarrollo sin nube (research.md D-05 y D-19, ADR 0012).
- [x] T007 [P] Crear `tests/db/README.md` y `tests/db/ejecutar.sh`: levanta el PostgreSQL de T006, aplica `platform/docker/auth.sql` (esquema `auth` con `auth.uid()` que lee el `sub` de `request.jwt.claims`, el mismo que usa Docker según research.md D-18) y crea los roles `anon`, `authenticated` y `service_role`, aplica `migrations/` en orden y corre pgTAP (research.md D-14).
- [x] T008 [P] Crear `.github/workflows/cron.yml` según el ADR 0009: `on: schedule` cada 6 horas y `workflow_dispatch`, `permissions: {}`, `timeout-minutes: 5`, acciones fijadas por SHA y un `curl` `POST` a `/api/cron` con el encabezado `X-Cron-Secret: ${{ secrets.CRON_SECRET }}`.
- [x] T009 Agregar al job "Lint, tipos y pruebas" de `.github/workflows/ci.yml` un paso que corre `pnpm test:db` con el compose de T006.

---

## Phase 2: Foundational (requisitos que bloquean todas las historias)

**⚠️ CRITICAL**: Ninguna historia empieza antes de terminar esta fase.

### Pruebas primero (deben fallar)

- [x] T010 [P] Pruebas de propiedades de geometría en `packages/domain/src/geo.test.ts`: haversine simétrica y no negativa, `dentroDelRadio` con margen por precisión (casos dentro, fuera e impreciso), rumbo entre dos puntos y diferencia de ángulos en [0, 180]. Nombrar los casos con `FR-003` (research.md D-06).
- [x] T011 [P] Pruebas en `packages/domain/src/identificador-rotativo.test.ts` con el nombre `FR-017`: el mismo token, ámbito y periodo dan el mismo id; periodos distintos dan ids sin relación; el id nunca contiene el token (research.md D-07).
- [x] T012 [P] Prueba pgTAP en `tests/db/claves_rotativas.test.sql`: `anon` y `authenticated` no pueden leer `claves_rotativas` (data-model.md `claves_rotativas`).
- [x] T013 [P] Prueba de Hono en `server/src/middleware/sin-registro-de-cuerpo.test.ts` con el nombre `FR-004`: el cuerpo de las rutas marcadas nunca llega al registrador.
- [x] T068 [P] Pruebas del catálogo de parámetros (principio XIII, research.md D-17) en `packages/domain/src/configuracion/catalogo.test.ts`, `tests/parametros/inventario.test.ts` (comparación con la 009), `apps/web/src/i18n/parametros.test.ts` (textos es/en) y `tests/db/parametros_defecto.test.sql`: cada clave de 001 a 003 tiene tipo, unidad, defecto dentro de su rango, nivel, sentido de privacidad y textos es/en, igual que el inventario de la especificación 009; `valorVigente` devuelve el defecto si no hay otros niveles; un valor fuera de rango o en contra del sentido de privacidad se rechaza; `parametro_vigente` en SQL devuelve lo mismo que `valorVigente`.
- [x] T070 [P] Pruebas del contenedor en `server/src/contenedor.test.ts` (research.md D-05): sin variables usa `local` en todos los puertos; `OBRAVECINA_NUBE=aws` con `OBRAVECINA_IA=vertex` da datos `amplify`, archivos `s3`, identidad `amplify` e IA `vertex`; un valor desconocido no arranca; `OBRAVECINA_IDENTIDAD=better-auth` con `OBRAVECINA_DATOS=amplify` no arranca; si falta una variable que el adaptador exige, el error la nombra sin mostrar ningún valor.
- [x] T014 [P] Prueba de Hono en `server/src/rutas/cron.test.ts`: sin `X-Cron-Secret`, o con uno incorrecto, responde 401; dos llamadas en la misma ventana no repiten trabajo; existe un límite de uso (ADR 0009, research.md D-11).

### Implementación

- [x] T015 [P] Implementar `packages/domain/src/geo.ts` (haversine, `dentroDelRadio` con margen, rumbo y diferencia de ángulos) hasta que pase T010.
- [x] T016 [P] Implementar `packages/domain/src/identificador-rotativo.ts` (HMAC-SHA256 con la API Web Crypto, sin SDK de nube) hasta que pase T011.
- [x] T017 Ampliar `packages/ports/src/index.ts` con `RepositorioPuntos`, `RepositorioCapturas`, `AlmacenFotos` (POST firmado y lectura), `ProveedorClaves`, `Reloj` y `Notificador`; renombrar `ProveedorIA` a `LlmProvider`, que solo transporta (`completar(PedidoLlm): Promise<RespuestaLlm>` y `ErrorLlm`, research.md D-10), según research.md D-05, D-10 y D-12, y actualizar quien lo use.
- [x] T018 Crear la batería de contrato por puerto en `tests/contrato/puertos.ts` (una función por puerto que recibe una fábrica de adaptador) para correrla contra cada adaptador (research.md D-14).
- [x] T019 [P] Implementar los adaptadores en memoria de los puertos de T017 en `packages/adapters-local/src/memoria.ts` y conectarlos a la batería de T018 en `packages/adapters-local/src/memoria.test.ts`.
- [x] T020 Migración `migrations/20261215093704_base_municipalidades_obras.sql`: tablas `municipalidades` y `obras` con los campos de data-model.md `municipalidades` (`id`, `nombre`, `es_demostracion`) y `obras` (`id`, `municipalidad_id`, `cui`, `nombre`, `area`, `estado`), con grants, RLS activado y políticas de solo lectura de lo público para `anon`.
- [x] T021 Migración `migrations/20261215180623_puntos_foto.sql`: tabla `puntos_foto` con los campos y reglas de data-model.md `puntos_foto` (`codigo`, `nombre_publico`, `lat`, `lng`, `radio_m`, `rumbo_ref`, `inclinacion_ref`, `estado`, `foto_referencia_id`), con checks de rango, grants y RLS, y la vista `v_puntos_publicos` de data-model.md.
- [x] T022 Migración `migrations/20261215180631_claves_rotativas.sql`: tabla de data-model.md `claves_rotativas` (`ambito`, `periodo`, `clave`, `borrar_despues_de`), sin políticas para `anon` ni `authenticated`, hasta que pase T012.
- [x] T023 Migración de semillas `migrations/20261215180635_semillas_demostracion.sql`: una municipalidad de demostración, una obra y tres puntos (con foto de referencia, sin foto y uno inactivo) para quickstart.md, solo con datos inventados (principio X). El punto `K7MPQ2RX` recibe su foto de referencia con T043, cuando exista `fotos`.
- [x] T024 Rehacer `server/src/app.ts` con `basePath('/api')`, cabeceras de seguridad (CSP con `connect-src` del backend, HSTS, X-Frame-Options), respuestas de error en formato `Problema` (RFC 9457) y la ruta `/api/salud`; actualizar `server/src/app.test.ts`.
- [x] T072 [P] Ampliar la lista `sdkDeNube` de `eslint.config.js` con `ai`, `@ai-sdk/*` y `better-auth`, para que solo `packages/adapters-*` los importe (research.md D-05 y D-10).
- [x] T025 Crear `server/src/contenedor.ts`, que elige un adaptador por puerto: `OBRAVECINA_NUBE` (`aws | gcp | local`, `local` por defecto en desarrollo) da el valor de todos, y `OBRAVECINA_DATOS`, `OBRAVECINA_ARCHIVOS`, `OBRAVECINA_IA`, `OBRAVECINA_IDENTIDAD` y `OBRAVECINA_CORREO` lo cambian por puerto; valida la combinación al arrancar (research.md D-05), hasta que pase T070.
- [x] T069 Implementar `packages/domain/src/configuracion/` (catálogo con las claves de 001 a 003, más `ia.modelo_bedrock`, `ia.modelo_vertex` e `ia.tiempo_max_s` para la fase 6, según el inventario de la especificación 009, `valorVigente`), el generador `tools/parametros/generar-migracion.ts` y la migración `migrations/20261215093700_parametros.sql` (`parametros_defecto` y la función `parametro_vigente`, de solo lectura y sin `SECURITY DEFINER`), hasta que pase T068. Las tareas siguientes leen sus números de aquí.
- [x] T026 Implementar `server/src/middleware/sin-registro-de-cuerpo.ts` hasta que pase T013.
- [x] T027 Implementar `server/src/rutas/cron.ts` con el secreto comparado en tiempo constante, idempotencia por ventana y límite de uso, con una primera tarea que borra `claves_rotativas` vencidas, hasta que pase T014. El registro de llamadas y reservas vive en `migrations/20261215181501_registro_cron.sql` (`cron_llamadas`, `cron_tareas`, solo `service_role`) detrás del puerto `RegistroCron`, con su batería de T018; la ventana y el límite salen de `cron.intervalo_horas` y `cron.llamadas_max_ventana` (`migrations/20261215181444_parametros_cron.sql`). **Ruta lista, sin montar:** `crearApp` solo la monta si recibe sus opciones, y eso lo hace T078.
- [x] T028 [P] Implementar en `packages/adapters-aws/src/backend.ts` los repositorios de T017 con `@aws-amplifygen3/backend-client-js` como `service_role` (`awsCredentialsProvider`), y en `packages/adapters-aws/src/fotos.ts` el `AlmacenFotos` con `@aws-sdk/s3-presigned-post`, usando `BUCKET_NAME` y `BUCKET_REGION` (research.md D-04 y D-08). Sin conectarlos a ninguna cuenta.
- [x] T029 [P] Implementar `AlmacenFotos` en `packages/adapters-local/src/seaweedfs.ts` contra el compose de T006 y correr su batería de T018 en `packages/adapters-local/src/docker.test.ts`, con `pnpm test:docker` en el CI (research.md D-05).
- [x] T078 Montar `POST /api/cron` en `server/src/main.ts` con el contenedor de T025 (`registroCron`, `proveedorClaves` y `reloj`) y `CRON_SECRET`, con la tarea `claves_vencidas` de T027. Sin `CRON_SECRET` la ruta no se monta y el servidor lo avisa al arrancar, sin mostrar valores. Va **antes de definir la variable `OBRAVECINA_URL` del repositorio**: si el workflow llama sin la ruta montada, cada corrida falla con 404. Agregar la prueba en `server/src/app.test.ts` y los pasos para Marco en `platform/aws/README.md`: guardar el secreto del cron en el entorno y en GitHub Secrets, y elegir la nube `aws` con la variable `OBRAVECINA_NUBE`. La lógica vive en `server/src/arranque.ts`: si falta una variable de la nube, avisa con su nombre y no monta `/api/v1` ni `/api/cron`, pero el servidor sigue sirviendo la PWA y `/api/salud`.
- [x] T077 Implementar los repositorios y `ProveedorClaves` en `packages/adapters-local/src/postgrest.ts` contra el PostgREST de T006 y sumar sus baterías de T018 a `packages/adapters-local/src/docker.test.ts`. Va después de T043 (la batería de capturas necesita la tabla) y no bloquea la historia 1.
- [x] T030 [P] Crear `apps/web/src/dispositivo/token.ts`: genera una vez el `tokenDispositivo` de 256 bits en base64url y lo guarda en IndexedDB (data-model.md, teléfono, almacén `dispositivo`), con su prueba en `apps/web/src/dispositivo/token.test.ts`.
- [x] T031 [P] Configurar `apps/web/vite.config.ts` (vite-plugin-pwa) con precarga del armazón, `StaleWhileRevalidate` para `/api/v1/puntos/*` y siluetas, y el registro del service worker (research.md D-24).

**Checkpoint**: Base lista; las historias pueden empezar.

---

## Phase 3: User Story 1 - Tomar la foto guiada desde el QR del punto (Priority: P1) 🎯 MVP

**Goal**: Desde el QR, sin cuenta, el vecino toma una foto alineada que queda lista para el
difuminado (002), con el aviso de seguridad, el aviso de privacidad, el límite diario y la cola
sin conexión.

**Independent Test**: Con el punto de demostración y su QR, se escanea dentro del radio, se
sigue la guía y se obtiene una foto alineada sin iniciar sesión (quickstart.md, escenarios 1, 2,
3, 5, 6, 7 y 8).

### Tests for User Story 1 ⚠️ (escribir primero; deben fallar)

- [x] T032 [P] [US1] Prueba de contrato de `GET /v1/puntos/{codigo}`, `POST /v1/capturas/disponibilidad`, `POST /v1/capturas` y `POST /v1/capturas/{id}/confirmar` contra `contracts/captura.openapi.yaml` en `tests/contrato/captura.api.test.ts` (validación de esquema de pedidos y respuestas).
- [x] T033 [P] [US1] Prueba pgTAP en `tests/db/capturas.test.sql` con los nombres `FR-004` y `FR-017`: `capturas` no tiene columnas de ubicación del vecino; la unicidad de data-model.md `capturas` (punto, `id_anonimo_dia`, día en Lima) rechaza una segunda fila; `anon` no inserta.
- [x] T034 [P] [US1] Pruebas de ruta en `server/src/rutas/v1/capturas.test.ts`: `FR-002` (sin sesión), `FR-003` (fuera del radio da 422; impreciso dentro del margen da 201 con `ubicacionImprecisa: true`), `FR-004` (la ubicación no aparece en la fila ni en el registro), `FR-017` (la segunda del día da 409 `ya_capturado_hoy`) y la captura de más de 24 h, que da 422 `captura_vencida`.
- [x] T035 [P] [US1] Pruebas del dominio de captura en `packages/domain/src/captura.test.ts`: `FR-006` y `FR-016` (el modo de guía según sensores y silueta disponibles), `FR-007` (dispara solo con tolerancias cumplidas durante 500 ms), `FR-009` (el manual aparece a los 20 s, no antes) y `FR-018` (vence a las 24 h).
- [x] T036 [P] [US1] Prueba del Worker de alineación en `apps/web/src/workers/alineacion.test.ts` con el nombre `FR-007`: con un cuadro igual a la silueta la coincidencia supera el umbral; con uno desplazado no.
- [x] T037 [P] [US1] Prueba de la cola en `apps/web/src/cola/cola.test.ts` con los nombres `FR-018` y `FR-012`: solo acepta fotos marcadas como difuminadas por 002; reintenta al volver `online`; borra lo vencido a las 24 h y emite el aviso; permite listar y borrar. También prueba que `cola_envio` queda sin ubicación después del envío, del rechazo, del vencimiento y del borrado (principio I, constitución 3.3.2).
- [x] T038 [P] [US1] Prueba e2e en `tests/e2e/captura-qr.spec.ts` con los nombres `FR-001`, `FR-002`, `FR-005`, `FR-007`, `FR-011` y `FR-013`: se abre `/p/:codigo` sin cuenta; las explicaciones de permisos aparecen antes de pedirlos; el aviso "No ingreses a la obra" aparece antes de la cámara y sigue visible; con la cámara falsa alineada se dispara sola; la prueba corre con WebXR desactivado.
- [x] T039 [P] [US1] Prueba e2e en `tests/e2e/privacidad.spec.ts` con el nombre `FR-019`: sin aceptar no se abre la cámara; aceptar guarda la versión; otra versión vuelve a mostrar el aviso.
- [x] T040 [P] [US1] Prueba e2e en `tests/e2e/radio-y-gps.spec.ts` con el nombre `FR-003`: a 40 m no se habilita; con precisión de 60 m se espera hasta 30 s y luego se habilita con la marca "ubicación imprecisa".
- [x] T041 [P] [US1] Prueba e2e en `tests/e2e/manual-y-limite.spec.ts` con los nombres `FR-009` y `FR-017`: el botón manual aparece a los 20 s y marca la captura; un segundo intento el mismo día se avisa antes de abrir la cámara.
- [x] T042 [P] [US1] Prueba e2e en `tests/e2e/sin-conexion.spec.ts` con el nombre `FR-018`: sin red, la foto va a "Pendientes" y se envía al volver; con el reloj adelantado 24 h, se borra con aviso.

### Implementation for User Story 1

- [x] T043 [US1] Migración `migrations/0005_capturas.sql`: tabla de data-model.md `capturas` (`punto_id`, `capturada_en`, `modo_guia`, `captura_manual`, `ubicacion_imprecisa`, `id_anonimo_dia`, `estado`, `objeto`) con la unicidad y las transiciones de estado de data-model.md, grants, RLS y ninguna escritura de `anon`, hasta que pase T033. Quedó en `migrations/20261215203717_capturas.sql` (los nombres de archivo los da el CLI), con `enviada_desde_cola` y `enviada_en` (FR-018) y la clave foránea de `puntos_foto.foto_referencia_id`. `anon` y `authenticated` no tienen ningún permiso sobre `capturas`: solo escribe y lee el servidor con `service_role`.
- [x] T044 [P] [US1] Implementar `packages/domain/src/captura.ts` (tolerancias y plazos leídos del catálogo de T069 según research.md D-17 y D-21, modo de guía, regla de `captura.fotos_por_telefono_punto_dia` por día en la zona horaria del país) hasta que pase T035.
- [x] T045 [US1] Implementar `server/src/rutas/v1/puntos.ts` (`GET /v1/puntos/{codigo}` desde `v_puntos_publicos`, con `siluetaUrl` firmada o nula). La silueta se firma por `VIGENCIA_SILUETA_S` y la respuesta lleva `Cache-Control: no-store`.
- [x] T046 [US1] Implementar `server/src/rutas/v1/capturas.ts`: `disponibilidad`, `POST /v1/capturas` (revalida el radio con `domain/geo`, calcula `id_anonimo_dia` con D-07, reserva y entrega el POST firmado de D-08) y `confirmar` (pasa a `en_cuarentena`; la revisión del servidor llega con 002), con el middleware de T026 (`sinRegistroDeCuerpo()` en cada ruta), hasta que pasen T032 y T034 y la prueba de FR-004 de `server/src/app.test.ts` que recorre las rutas `/v1/capturas*`. Un reintento del mismo teléfono sobre una reserva sin confirmar vuelve a firmar la misma captura (la cola lo necesita); `confirmar` responde 409 `archivo_no_recibido` si el archivo no llegó y es idempotente. Las rutas se montan con `crearApp({ v1 })`.
- [x] T047 [US1] Agregar a `server/src/rutas/cron.ts` la tarea que marca `vencida` cada reserva sin objeto a los 15 min (data-model.md, transiciones de `capturas`). Como el cron corre cada `cron.intervalo_horas`, una reserva puede seguir `reservada` hasta ese intervalo más 15 min. Una reserva `vencida` bloquea ese punto el resto del día para ese teléfono (la unicidad de FR-017 la cuenta).
- [x] T048 [P] [US1] Implementar `apps/web/src/sensores/` (ubicación con `watchPosition`, orientación absoluta o `webkitCompassHeading` con su permiso, e inclinación) con un estado único y el modo de guía (research.md D-20).
- [x] T049 [P] [US1] Implementar `apps/web/src/workers/alineacion.worker.ts` (bordes Sobel a 160 px y distancia de chaflán contra la silueta, unas 8 veces por segundo) hasta que pase T036.
- [x] T050 [P] [US1] Implementar `apps/web/src/privacidad/` (aviso versionado con el hash del texto del catálogo, aceptación en IndexedDB y la página `/privacidad`) según research.md D-26.
- [x] T051 [US1] Implementar `apps/web/src/punto/` (`/p/:codigo` y `/p/:codigo/llegada`, con distancia y dirección hasta el punto y el aviso de punto inactivo) según contracts/pantallas.md.
- [x] T052 [US1] Implementar `apps/web/src/captura/` (`/p/:codigo/captura`: explicaciones de permisos, aviso "No ingreses a la obra" fijo, silueta superpuesta, estados de la guía de contracts/pantallas.md con texto más vibración o sonido, disparo automático y botón manual a los 20 s) hasta que pasen T038, T040 y T041.
- [x] T053 [US1] Implementar `apps/web/src/cola/` (almacén `cola_envio` de data-model.md, teléfono; reintentos con `online`, al abrir la app y con Background Sync; vencimiento al cumplir `captura.envio_pendiente_max_horas`, que llega en `parametros` de la ficha del punto; pantalla `/pendientes`) hasta que pasen T037 y T042. Background Sync vive en `apps/web/src/sw.ts` (`injectManifest`); `/pendientes` en `cola/Pendientes.tsx`.
- [x] T054 [US1] Conectar la captura con el paso siguiente: entregar la foto al punto de entrada de 002 (`@obravecina/edge-blur`), con un difuminado falso detrás de una bandera solo en pruebas, hasta que 002 exista; la foto sin difuminar nunca va a `cola_envio` (FR-012).
- [x] T055 [US1] Agregar a `apps/web/src/i18n/es.ts` y `en.ts` todas las claves de la captura (aviso de seguridad, privacidad, permisos, guía, errores `errores.captura.<codigo>` del contrato y pendientes), y comprobar `pnpm test --grep "catalogos|sin-textos-fijos"` (FR-014). **Avance:** ya están las claves del aviso de privacidad (`privacidad.aviso.*`, FR-019), con la ubicación en la cola. Se completaron los códigos del contrato y el estado `ubicacion_imprecisa`. Vitest 5 no acepta `--grep`; la misma cobertura corre con el filtro de archivos `catalogos` y `sin-textos-fijos`.

**Checkpoint**: La historia 1 funciona y se prueba sola (MVP).

---

## Phase 4: User Story 2 - Guía solo con la silueta cuando no hay brújula (Priority: P2)

**Goal**: Sin brújula o sin permiso de orientación, la guía usa la silueta (más la inclinación si
existe) y sigue disparando sola.

**Independent Test**: Con el permiso de orientación denegado, se completa una captura alineada
solo con la silueta (quickstart.md, escenario 4).

### Tests for User Story 2 ⚠️

- [x] T056 [P] [US2] Prueba e2e en `tests/e2e/solo-silueta.spec.ts` con el nombre `FR-008`: con la orientación denegada, la app lo explica, no vuelve a pedir el permiso y dispara sola por la silueta.
- [x] T057 [P] [US2] Prueba e2e en `tests/e2e/sin-silueta.spec.ts` con el nombre `FR-010`: en el punto sin foto aprobada, la guía usa el rumbo y la inclinación de referencia; sin brújula y sin silueta, ofrece el disparo manual con el aviso.

### Implementation for User Story 2

- [x] T058 [US2] Completar en `apps/web/src/sensores/` y `apps/web/src/captura/` el modo `solo_silueta` y el modo `sin_silueta` (FR-008, FR-010), con los textos explicativos en el catálogo, hasta que pasen T056 y T057.

**Checkpoint**: Las historias 1 y 2 funcionan por separado.

---

## Phase 5: User Story 3 - Llegar al punto desde el mapa (Priority: P3)

**Goal**: Desde un mapa con las obras y sus puntos, el vecino elige un punto, llega y sigue el
mismo flujo.

**Independent Test**: Desde `/mapa`, se elige un punto de demostración, se entra al radio y se
completa la captura.

### Tests for User Story 3 ⚠️

- [x] T059 [P] [US3] Prueba de contrato de `GET /v1/mapa/puntos` (bbox válido e inválido, 500 puntos como máximo) en `tests/contrato/mapa.api.test.ts`.
- [x] T060 [P] [US3] Prueba e2e en `tests/e2e/mapa.spec.ts` con el nombre `FR-001`: desde el mapa se abre la llegada del punto con la distancia; dentro del radio se ofrece la cámara.

### Implementation for User Story 3

- [x] T061 [US3] Implementar `GET /v1/mapa/puntos` en `server/src/rutas/v1/puntos.ts` hasta que pase T059.
- [x] T062 [US3] Implementar `apps/web/src/mapa/` con MapLibre GL y el PMTiles de la zona de demostración servido desde `apps/web/public/mapas/`, sin teselas de terceros (research.md D-23), hasta que pase T060.

**Checkpoint**: Las tres historias funcionan por separado.

---

## Phase 6: Puerto de IA y sus adaptadores (transversal, para 004 y 006)

**Purpose**: Dejar `LlmProvider` listo y probado contra cada adaptador. No bloquea las
historias de la 001, que no usan IA. Los prompts, los esquemas y el gasto (research.md D-10)
los implementan la 004 y la 006.

- [x] T071 [P] Batería de contrato de `LlmProvider` en `tests/contrato/llm.ts` (research.md D-14): devuelve texto y tokens de entrada y de salida, respeta `limiteMs`, convierte cada falla en `ErrorLlm` con su tipo y no registra el contenido del pedido ni de la respuesta.
- [x] T073 [P] Implementar `packages/adapters-local/src/ia-fija.ts` (respuestas fijas por operación) y correr la batería de T071 en `packages/adapters-local/src/ia-fija.test.ts`, en el CI.
- [x] T074 [P] Implementar `packages/adapters-aws/src/ia-bedrock.ts` con `ai` y `@ai-sdk/amazon-bedrock`, con el modelo del pedido (`ia.modelo_bedrock`) y rechazo de `global.*` al arrancar (ADR 0010). Prueba unitaria del rechazo en `packages/adapters-aws/src/ia-bedrock.test.ts`, en el CI, y batería de T071 en `packages/adapters-aws/src/ia-bedrock.contrato.test.ts`, que corre a mano en `preview` con el script `test:contrato:aws` (nuevo en `package.json` de la raíz) y se salta sin sus variables. Sin conectar la integración `bedrock`.
- [x] T075 [P] Implementar `packages/adapters-gcp/src/ia-vertex.ts` con `ai` y `@ai-sdk/google-vertex` (proyecto y ubicación desde `GOOGLE_VERTEX_PROJECT` y `GOOGLE_VERTEX_LOCATION`, modelo del pedido, `ia.modelo_vertex`), y la batería de T071 en `packages/adapters-gcp/src/ia-vertex.contrato.test.ts`, que corre a mano con el script `test:contrato:vertex` (nuevo en `package.json` de la raíz) y se salta si falta `GOOGLE_VERTEX_PROJECT` (docs/adaptadores.md). No corre en el CI. Sin crear proyectos ni credenciales de GCP.
- [x] T076 Registrar `fija`, `bedrock` y `vertex` en `server/src/contenedor.ts` (T025) y agregar a `server/src/contenedor.test.ts` (T070) el caso `OBRAVECINA_IA=vertex` sin `GOOGLE_VERTEX_PROJECT`, que no arranca.

**Checkpoint**: `LlmProvider` pasa la misma batería con `fija` en el CI, y con Bedrock y Vertex a
mano.

---

## Phase 7: Polish & Cross-Cutting Concerns

- [x] T063 [P] Prueba e2e de accesibilidad en `tests/e2e/a11y-captura.spec.ts` con los nombres `FR-014` y `FR-015`: axe sin errores críticos en es y en en para todas las rutas de contracts/pantallas.md; los estados de la guía se anuncian por lector de pantalla y tienen un segundo canal.
- [x] T064 [P] Prueba de rendimiento en `tests/e2e/rendimiento-punto.spec.ts` para SC-005: con red 4G simulada y CPU limitada, `/p/:codigo` con su silueta queda lista en menos de 5 s.
- [x] T065 [P] Revisión de privacidad SC-006 en `tests/db/auditoria-ubicacion.test.sql`: ninguna columna de ninguna tabla guarda coordenadas del vecino (solo `puntos_foto.lat` y `puntos_foto.lng`, que son del punto).
- [x] T066 Correr la guía de [quickstart.md](./quickstart.md) completa y registrar el resultado en `docs/build-log.md`.
- [x] T067 Revisar que cada FR-001 a FR-019 tenga al menos una prueba con su ID (`git grep -n "FR-0"` en pruebas) y anotar las faltantes como tareas nuevas.

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (fase 1)**: sin dependencias.
- **Foundational (fase 2)**: depende de la fase 1 y bloquea todas las historias.
- **US1 (fase 3)**: depende de la fase 2. Es el MVP.
- **US2 (fase 4)**: depende de la fase 2; reutiliza la pantalla de captura de US1 (T052).
- **US3 (fase 5)**: depende de la fase 2; reutiliza la llegada y la captura de US1 (T051, T052).
- **IA (fase 6)**: depende de la fase 2 (T017, T025, T070 y T072); puede ir en paralelo con las
  historias.
- **Polish (fase 7)**: después de las historias que se quieran entregar.

### Dentro de cada historia

- Las pruebas primero; deben fallar.
- Migraciones antes que las rutas; el dominio antes que las rutas y las pantallas.
- T054 depende de la especificación 002 para el difuminado real; mientras tanto se usa el
  difuminado falso de pruebas.

### Parallel Opportunities

- Fase 1: T003 a T008 en paralelo.
- Fase 2: T010 a T014, T068 y T070 en paralelo; luego T015, T016, T019, T028, T029, T030, T031 y
  T072 en paralelo. T078 después de T025 y T027.
- Fase 6: T071, T073, T074 y T075 en paralelo; T076 al final.
- US1: todas las pruebas T032 a T042 en paralelo; luego T044, T048, T049 y T050 en paralelo.

## Parallel Example: User Story 1

```bash
# Pruebas de US1, todas a la vez:
Task: "T033 pgTAP de capturas en tests/db/capturas.test.sql"
Task: "T034 pruebas de ruta en server/src/rutas/v1/capturas.test.ts"
Task: "T035 dominio de captura en packages/domain/src/captura.test.ts"
Task: "T038 e2e del QR en tests/e2e/captura-qr.spec.ts"

# Implementación independiente de US1:
Task: "T044 packages/domain/src/captura.ts"
Task: "T048 apps/web/src/sensores/"
Task: "T049 apps/web/src/workers/alineacion.worker.ts"
Task: "T050 apps/web/src/privacidad/"
```

## Implementation Strategy

### MVP primero (solo la historia 1)

1. Fase 1 y fase 2.
2. Fase 3 (US1) con el difuminado falso de pruebas.
3. **Parar y validar** con quickstart.md, escenarios 1, 2, 3, 5, 6, 7 y 8.
4. Integrar el difuminado real cuando 002 tenga su historia 1.

### Entrega incremental

1. Base, luego US1, MVP local.
2. US2: solo silueta.
3. US3: mapa.
4. Cada paso entra por su propio PR, con el CI en verde.

## Cobertura de requisitos

| FR | Pruebas |
|---|---|
| FR-001 | T038, T060 |
| FR-002 | T034, T038 |
| FR-003 | T010, T034, T040 |
| FR-004 | T013, T033, T034, T065 |
| FR-005 | T038 |
| FR-006 | T035 |
| FR-007 | T035, T036, T038 |
| FR-008 | T056 |
| FR-009 | T035, T041 |
| FR-010 | T057 |
| FR-011 | T038 |
| FR-012 | T037 |
| FR-013 | T038 |
| FR-014 | T055, T063 |
| FR-015 | T063 |
| FR-016 | T035 |
| FR-017 | T011, T033, T034, T041 |
| FR-018 | T035, T037, T042 |
| FR-019 | T039 |
