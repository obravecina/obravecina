---
description: "Lista de tareas del contrato de API y webhooks"
---

# Tasks: Contrato de API y webhooks

**Input**: Documentos de diseño en `specs/008-api-webhooks/`

**Prerequisites**: [plan.md](./plan.md), [spec.md](./spec.md), [research.md](./research.md)
(D-109 a D-129 y V-1), [data-model.md](./data-model.md),
[contracts/openapi.yaml](./contracts/openapi.yaml), [contracts/eventos.md](./contracts/eventos.md),
[contracts/eventos.schema.json](./contracts/eventos.schema.json),
[contracts/csv-obras.md](./contracts/csv-obras.md), [quickstart.md](./quickstart.md). Requiere la
001 a la 007 ya unidas a `main`.

**Tests**: Firma de eventos, idempotencia, SSRF, permisos por municipalidad (RLS y claves) y
límites de uso son críticos (principio VIII, FR-020). Sus pruebas van primero y deben fallar. Cada
FR-001 a FR-027 y SC-001 a SC-008 tiene al menos una prueba con su ID en el nombre (SC-005, el
integrador nuevo en 30 minutos, se anota a mano en Polish).

**Organization**: Fase 1 (setup y parámetros), Fase 2 (fundacional: V-1, migraciones, dominio,
puertos, adaptadores y servidor base) y una fase por historia en orden de prioridad: P1 (US1, US2,
US3) y P2 (US4, US5). Cierra la fase de Polish y build-log. Cada fase es un lote que se puede
implementar y revisar por separado.

## Format: `[ID] [P?] [Story] Descripción`

- **[P]**: puede correr en paralelo (archivos distintos, sin dependencias pendientes).
- **[Story]**: historia de la especificación (US1 a US5).
- **[AWS]**: depende del resultado de la verificación V-1 (T010–T011).

## Reglas para quien implemente

- **Hexagonal** (principio VI): `packages/domain` es puro: sin SDK de nube, `fetch`, `node:*`,
  React ni nada de `apps/web` (WebCrypto sí). Los SDK de nube y `@aws-amplifygen3/db-js` + `pg`
  solo en `packages/adapters-aws`. `undici` y `node:dns` solo en `server/src/webhooks/`.
  `packages/adapters-gcp` solo recibe el adaptador de `ColaDeEnvios` (depende de puertos, no de
  `adapters-local`); sus repositorios siguen siendo los de PostgREST.
- **Migraciones**: nueve, nuevas y aditivas, con prefijo fijo `20261219006000` a
  `20261219006800`, en ese orden (data-model.md «Migraciones»). **No** se usa
  `local migration create`. No se edita una migración aplicada. Fechas en UTC (`timestamptz`).
  **Sin `SECURITY DEFINER`**, con `set search_path = ''` y `(select auth.uid())`. Una política por
  operación y rol (`anon`, `authenticated` y `obravecina_api` donde aplique); las prohibidas con
  `(select auth.uid()) is not null and false` (o `false` para `obravecina_api`), `revoke all` y
  `grant` mínimos por columna.
- **Corrección del diseño**: `api_clave_hash()` y `api_municipalidad()` se crean en
  `20261219006200_claves_api.sql` (después de la tabla), no en `…6100`: una función `language sql`
  se valida al crearla y `claves_api` todavía no existe.
- **Outbox** (D-109, D-110): ningún disparador emite eventos. Solo `publicar_respuesta`,
  `aprobar_captura_con_evento`, `guardar_punto_con_evento` y las tareas de cron. El reinicio de demo
  no llama a ninguna de ellas.
- **Parámetros**: los números salen del catálogo (`numeroVigente`), nunca de literales (principio
  XIII). Excepción aprobada por Marco: el tramo de 100 filas del CSV es una constante de protocolo
  (`TAMANO_TRAMO_CSV`, research.md D-125). **No se edita `specs/009`**: las tres claves nuevas se
  comparan con `INVENTARIO_008` en la prueba de inventario y se anotan en el checklist de
  seguimiento de la 008.
- **Cron**: tareas nuevas `webhooks`, `webhooks_punto_sin_fotos` y `webhooks_resumen_semanal`
  (únicas, minúsculas, `^[a-z][a-z0-9_]{0,62}$`), idempotentes, sin workflow ni llamada nueva
  (ADR 0009). Se registran en `server/src/rutas/cron.ts` y se conectan en `server/src/arranque.ts`.
- **Secretos**: `OBRAVECINA_CIFRADO_WEBHOOKS` (aprobada) va en `.env.local` en local; en Amplify la
  crea Marco. Ningún secreto en el repositorio. Ninguna IP se guarda (middleware
  `sin-ip-en-registros`).
- **SSRF sin excepciones**: ningún interruptor de entorno debilita `validarUrlReceptor` ni
  `clasificarIp`; las pruebas inyectan `ResolvedorDns` y `EmisorWebhook` falsos.
- **Textos**: todo texto de `apps/web` en `apps/web/src/i18n/es.ts` y `en.ts`
  (`obravecina/sin-textos-fijos`); los problemas de la API, en `server/src/i18n/{es,en}.ts`.
- **Solo demo** (principio X): CUI `DEMO-…`, claves `ovk_demo_…`, dominios `*.example`.
- **Fuera de alcance**: sin E2E del backlog de UI/UX (las pantallas del panel se prueban con
  Testing Library); sin SQS/Lambda/EventBridge; sin evento `obra.actualizada`; sin borrado de obras.
- **Git**: autor `mbejar <23174416+mbejar@users.noreply.github.com>`, sin `Co-authored-by`. No
  hacer push a `main`, no desplegar, no correr `scripts/desplegar-preview.sh` ni los demás scripts
  exclusivos de Marco (ADR 0006).
- **Gate de cierre de fase**: `pnpm lint && pnpm typecheck && pnpm test`; con migraciones tocadas,
  también `pnpm test:db` y `aws amplifygen3 local db lint`.

---

## Phase 1: Setup y parámetros

**Propósito**: catálogo, dependencias y contrato en el código.

- [x] T001 Agregar a `packages/domain/src/configuracion/catalogo.ts` las ocho claves de research.md D-127 con sus pruebas en `packages/domain/src/configuracion/catalogo.test.ts`: nuevas `webhook.timeout_envio_seg` (entero, `segundos`, 10, 2–10, instalación), `obra.area_max_vertices` (entero, `cantidad`, 500, 4–2000, instalación), `obra.area_max_km2` (decimal, unidad nueva `km2` en `Unidad`, 25, 0,01–500, instalación); y las del inventario de 009: `webhook.reintentos_max_horas` (24, 1–72, municipalidad), `webhook.rotacion_secreto_horas` (24, 1–72, municipalidad), `webhook.tolerancia_marca_tiempo_min` (5, 1–10, instalación, `solo_bajar`), `api.limite_sin_clave_por_min` (60, 10–300, instalación), `api.limite_con_clave_por_min` (600, 60–3000, municipalidad).
- [x] T002 [P] Agregar a `apps/web/src/i18n/es.ts` y `apps/web/src/i18n/en.ts` la explicación `parametros.<clave>` de las ocho claves y la unidad `km2` (la prueba `apps/web/src/i18n/parametros.test.ts` exige las dos lenguas).
- [x] T003 [P] Actualizar `tests/parametros/inventario.test.ts`: una lista `CLAVES_WEBHOOK_API_009` con las cinco claves que la 009 ya trae (se comparan contra su tabla) y una tabla `INVENTARIO_008` con las tres nuevas (mismo trato que `INVENTARIO_007`), con la lista esperada del catálogo ampliada. No tocar `specs/009-configuracion-instalacion/`.
- [x] T004 Cambiar `ARCHIVOS.migracion` de `tools/parametros/generar-migracion.ts` a `migrations/20261219006000_parametros_api_webhooks.sql` y correr `pnpm parametros:generar` para crearla y actualizar `tests/db/parametros_defecto.test.sql`; `--check` debe quedar en verde. Migración 1 de 9.
- [x] T005 Agregar dependencias (D-112, D-113, D-114, D-126) con `pnpm add`: `@aws-amplifygen3/db-js` y `pg` (+ `@types/pg` de desarrollo) en `packages/adapters-aws/package.json`; `undici` en `server/package.json`; `@readme/openapi-parser` de desarrollo en la raíz. No aprobar scripts ni skills que traigan las dependencias. Verificar que `pnpm build` y el empaquetado de `adapter-nodejs` (`pnpm exec adapter-nodejs build …` de `amplify.jsonc`) siguen funcionando en local, sin desplegar.
- [x] T006 [P] Copiar `specs/008-api-webhooks/contracts/openapi.yaml` a `server/src/contrato/openapi.v1.json` (convertido a JSON), `contracts/eventos.schema.json` a `server/src/contrato/eventos.v1.schema.json` y `contracts/plantilla-obras.csv` a `server/src/contrato/plantilla-obras.csv`; agregar `server/src/contrato/README.md` (una línea: el documento canónico es el de `server/src/contrato/`, y la spec es el diseño) y una prueba `server/src/contrato/empaquetado.test.ts` que importe el JSON con `with { type: 'json' }`.
- [x] T007 [P] Agregar a `specs/008-api-webhooks/checklists/requirements.md` la sección «Seguimiento para 009» con los cuatro puntos de plan.md (tres claves nuevas y confirmación de las cinco existentes, citando D-127). Es el único archivo de seguimiento; `specs/009` no se toca.

**Checkpoint**: catálogo, migración de parámetros y contrato en el código; `pnpm test` en verde.

---

## Phase 2: Fundacional (bloquea todas las historias)

**Propósito**: V-1, migraciones, dominio, puertos, adaptadores y servidor base.

### 2.1 Verificación V-1 (primero; punto de parada en AWS)

- [x] T008 Escribir `tests/db/rol_api.test.sql` (pgTAP; D-113, FR-008, principio III): existe el rol `obravecina_api` con `rolcanlogin = false`, `rolinherit = false`, `rolbypassrls = false`; el rol que corre las pruebas puede `set local role obravecina_api` dentro de una transacción y vuelve a su rol al terminarla; `obravecina_api` no tiene privilegios en ninguna tabla salvo los que conceden `…6200` y `…6300` (se completa al llegar a T019–T020).
- [x] T009 Crear `migrations/20261219006100_rol_api.sql` (migración 2 de 9, D-113, data-model.md «Rol `obravecina_api`»): `do $$ … if not exists (select from pg_roles where rolname = 'obravecina_api') then create role obravecina_api nologin noinherit nobypassrls; end if; …`; `grant usage on schema public to obravecina_api`; `grant obravecina_api to amplify_admin with set true, inherit false` solo si existe `amplify_admin`, y `grant obravecina_api to authenticator` solo si existe `authenticator`. Sin funciones (ver Reglas). Hace pasar la parte de rol de T008.
- [x] T010 [AWS] **Hecha con D-113 revisada** (`anon` + funciones `SECURITY INVOKER`; el rol propio falló, ver `checklists/verificacion-v1.md`): Verificación V-1 en el stack local de Amplify (research.md V-1, quickstart filas 0.1–0.3): aplicar las migraciones con `aws amplifygen3 local migration apply`; escribir `packages/adapters-aws/src/obras-api.v1.test.ts` que abre una conexión con `createDatabaseConnector()`/`pgConfig()` de `@aws-amplifygen3/db-js` y comprueba `begin; set local role obravecina_api; select current_user` → `obravecina_api`, `select rolbypassrls from pg_roles where rolname = 'obravecina_api'` → `false`, y que el rol vuelve a `amplify_admin` tras `commit`; correr `aws amplifygen3 local db lint`. Anotar comandos, salida y resultado en `specs/008-api-webhooks/checklists/verificacion-v1.md`.
- [x] T011 [AWS] (V-1 pasa en local con el modelo revisado; falta repetirla en preview, la hace Marco) 🛑 **PUNTO DE PARADA**: si T010 falla (Amplify rechaza `create role`, el `grant … with set true` o el `set local role`), **detener** todas las tareas marcadas [AWS] y escalar a Marco con el error exacto en `checklists/verificacion-v1.md`; no buscar atajos (`service_role` con filtro en servidor o `SECURITY DEFINER` están prohibidos). Docker, GCP y el resto de tareas siguen. Si pasa en local, dejar anotado que Marco debe repetir la prueba en un preview (quickstart fila 0.4) antes de unir el PR de US1; el agente no despliega.

### 2.2 Pruebas de base primero (deben fallar)

- [x] T012 [P] Escribir `tests/db/claves_api.test.sql` (pgTAP; FR-023, FR-025, SC-008): restricciones de `data-model.md` `claves_api.nombre`, `claves_api.prefijo` (único, 8 base32), `claves_api.hash` (32 bytes, único), `claves_api.alcances` (no vacío, subconjunto), `claves_api.estado` y `claves_api.revocada_en` (coherente con `revocada`); `anon` sin nada; `authenticated` con rol administración de su municipalidad lee (sin la columna `hash`), inserta y revoca, y no ve ni toca otra municipalidad; otro rol de funcionario no puede; `delete` prohibido para todos menos `service_role`; `obravecina_api` solo ve la fila cuyo `hash` coincide con `obravecina.clave_hash`; `api_municipalidad()` devuelve `null` con clave revocada, sin `obras:escribir` o con `obravecina.municipalidad_id` distinto de la municipalidad de la clave.
- [x] T013 [P] Escribir `tests/db/obras_api_rls.test.sql` (pgTAP; FR-002, FR-003, FR-008, SC-008): como `obravecina_api` con contexto válido, `guardar_obra` devuelve `creada`, luego `sin_cambios` con el mismo contenido, `actualizada` con un cambio (sube `data-model.md` `obras.version`), `version_distinta` con `p_version_esperada` vieja y `ajena` con un CUI de otra municipalidad (sin revelar datos); `data-model.md` `obras.municipalidad_id` nunca cambia; `data-model.md` `obras.origen_carga` acepta solo sus valores; con clave revocada, sin alcance o municipalidad que no coincide: cero filas escritas; `delete` falla; tras un cambio la instantánea pública queda `sucia` y, si cambió el área, las propuestas pendientes quedan para revisión; como `authenticated` administración, `guardar_obras_lote` aplica filas de su municipalidad y devuelve un resultado por fila.
- [x] T014 [P] Escribir `tests/db/webhooks.test.sql` (pgTAP; FR-009, FR-011, FR-015, FR-021): restricciones de `data-model.md` `suscripciones_webhook.url` (`https://`, ≤ 2048), `suscripciones_webhook.tipos`, `suscripciones_webhook.estado` y `suscripciones_webhook.secreto_anterior_hasta`; `data-model.md` `envios_webhook.estado`, `envios_webhook.intentos`, `envios_webhook.ultimo_motivo` y el único `(evento_id, suscripcion_id)`; `expandir_eventos()` crea envíos solo para suscripciones activas de **la misma municipalidad** que eligieron el tipo, marca `eventos_salida.expandido_en` y no duplica en una segunda corrida; `tomar_envios(p_limite, p_hasta)` no entrega el mismo envío a dos transacciones concurrentes (`skip locked`) y fija `bloqueado_hasta`; `cerrar_envio` aplica las transiciones de research.md D-118; desactivar una suscripción pasa sus pendientes a `fallido` con `suscripcion_desactivada`; RLS: `anon` y `obravecina_api` sin nada; `authenticated` administración ve envíos y suscripciones de su municipalidad sin columnas de secreto y solo puede pasar un envío `fallido → pendiente`.
- [x] T015 [P] Escribir `tests/db/eventos_hechos.test.sql` (pgTAP; FR-009, FR-012, D-110): `aprobar_captura_con_evento` aprueba e inserta `captura.aprobada` con clave `captura:<id>:aprobada` en la misma transacción, y borra `data-model.md` `avisos_punto_sin_fotos.punto_id` del punto; si la clave ya existe, se deshace también la aprobación; `guardar_punto_con_evento` inserta `punto.actualizado` con `punto:<id>:v<n>`; un `authenticated` sin rol de moderación no puede; ningún disparador de `capturas`, `puntos_foto` ni `respuestas` inserta en `eventos_salida` (consulta a `pg_trigger`).
- [x] T016 [P] Escribir `tests/db/contadores_api.test.sql` (pgTAP; FR-007): `contar_pedido_api` suma de a uno por `(sujeto, ventana)` también con llamadas concurrentes; solo `service_role` accede a `data-model.md` `contadores_api.sujeto`; `claves_rotativas.ambito` acepta `limite_api_dia`.
- [x] T017 [P] Escribir `tests/db/cargas_csv.test.sql` (pgTAP; FR-016, FR-021): restricciones de `data-model.md` `cargas_csv.nombre_archivo`, `cargas_csv.estado` y `cargas_csv.rechazos` (arreglo); `data-model.md` `cargas_csv.contenido` puede quedar `null` al terminar; RLS solo para administración de la municipalidad; `delete` prohibido.
- [x] T018 [P] Escribir `tests/db/webhooks_demo.test.sql` (pgTAP; Edge cases, principio II, D-110): con claves, suscripciones, envíos, avisos, cargas y eventos de la demo y de otra municipalidad, `reiniciar_demostracion()` deja en 0 los de la demo y no toca los otros; no aparece ninguna fila nueva en `eventos_salida` ni `envios_webhook`; la obra semilla queda con `version = 1` y `hash_contenido` nulo; la función sigue sin `SECURITY DEFINER` y con `execute` solo para `service_role`.

### 2.3 Migraciones

- [x] T019 Crear `migrations/20261219006200_claves_api.sql` (migración 3 de 9, D-113): tabla `claves_api` con `data-model.md` `claves_api.id`, `claves_api.municipalidad_id`, `claves_api.nombre`, `claves_api.prefijo`, `claves_api.hash`, `claves_api.alcances`, `claves_api.estado`, `claves_api.creada_por`, `claves_api.creada_en`, `claves_api.revocada_en`, `claves_api.reemplazada_por` y `claves_api.ultimo_uso_en`; RLS y `grant` por rol según data-model.md; luego `api_clave_hash()` y `api_municipalidad()` (`stable`, `security invoker`, `parallel safe`, `search_path = ''`) y `grant select (id, municipalidad_id, alcances, estado, hash)` a `obravecina_api`. Hace pasar T012 y la parte de privilegios de T008.
- [x] T020 Crear `migrations/20261219006300_obras_api.sql` (migración 4 de 9, D-122): columnas `data-model.md` `obras.version`, `obras.hash_contenido`, `obras.ultima_carga_en` y `obras.origen_carga`; políticas de `obravecina_api` y de administración en `obras` y `fichas_obra` (tabla de data-model.md); funciones `guardar_obra`, `guardar_obra_api` y `guardar_obras_lote` (`security invoker`) que marcan sucia la instantánea y las propuestas pendientes cuando cambia el área; `grant` por columna y `execute` según data-model.md. Hace pasar T013.
- [x] T021 Crear `migrations/20261219006400_webhooks.sql` (migración 5 de 9, D-109, D-115, D-118): tablas `suscripciones_webhook` (`data-model.md` `suscripciones_webhook.*`), `envios_webhook` (`data-model.md` `envios_webhook.*`) y `avisos_punto_sin_fotos`; columnas `eventos_salida.obra_id`, `eventos_salida.punto_id`, `eventos_salida.expandido_en` con índice parcial; funciones `expandir_eventos`, `tomar_envios` y `cerrar_envio` (`security invoker`, `execute` solo `service_role`); RLS por operación y rol. Hace pasar T014.
- [x] T022 Crear `migrations/20261219006500_eventos_hechos.sql` (migración 6 de 9, D-110): `aprobar_captura_con_evento` y `guardar_punto_con_evento` con las claves de idempotencia de data-model.md, y la política de `eventos_salida` para `authenticated` que admite `captura.aprobada` y `punto.actualizado` solo con las condiciones de rol de la política de `respuesta.publicada`. Hace pasar T015.
- [x] T023 Crear `migrations/20261219006600_contadores_api.sql` (migración 7 de 9, D-121): tabla `contadores_api` (`data-model.md` `contadores_api.sujeto`, `.ventana`, `.cuenta`), `contar_pedido_api`, y ampliar el `check` de `claves_rotativas.ambito` con `limite_api_dia` (mismo patrón que `20261219004500_casos_cupos_auditoria.sql`). Hace pasar T016.
- [x] T024 Crear `migrations/20261219006700_cargas_csv.sql` (migración 8 de 9, D-125): tabla `cargas_csv` con `data-model.md` `cargas_csv.*` y RLS. Hace pasar T017.
- [x] T025 Crear `migrations/20261219006800_api_reinicio_demo.sql` (migración 9 de 9): `create or replace function public.reiniciar_demostracion()` con el cuerpo de `20261219005400_publica_reinicio_demo.sql` más los borrados de data-model.md «Reinicio de la demostración» antes de `eventos_salida`, y la obra semilla con `version = 1` y `hash_contenido = null`; sin `SECURITY DEFINER`; `revoke`/`grant execute` solo a `service_role`. Hace pasar T018.
- [x] T026 Correr `pnpm test:db` (T008–T018 en verde), `aws amplifygen3 local migration apply` y `aws amplifygen3 local db lint` sin advertencias nuevas; `grep -ri "security definer" migrations/202612190060* … 0068*` no encuentra nada.

### 2.4 Dominio (pruebas primero)

- [x] T027 [P] Escribir `packages/domain/src/problema.test.ts` (D-124, FR-003, FR-022): `problema(codigo, status, idioma)` arma `type` `https://obravecina.org/problemas/<codigo>`, `title` del catálogo es/en; `problemaValidacion(errores)` con `errors[]` `{puntero, codigo, detalle}`; punteros RFC 6901 escapados (`~0`, `~1`); variante con `fila` para el CSV.
- [x] T028 Crear `packages/domain/src/problema.ts` y exportarlo desde `packages/domain/src/index.ts`. Hace pasar T027.
- [x] T029 [P] Escribir `packages/domain/src/geo.area-api.test.ts` (D-123, FR-003): acepta un `Polygon` válido con hueco; rechaza `MultiPolygon`, anillo abierto, menos de 4 posiciones, coordenadas fuera de rango, autointersección (moño), más de `obra.area_max_vertices` vértices y más de `obra.area_max_km2` km² (superficie geodésica), cada uno con su `codigo` y puntero; normaliza el sentido del anillo exterior a antihorario.
- [x] T030 Agregar `validarAreaGeoJson` a `packages/domain/src/geo.ts` (extiende `AreaGeoJson`; los límites llegan como argumento, desde el catálogo). Hace pasar T029.
- [x] T031 [P] Escribir `packages/domain/src/obras-api.test.ts` (D-122, FR-002, FR-003): `validarObraEntrada` devuelve todos los errores por campo de `ObraEntrada` (`contracts/openapi.yaml`) a la vez; CUI según el perfil de país (`^[0-9]{7}$` en Perú y `^DEMO-[0-9]{4}$` en demo) con `cui_invalido`; plazo incoherente; moneda inválida; `formaCanonica` y `hashContenido` estables ante orden de claves y espacios; `interpretarIfMatch('"3"')` → 3 y rechaza formatos inválidos; mapeo a columnas según data-model.md «Mapeo de la entrada de la API».
- [x] T032 Crear `packages/domain/src/obras-api.ts` (usa `validarAreaGeoJson` y `problema`) y exportarlo. Agregar el patrón de CUI al perfil de país en `packages/domain/src/perfil-pais.ts`. Hace pasar T031.
- [x] T033 [P] Escribir `packages/domain/src/webhooks/url-receptor.test.ts` (D-114, FR-020): `validarUrlReceptor` rechaza `http:`, usuario o contraseña en la URL, fragmento, host vacío y más de 2048 caracteres; `clasificarIp` rechaza cada rango IPv4 e IPv6 de D-114 (incluidos `169.254.169.254`, `fd00:ec2::254`, `::ffff:10.0.0.1`, `64:ff9b::a00:1` y `2002:0a00:0001::`) y acepta una IP pública; una IP literal en la URL se clasifica igual.
- [x] T034 Crear `packages/domain/src/webhooks/url-receptor.ts` (sin `node:net`: parser propio de IPv4/IPv6) y exportarlo. Hace pasar T033.
- [x] T035 [P] Escribir `packages/domain/src/webhooks/firma.test.ts` (D-116, FR-010, FR-015, FR-020, SC-003): `firmar([secreto], t, cuerpo)` da `t=<t>,v1=<hex>` con un vector fijo (secreto `whsec_demo_0000000000000000000000000000`, `t=1766145600`, cuerpo `{"id":"00000000-0000-4000-8000-000000000000"}`); con dos secretos da dos `v1` en orden nuevo, anterior; `verificarFirma` acepta con cualquiera, rechaza un byte cambiado del cuerpo y una marca fuera de `webhook.tolerancia_marca_tiempo_min`; comparación en tiempo constante.
- [x] T036 Crear `packages/domain/src/webhooks/firma.ts` (WebCrypto HMAC-SHA256) y exportarlo; copiar el valor esperado del vector a `specs/008-api-webhooks/contracts/eventos.md`, a la descripción de `ObraVecina-Firma` en `contracts/openapi.yaml` y a `server/src/contrato/openapi.v1.json`. Hace pasar T035.
- [x] T037 [P] Escribir `packages/domain/src/webhooks/cuerpo-evento.test.ts` (D-117, FR-014, FR-026, FR-027, SC-007): `cuerpoEvento(tipo, entrada)` para los cinco tipos valida contra `server/src/contrato/eventos.v1.schema.json` (Ajv 2020); `schema_version` es 1; prueba de tipos (`expectTypeOf`) que falla si alguna entrada admite comentario, código de caso, contacto, dato de funcionario, captura sin aprobar o IP; `resumen.semanal` con menos de `opinion.minimo_publicar` opiniones lleva `pocas_opiniones: true` y cifras nulas.
- [x] T038 Crear `packages/domain/src/webhooks/cuerpo-evento.ts` y exportarlo. Hace pasar T037.
- [x] T039 [P] Escribir `packages/domain/src/webhooks/esperas.test.ts` (D-119, FR-011): `esperaAntesDeIntento(n, parametros, azar)` sigue `min(2^(n−2) × 6 × webhook.timeout_envio_seg, webhook.reintentos_max_horas)` con ±20 %; `vencioPlazo(creadoEn, ahora, webhook.reintentos_max_horas)`; sin literales de tiempo fuera de la fórmula.
- [x] T040 Crear `packages/domain/src/webhooks/esperas.ts` y exportarlo. Hace pasar T039.
- [x] T041 [P] Escribir `packages/domain/src/webhooks/cifrado.test.ts` (D-115): `cifrarSecreto(clave, idSuscripcion, secreto)` y `descifrarSecreto` con AES-256-GCM; descifrar con otro id (dato asociado) o con un byte cambiado falla; nonce distinto en cada cifrado; `generarSecretoWebhook()` da `whsec_<base64url de 32 bytes>`.
- [x] T042 Crear `packages/domain/src/webhooks/cifrado.ts` (WebCrypto) y exportarlo. Hace pasar T041.
- [x] T043 [P] Escribir `packages/domain/src/claves-api.test.ts` (D-113, FR-023, FR-024): `generarClaveCliente(entorno)` da `ovk_<entorno>_<prefijo 8>_<secreto base32 de 32 bytes>` (`ovk_demo_…` en demo); `hashClave` = sha256 (32 bytes); `leerBearer(encabezado)` acepta solo `Bearer <clave>`; `claveEnUrl(url)` detecta `ovk_` en cualquier parámetro de consulta y los nombres `api_key`, `apikey`, `clave`, `token`, `access_token`; `tieneAlcance`.
- [x] T044 Crear `packages/domain/src/claves-api.ts` y exportarlo. Hace pasar T043.

### 2.5 Puertos

- [x] T045 Agregar a `packages/ports/src/index.ts` (D-111, plan.md «Source Code»): `RepositorioClavesApi` (crear, buscar por hash, revocar, rotar, listar por municipalidad, marcar uso), `RepositorioObrasApi` (`guardar(contexto: {claveHash, municipalidadId}, cui, datos, versionEsperada)` → resultado de `guardar_obra`), `RepositorioWebhooks` (suscripciones CRUD sin secreto en claro, `expandir`, `tomar(limite, hasta)`, `cerrar`, fallidos, reintentar), `ColaDeEnvios` (`avisar`, `drenar`), `ResolvedorDns` (`resolver(host)` → IPs), `EmisorWebhook` (`enviar({ip, host, puerto, ruta, encabezados, cuerpo, tiempoMaxS})` → `{codigo} | {fallo}`), `RepositorioCargasCsv`, `ContadorLimites` (`contar(sujeto, ventana)`), `RepositorioEventosHechos` (`aprobarCapturaConEvento`, `guardarPuntoConEvento`) y `limite_api_dia` en `AmbitoClave`. Prueba de tipos en `packages/ports/src/index.test-d.ts` (o el archivo de pruebas de tipos existente).

### 2.6 Adaptadores

- [x] T046 [P] Implementar en memoria en `packages/adapters-local/src/memoria-webhooks.ts` (exportar desde `packages/adapters-local/src/index.ts`) todos los puertos de T045 salvo `ResolvedorDns`/`EmisorWebhook`, con la misma semántica que la RLS (municipalidad de la clave, CUI ajeno → `ajena`, `skip locked` simulado) y `ColaDeEnviosMemoria` (drena de forma síncrona en `avisar`). Pruebas en `packages/adapters-local/src/memoria-webhooks.test.ts`.
- [x] T047 [P] Implementar sobre PostgREST en `packages/adapters-local/src/postgrest.ts` los repositorios de T045 (`…Postgrest`), con `guardar` de `RepositorioObrasApi` llamando a `rpc/guardar_obra_api` con un JWT corto `{role: 'obravecina_api'}` firmado con `PGRST_JWT_SECRET` (nunca `service_role`), y el resto como `service_role` o con el JWT del actor según data-model.md. Pruebas en `packages/adapters-local/src/postgrest.test.ts`.
- [x] T048 [P] [AWS] Crear `packages/adapters-aws/src/obras-api.ts` con `RepositorioObrasApiAmplify`: conexión `db-js` + `pg`, transacción `begin; set local role obravecina_api; set_config('obravecina.clave_hash', …, true); set_config('obravecina.municipalidad_id', …, true); select public.guardar_obra(…); commit` con parámetros enlazados (nunca concatenados); `rollback` ante cualquier error. Ampliar `obras-api.v1.test.ts` con creada/ajena/revocada contra el stack local. Exportar desde `packages/adapters-aws/src/index.ts`.
- [x] T049 [P] Crear `packages/adapters-aws/src/webhooks.ts` con los repositorios de claves, webhooks, cargas CSV, contadores y eventos de hechos sobre la Data API (`service_role` o cliente del actor, como en `backend.ts`), con pruebas en `packages/adapters-aws/src/webhooks.test.ts`. Exportar desde `packages/adapters-aws/src/index.ts`.
- [x] T050 Escribir `tests/contrato/puertos-008.test.ts` (FR-019, SC-002): una sola batería de comportamiento para `RepositorioObrasApi`, `RepositorioClavesApi` y `RepositorioWebhooks`, que corre contra memoria siempre, contra PostgREST en `pnpm test:docker` y contra Amplify local si hay stack (patrón de `tests/contrato/puertos.ts`).
- [x] T051 Crear `server/src/webhooks/resolvedor-dns.ts` (`node:dns/promises`, A y AAAA) y `server/src/webhooks/emisor-http.ts` (`undici`: conecta a la IP dada con `servername`/`Host` del nombre, `redirect: 'manual'`, tiempo máximo, lee solo el código y descarta el cuerpo, `User-Agent: ObraVecina-Webhooks/1`), con `server/src/webhooks/emisor-http.test.ts` contra un servidor HTTPS local de prueba: 2xx → éxito, 3xx → `redireccion`, demora → `tiempo`, conexión rechazada → `red`.
- [x] T052 Escribir `server/src/webhooks/despachador.test.ts` (FR-009, FR-010, FR-011, FR-015, D-111, D-114): con memoria, `ResolvedorDns` y `EmisorWebhook` falsos: expande, toma con arriendo, resuelve y clasifica (una IP privada → `destino_no_permitido` sin llamar al emisor), firma con uno o dos secretos según `secreto_anterior_hasta`, envía con `ObraVecina-Evento`, `ObraVecina-Evento-Id`, `Idempotency-Key` y `ObraVecina-Firma`, cierra `entregado`, reprograma con `esperaAntesDeIntento` y pasa a `fallido` al vencer `webhook.reintentos_max_horas` (con entrada de auditoría `envio.fallido`); respeta un presupuesto total de tiempo.
- [x] T053 Crear `server/src/webhooks/despachador.ts` (`despachar(deps, {eventoIds?, hasta, presupuestoMs})`). Hace pasar T052.
- [x] T054 [P] Crear `packages/adapters-local/src/cola-proceso.ts` con `ColaDeEnviosProceso` (Docker): `avisar` despierta el bucle; después de cada drenaje duerme hasta el `proximo_intento_en` más cercano (sin intervalo fijo); `detener()` para el apagado. Prueba con reloj falso en `packages/adapters-local/src/cola-proceso.test.ts`.
- [x] T055 [P] Crear `packages/adapters-aws/src/cola-en-linea.ts` con `ColaDeEnviosEnLinea` (D-112): `avisar(ids)` drena esos eventos dentro del pedido con presupuesto `webhook.timeout_envio_seg` y envíos en paralelo; `drenar(hasta)` para el cron. Prueba en `packages/adapters-aws/src/cola-en-linea.test.ts`.
- [x] T056 [P] Crear `packages/adapters-gcp/src/cola-en-linea.ts` (misma estrategia que T055, depende solo de `@obravecina/ports`), exportarlo desde `packages/adapters-gcp/src/index.ts`, con prueba en `packages/adapters-gcp/src/cola-en-linea.test.ts`.
- [x] T057 Escribir `tests/contrato/cola-envios.contrato.test.ts` (FR-019, SC-002): la misma batería (un evento → un envío entregado por receptor suscrito, reintento con la misma `Idempotency-Key`, ningún envío a otra municipalidad, `drenar` idempotente) contra `ColaDeEnviosMemoria`, `ColaDeEnviosProceso`, `ColaDeEnviosEnLinea` (AWS) y la de GCP.

### 2.7 Servidor base

- [x] T058 Crear `server/src/i18n/es.ts` y `server/src/i18n/en.ts` con los `title` y `detalle` de cada `codigo` de problema (contracts/openapi.yaml `Problema.codigo` y `ErrorCampo.codigo`) y una prueba de paridad `server/src/i18n/catalogo.test.ts` (FR-022); cambiar `server/src/problema.ts` para usar `problema`/`problemaValidacion` del dominio con el idioma de `Accept-Language` (español si empieza por `es`, inglés si no), sin romper las respuestas actuales (pruebas existentes en verde).
- [x] T059 Escribir `server/src/middleware/clave-cliente.test.ts` (FR-023, FR-024, FR-025, SC-008): sin `Authorization` → 401 `sin_credencial` con `WWW-Authenticate: Bearer`; clave inexistente o revocada → 401 `clave_revocada`; clave en la URL (aunque también venga en el encabezado) → 400 `clave_en_url`; sin el alcance pedido → 403 `sin_alcance`; con clave válida el contexto `{claveId, claveHash, municipalidadId, alcances}` queda en `c.var`; `ultimo_uso_en` se marca como mucho una vez por hora; la clave nunca aparece en registros.
- [x] T060 Crear `server/src/middleware/clave-cliente.ts` (`exigirClave(alcance)` y `claveOpcional()` para lecturas). Hace pasar T059.
- [x] T061 Escribir `server/src/middleware/limites-api.test.ts` (FR-007): sujeto = HMAC con la clave rotativa `limite_api_dia` de la IP (la IP no se guarda ni se registra) o el id de la clave; límite `api.limite_sin_clave_por_min` o `api.limite_con_clave_por_min` de la municipalidad de la clave; encabezados `RateLimit-Policy` y `RateLimit`; al superar, 429 `demasiados_pedidos` con `Retry-After` en segundos hasta el fin de la ventana.
- [x] T062 Crear `server/src/middleware/limites-api.ts`. Hace pasar T061.
- [x] T063 Agregar a `server/src/contenedor.ts` las fábricas opcionales de los puertos de T045 por nube (memoria no; PostgREST para `local` y `gcp`; Amplify para `aws`), la cola según la nube (`ColaDeEnviosProceso`, `ColaDeEnviosEnLinea`, la de GCP), el resolvedor y el emisor, y la variable `OBRAVECINA_CIFRADO_WEBHOOKS` (32 bytes base64; si falta o es inválida, las fábricas de suscripciones no existen y hay aviso con el nombre de la variable, nunca su valor). Pruebas en `server/src/contenedor.test.ts`. Agregar los campos opcionales a `DependenciasV1` en `server/src/rutas/v1/dependencias.ts` y a `OpcionesPanel` en `server/src/rutas/v1/panel.ts`.
- [x] T064 Conectar en `server/src/arranque.ts` las dependencias nuevas solo si el contenedor las ofrece (patrón actual) y dejar listo el lugar de las tareas de cron de US3; prueba en `server/src/arranque.publica.test.ts` o un `server/src/arranque.api.test.ts` nuevo: sin `OBRAVECINA_CIFRADO_WEBHOOKS` no se montan las suscripciones y hay aviso.

**Checkpoint**: V-1 resuelta (o escalada), migraciones y dominio en verde, adaptadores con la misma batería de contrato.

---

## Phase 3: User Story 1 - Cargar o actualizar una obra por su CUI (Priority: P1) 🎯 MVP

**Goal**: `PUT /v1/obras/{cui}` con clave de cliente, idempotente, con concurrencia optimista y
separación por municipalidad en la RLS; claves gestionadas desde el panel.

**Independent Test**: quickstart filas 2.1 a 2.8: crear clave demo, cargar `DEMO-0002`, reenviar,
cambiar avance con `If-Match`, ver la ficha en la página pública; rechazos por datos, CUI ajeno,
clave ausente, revocada, en URL o sin alcance.

### Pruebas primero (deben fallar)

- [x] T065 [P] [US1] Escribir `server/src/rutas/v1/obras-api.test.ts` (FR-002, FR-003, FR-008, FR-023, FR-024, FR-025, SC-008): `PUT /api/v1/obras/DEMO-0002` → 201 con `ETag: "1"` y `Location`; igual otra vez → 200 `sin_cambios`; cambio con `If-Match: "1"` → 200 `actualizada` y `ETag: "2"`; `If-Match` viejo o `If-None-Match: *` sobre existente → 412 `version_distinta`; datos inválidos → 422 con todos los `errors[]` y nada guardado; CUI con formato inválido → 400 `cui_invalido`; CUI de otra municipalidad → 404 igual al de lectura de un CUI inexistente; sin `application/json` → 415; casos de clave de T059 en esta ruta; la respuesta respeta `contracts/openapi.yaml` (`ResultadoGuardar`, `Problema`).
- [x] T066 [P] [US1] Escribir `server/src/rutas/v1/panel.integracion.claves.test.ts` (FR-021, FR-023, FR-025): solo administración crea clave con alcances elegidos y la recibe una vez (las lecturas siguientes no la traen, solo `prefijo`); rotar crea otra con los mismos alcances, revoca la anterior en un paso y devuelve la nueva una vez; revocar deja de funcionar en el siguiente `PUT`; auditoría `clave_api.creada`, `clave_api.rotada`, `clave_api.revocada`; otro rol → 403; la demo crea `ovk_demo_…` y solo alcanza obras demo.
- [x] T067 [P] [US1] Escribir `apps/web/src/panel/integracion/Claves.test.tsx` (Testing Library, no E2E; FR-022, FR-025): lista con nombre, prefijo, alcances y estado; diálogo de creación que muestra la clave una sola vez con botón copiar y aviso; confirmación antes de rotar o revocar; todos los textos del catálogo es/en.

### Implementación

- [x] T068 [US1] Crear `server/src/rutas/v1/obras-api.ts` (`PUT /:cui`): `exigirClave('obras:escribir')`, límites con clave, `validarObraEntrada`, `interpretarIfMatch`, `RepositorioObrasApi.guardar` y traducción de resultados a 201/200/404/412; tras `creada` o `actualizada`, regenerar la instantánea pública si el repositorio de 007 está (como `regenerarInstantanea`), sin fallar el pedido si la regeneración falla. Montar en `server/src/app.ts` bajo `/v1/obras` sin chocar con las rutas existentes. Hace pasar T065.
- [x] T069 [US1] Crear `server/src/rutas/v1/panel.integracion.ts` con las rutas de claves (`GET/POST /integracion/claves`, `POST /integracion/claves/:id/rotar`, `POST /integracion/claves/:id/revocar`) y montarlas en `server/src/rutas/v1/panel.ts`. Revocar una clave desactiva las suscripciones que creó (data-model.md `suscripciones_webhook.estado`). Hace pasar T066.
- [x] T070 [US1] Crear `apps/web/src/panel/integracion/Claves.tsx` y su entrada en la navegación del panel (solo administración), con las claves `panel.integracion.claves.*` en `apps/web/src/i18n/es.ts` y `en.ts`. Hace pasar T067.
- [x] T071 [US1] Agregar a `tests/contrato/api-v1.contrato.test.ts` (crear) el bloque de `PUT /obras/{cui}`: cada respuesta de T065 valida con Ajv contra `server/src/contrato/openapi.v1.json`, contra memoria y PostgREST (y Amplify local si hay stack, [AWS]).

**Checkpoint**: US1 completa y probada sola (quickstart 2.1–2.8). Marco repite V-1 en preview antes de unir.

---

## Phase 4: User Story 2 - Leer el resumen y el time-lapse por CUI (Priority: P1)

**Goal**: lectura pública por CUI, proyección de la instantánea de 007, idéntica con y sin clave.

**Independent Test**: quickstart filas 2.9 a 2.12: resumen y time-lapse de `DEMO-0001` iguales a la
página pública, regla de 10, mismo cuerpo con clave, 429 con `Retry-After`.

### Pruebas primero (deben fallar)

- [x] T072 [P] [US2] Escribir `packages/domain/src/api-publica.test.ts` (FR-004, FR-005, D-120): `resumenApi(instantanea, base)` y `timeLapseApi(instantanea, codigo, base)` producen `ResumenObra` y `TimeLapse` de `contracts/openapi.yaml` (Ajv); con menos de `opinion.minimo_publicar` opiniones, `animo.pocas_opiniones: true` sin cifras; el time-lapse solo trae aprobadas, de la más antigua a la más nueva, con `reducida` y `completa`; prueba de tipos que falla si la salida admite comentario, código de caso, contacto o dato de funcionario; código de punto inexistente → `undefined`.
- [x] T073 [P] [US2] Escribir `server/src/rutas/v1/api-publica.test.ts` (FR-004, FR-006, FR-007, FR-018): `GET /api/v1/obras/DEMO-0001/resumen` y `…/puntos/K7MPQ2RX/time-lapse` → 200 sin sesión ni cookie; solo llaman a `RepositorioPaginaPublica.leer` (ningún otro puerto ni fuente oficial); `ETag` y 304 con `If-None-Match`; CUI inexistente u obra inactiva → 404; con `Authorization: Bearer` válido el cuerpo es idéntico byte a byte y solo cambia `RateLimit-Policy`; al superar el límite → 429 con `Retry-After`; no hay rutas ni límites especiales para ningún cliente.
- [x] T074 [P] [US2] Escribir `server/src/rutas/v1/api-publica.privacidad.test.ts` (FR-005, SC-007): con una instantánea sembrada con datos trampa en tablas privadas (comentarios, casos, contactos, funcionarios, fotos sin aprobar), ninguna respuesta los contiene (búsqueda de cadenas en el JSON).

### Implementación

- [x] T075 [US2] Crear `packages/domain/src/api-publica.ts` y exportarlo. Hace pasar T072.
- [x] T076 [US2] Crear `server/src/rutas/v1/api-publica.ts` (`claveOpcional()` + límites + `leer` + proyección; `Cache-Control` como la página pública) y montarlo en `server/src/app.ts` bajo `/v1/obras`. Hace pasar T073 y T074.
- [x] T077 [US2] Agregar a `tests/contrato/api-v1.contrato.test.ts` el bloque de lecturas (`ResumenObra`, `TimeLapse`, 404, 429) contra memoria y PostgREST (y Amplify local si hay stack).

**Checkpoint**: US2 completa y probada sola.

---

## Phase 5: User Story 3 - Recibir eventos firmados (Priority: P1)

**Goal**: suscripciones con SSRF, cinco eventos firmados desde el outbox, reintentos, rotación de
secreto, fallidos visibles en el panel.

**Independent Test**: quickstart filas 2.13 a 2.19 y 2.22 con el receptor de prueba.

### Pruebas primero (deben fallar)

- [ ] T078 [P] [US3] Escribir `server/src/rutas/v1/suscripciones.test.ts` (FR-015, FR-023, FR-025, D-114, D-115): `POST /api/v1/suscripciones` con `webhooks:suscribir` → 201 con `secreto` una sola vez (después `GET` no lo trae); `http://`, IP privada literal, `169.254.169.254` y un nombre cuyo `ResolvedorDns` falso devuelve `10.0.0.5` → 422 `destino_no_permitido`; `PATCH` cambia URL (revalida), tipos o desactiva; `rotar-secreto` devuelve el nuevo una vez y `rotacion_hasta = ahora + webhook.rotacion_secreto_horas`; suscripción de otra municipalidad → 404; sin alcance → 403; el secreto se guarda cifrado (la fila no contiene el texto en claro); auditoría `suscripcion.creada`, `suscripcion.secreto_rotado`, `suscripcion.desactivada`.
- [ ] T079 [P] [US3] Escribir `server/src/rutas/v1/panel.eventos.test.ts` (FR-009, FR-014, SC-004): aprobar una foto llama a `aprobarCapturaConEvento` y luego a `ColaDeEnvios.avisar` con el id del evento; crear, cambiar, desactivar o reactivar un punto (panel y propuesta aprobada) emite `punto.actualizado` con `cambio` correcto; publicar una respuesta llama a `avisar` tras `publicar_respuesta`; si `avisar` falla, la acción del panel igual responde bien (el envío queda pendiente para el cron).
- [ ] T080 [P] [US3] Escribir `server/src/rutas/cron.webhooks.test.ts` (FR-011, FR-012, FR-013, FR-021): `webhooks` drena reintentos vencidos y borra `contadores_api` viejos; `webhooks_punto_sin_fotos` emite una sola vez por punto activo sin fotos en `panel.punto_sin_fotos_dias` días, no repite en la siguiente corrida y vuelve a emitir tras una aprobación y otro periodo; `webhooks_resumen_semanal` emite en la primera corrida desde el lunes 00:00 (zona del perfil de país, `semana-lima.ts`) un evento por obra visible con clave `resumen:<obra>:<año>-W<semana>`, y no repite en la misma semana; las tres son idempotentes por ventana.
- [ ] T081 [P] [US3] Crear `tests/contrato/receptor-prueba.ts` (receptor HTTPS local que verifica firma con `verificarFirma`, registra `Idempotency-Key` y puede responder 500 las primeras N veces) y escribir `tests/contrato/webhooks.contrato.test.ts` (FR-010, FR-011, FR-026, SC-003, SC-004): los cinco tipos llegan con firma válida, cuerpo válido contra `server/src/contrato/eventos.v1.schema.json` y `Idempotency-Key`; tras dos 500 llega el tercer intento con la misma clave; durante una rotación hay dos `v1`; un evento de la demo no llega a un receptor de otra municipalidad; entrega en menos de 1 minuto con el receptor disponible.
- [ ] T082 [P] [US3] Escribir `server/src/rutas/v1/panel.integracion.envios.test.ts` (FR-011, FR-021): administración lista suscripciones (sin secretos) y envíos fallidos de su municipalidad con motivo; puede desactivar una suscripción y reintentar un fallido (vuelve a `pendiente` y se drena); otra municipalidad → 404.
- [ ] T083 [P] [US3] Escribir `apps/web/src/panel/integracion/Envios.test.tsx` (Testing Library, no E2E; FR-011, FR-022): lista de suscripciones con estado y tipos; lista de fallidos con fecha, tipo, motivo y botón reintentar; textos del catálogo es/en.

### Implementación

- [ ] T084 [US3] Cambiar `aprobarCaptura` y `crearPunto`/`cambiarEstadoPunto` (y la aprobación de propuestas que crea puntos) en `packages/adapters-local/src/postgrest.ts`, `packages/adapters-aws/src/backend.ts` y los dobles de prueba del panel para usar `rpc/aprobar_captura_con_evento` y `rpc/guardar_punto_con_evento`, devolviendo el id del evento; las pruebas existentes del panel siguen en verde.
- [ ] T085 [US3] En `server/src/rutas/v1/panel.ts` (y `server/src/rutas/v1/panel.propuestas.ts`), después de aprobar una foto, cambiar un punto o publicar una respuesta, llamar a `ColaDeEnvios.avisar(ids)` dentro del pedido; un error de la cola se registra sin datos personales y no cambia la respuesta. Hace pasar T079.
- [ ] T086 [US3] Crear `server/src/rutas/v1/suscripciones.ts` (`GET/POST /`, `GET/PATCH /:id`, `POST /:id/rotar-secreto`) con `exigirClave('webhooks:suscribir')`, `validarUrlReceptor` + `ResolvedorDns` + `clasificarIp`, `generarSecretoWebhook` + `cifrarSecreto`, y montarlo en `server/src/app.ts` bajo `/v1/suscripciones`. Hace pasar T078.
- [ ] T087 [US3] Agregar a `server/src/rutas/cron.ts` las tareas `webhooks`, `webhooks_punto_sin_fotos` y `webhooks_resumen_semanal` (cuerpos con `cuerpoEvento`, claves de data-model.md) y conectarlas en `server/src/arranque.ts`. Hace pasar T080 y T081.
- [ ] T088 [US3] Agregar a `server/src/rutas/v1/panel.integracion.ts` las rutas de suscripciones y envíos fallidos (`GET /integracion/suscripciones`, `POST /integracion/suscripciones/:id/desactivar`, `GET /integracion/envios-fallidos`, `POST /integracion/envios/:id/reintentar`). Hace pasar T082.
- [ ] T089 [US3] Crear `apps/web/src/panel/integracion/Envios.tsx` con las claves `panel.integracion.envios.*` en `apps/web/src/i18n/es.ts` y `en.ts`. Hace pasar T083.

**Checkpoint**: US3 completa; quickstart 2.13–2.19 y 2.22 pasan en Docker; en AWS local, el reintento llega con `POST /api/cron`.

---

## Phase 6: User Story 4 - Cargar obras por CSV (Priority: P2)

**Goal**: carga de obras por CSV desde el panel, con las mismas reglas que el `PUT`, por tramos y
con informe por fila.

**Independent Test**: quickstart filas 2.20 y 2.21: 20 filas con 2 errores, re-subida sin
duplicados, 500 filas en menos de 2 minutos.

### Pruebas primero (deben fallar)

- [ ] T090 [P] [US4] Escribir `packages/domain/src/csv-obras.test.ts` (FR-016, D-125, `contracts/csv-obras.md`): parser RFC 4180 (comillas, comas y saltos dentro de campos, `""`), BOM ignorado, cabecera exacta o `cabecera_invalida`, filas vacías ignoradas, CUI repetido en el archivo → `cui_repetido_en_archivo`, fila → `ObraEntrada` con `area_geojson` parseado, errores de `validarObraEntrada` con `fila` (desde 1); `TAMANO_TRAMO_CSV` = 100 y `tramo(filas, n)`.
- [ ] T091 [P] [US4] Escribir `server/src/rutas/v1/panel.cargas-csv.test.ts` (FR-016, FR-017, FR-021): `POST /api/v1/panel/integracion/cargas-csv` (solo administración) valida cabecera y procesa 100 filas; `…/:id/continuar` procesa el resto hasta `terminada` y borra `data-model.md` `cargas_csv.contenido`; informe con aceptadas, `sin_cambios` y rechazos (RFC 9457 con `fila`); la misma carga otra vez → todas `sin_cambios`, cero duplicados; CUI de otra municipalidad → `no_encontrado`; `GET …/plantilla` devuelve `server/src/contrato/plantilla-obras.csv` con `text/csv`; auditoría `carga_csv.terminada`; otro rol → 403.
- [ ] T092 [P] [US4] Crear `tests/carga/csv-500.csv` (500 obras `DEMO-1000` a `DEMO-1499`, generado por `tests/carga/generar-csv-500.ts`) y escribir `tests/carga/csv-500.test.ts` (SC-006): con PostgREST en `pnpm test:docker`, la carga completa (todos los tramos) termina en menos de 2 minutos.
- [ ] T093 [P] [US4] Escribir `apps/web/src/panel/integracion/CargasCsv.test.tsx` (Testing Library, no E2E; FR-016, FR-017, FR-022): subir archivo, barra de avance que llama a `continuar` hasta terminar, aviso al terminar, informe con filas rechazadas y su motivo, enlace a la plantilla; textos del catálogo es/en.

### Implementación

- [ ] T094 [US4] Crear `packages/domain/src/csv-obras.ts` (con la constante de protocolo `TAMANO_TRAMO_CSV` comentada como aprobada en D-125) y exportarlo. Hace pasar T090.
- [ ] T095 [US4] Agregar a `server/src/rutas/v1/panel.integracion.ts` las rutas de cargas CSV y plantilla; cada tramo aplica las filas válidas con un `guardar_obras_lote` como `authenticated` (cliente del actor). Hace pasar T091 y T092.
- [ ] T096 [US4] Crear `apps/web/src/panel/integracion/CargasCsv.tsx` con las claves `panel.integracion.csv.*` en `apps/web/src/i18n/es.ts` y `en.ts`. Hace pasar T093.

**Checkpoint**: US4 completa y probada sola.

---

## Phase 7: User Story 5 - Contrato publicado y estable (Priority: P2)

**Goal**: documento OpenAPI 3.1 publicado, validado y protegido contra cambios incompatibles; las
mismas pruebas de contrato para todos los adaptadores.

**Independent Test**: quickstart fila 2.23 y las pruebas de contrato de US5.

### Pruebas primero (deben fallar)

- [ ] T097 [P] [US5] Escribir `tests/contrato/openapi.test.ts` (FR-001, SC-001): `server/src/contrato/openapi.v1.json` valida como OpenAPI 3.1 con `@readme/openapi-parser`; todas las referencias resuelven; cada ruta montada en `server/src/app.ts` bajo `/v1/obras/{cui}` (PUT y lecturas) y `/v1/suscripciones` está en el documento y viceversa; los cinco `webhooks` existen y su esquema coincide con `eventos.v1.schema.json`.
- [ ] T098 [P] [US5] Crear `tools/contrato/compatibilidad.ts` (compara dos documentos OpenAPI: ruta, operación, campo de respuesta o valor de `enum` quitados, o campo de entrada vuelto obligatorio → incompatible) con su prueba `tests/contrato/compatibilidad-v1.test.ts` (FR-019, US5 escenario 3): contra la copia congelada `server/src/contrato/openapi.v1.base.json` pasa; con cada tipo de cambio incompatible simulado, falla.
- [ ] T099 [P] [US5] Escribir en `server/src/rutas/v1/contrato.test.ts` (FR-001): `GET /api/v1/openapi.json` devuelve el documento sin sesión, con `Cache-Control` público.

### Implementación

- [ ] T100 [US5] Crear `server/src/contrato/openapi.v1.base.json` (copia congelada del documento al cerrar US4) y `server/src/rutas/v1/contrato.ts` (`GET /openapi.json`), montado en `server/src/app.ts`. Hace pasar T097, T098 y T099.
- [ ] T101 [US5] Completar `tests/contrato/api-v1.contrato.test.ts` con suscripciones y problemas, y asegurar que la batería de T050, T057, T071, T077 y esta corre contra memoria en `pnpm test`, contra PostgREST en `pnpm test:docker` y contra Amplify local cuando hay stack ([AWS]), sin agregar workflows nuevos (revisar `.github/workflows/ci.yml`; no tocar `cron.yml`). FR-019, SC-002.

**Checkpoint**: todas las historias completas.

---

## Phase 8: Polish y build-log

- [ ] T102 [P] Completar la trazabilidad: `pnpm test --grep "FR-0"` muestra al menos una prueba con cada FR-001 a FR-027 y SC-001 a SC-004, SC-006 a SC-008 en su nombre (agregar el ID a los `it(...)` que falten); SC-005 se anota a mano en `docs/build-log.md` tras seguir `docs/integracion/README.md` desde cero.
- [ ] T103 [P] Escribir `docs/integracion/README.md` (guía corta para integradores: crear la clave en el panel, primer `PUT`, suscribirse, verificar la firma con un ejemplo en TypeScript, reintentos y límites; enlaces a `/api/v1/openapi.json` y a `server/src/contrato/`). Solo datos de demostración.
- [ ] T104 [P] Revisión de seguridad: `grep -ri "security definer" migrations/` sin resultados nuevos; ningún secreto ni clave `ovk_` real en el repositorio (gitleaks en local si está); ninguna IP, clave ni secreto en registros (`sin-ip-en-registros`, `sin-registro-de-cuerpo`); `db-js`/`pg` solo en `packages/adapters-aws`, `undici` solo en `server/src/webhooks/` (prueba o regla de ESLint de importaciones si ya existe).
- [ ] T105 Agregar a `tests/despliegue/humo-servidor.sh` la comprobación de que `GET /api/v1/openapi.json` y `GET /api/v1/obras/DEMO-0001/resumen` responden con el servidor compilado (`pnpm --filter @obravecina/server build`), sin desplegar.
- [ ] T106 Agregar una entrada «Fases de la 008» a `docs/build-log.md` con las tareas hechas, el resultado de V-1 (local y, si Marco ya lo hizo, preview), los desvíos y las filas nuevas de «Uso del skill aws-amplify» (sin mencionar el concurso).
- [ ] T107 Correr el gate completo `pnpm lint && pnpm typecheck && pnpm test && pnpm test:db`, `aws amplifygen3 local db lint` y la validación de `quickstart.md` (filas que aplican en local); `pnpm test:docker` queda para CI si esta máquina no tiene Docker. Actualizar el checklist de seguimiento para 009 en `specs/008-api-webhooks/checklists/requirements.md` si algún valor cambió.

---

## Dependencias y orden de ejecución

### Entre fases

- **Setup (1)**: sin dependencias.
- **Fundacional (2)**: depende de Setup. **Bloquea todas las historias.** Dentro: V-1 (T008–T011)
  primero; si T011 se detiene, solo se bloquean las tareas [AWS] (T010, T011, T048 y las partes
  Amplify de T071, T077, T101).
- **US1 (3)**: depende de Fundacional. Es el MVP.
- **US2 (4)**: depende de Fundacional (límites, clave opcional); independiente de US1.
- **US3 (5)**: depende de Fundacional y de US1 (claves y `panel.integracion.ts`).
- **US4 (6)**: depende de Fundacional (`guardar_obras_lote`, `validarObraEntrada`) y de
  `panel.integracion.ts` de US1.
- **US5 (7)**: depende de US1 a US4 (rutas montadas y copia congelada al final).
- **Polish (8)**: depende de las historias deseadas.

### Orden fino

- Pruebas de cada bloque antes de su implementación; deben fallar primero (principio VIII).
- Migraciones en orden: `…6000` (T004), `…6100` (T009), `…6200` (T019), `…6300` (T020), `…6400`
  (T021), `…6500` (T022), `…6600` (T023), `…6700` (T024), `…6800` (T025).
- Dominio: T028 (`problema`) antes de T030 y T032; T030 antes de T032; T036 antes de T052;
  T038, T040 y T042 antes de T053.
- T045 (puertos) antes de T046–T049 y de T051–T056; T053 antes de T054–T057.
- `server/src/app.ts`: T068 → T076 → T086 → T100 (mismo archivo, sin [P]).
- `server/src/rutas/v1/panel.integracion.ts`: T069 → T088 → T095 (mismo archivo).
- `server/src/arranque.ts`: T064 → T087. `server/src/rutas/cron.ts`: T087.
- `tests/contrato/api-v1.contrato.test.ts`: T071 → T077 → T101.
- `apps/web/src/i18n/es.ts` y `en.ts`: T002, T070, T089 y T096 tocan los mismos dos archivos; sus
  [P] solo valen entre ramas de trabajo distintas.

### Oportunidades de paralelismo

- Setup: T002, T003, T006 y T007 tras T001.
- Fundacional: T012–T018 juntos; pares de dominio (T027, T029, T031, T033, T035, T037, T039,
  T041, T043) juntos; T046–T049 juntos tras T045; T054–T056 juntos tras T053.
- US1: T065–T067 juntos. US2: T072–T074 juntos. US3: T078–T083 juntos. US4: T090–T093 juntos.
  US5: T097–T099 juntos.
- Con equipo: US2 en paralelo con US1 tras Fundacional.

### Ejemplo de paralelismo (Fundacional, pruebas de base)

```text
T012 tests/db/claves_api.test.sql
T013 tests/db/obras_api_rls.test.sql
T014 tests/db/webhooks.test.sql
T015 tests/db/eventos_hechos.test.sql
T016 tests/db/contadores_api.test.sql
T017 tests/db/cargas_csv.test.sql
T018 tests/db/webhooks_demo.test.sql
```

### Ejemplo de paralelismo (US3)

```text
T078 server/src/rutas/v1/suscripciones.test.ts
T079 server/src/rutas/v1/panel.eventos.test.ts
T080 server/src/rutas/cron.webhooks.test.ts
T081 tests/contrato/webhooks.contrato.test.ts
T082 server/src/rutas/v1/panel.integracion.envios.test.ts
T083 apps/web/src/panel/integracion/Envios.test.tsx
```

## Estrategia de implementación

### Lotes sugeridos

| Lote | Tareas | Contenido |
|---|---|---|
| 1 | T001–T007 | Setup y parámetros |
| 2 | T008–T011 | V-1 (parar aquí si falla en AWS) |
| 3 | T012–T026 | Pruebas de base y migraciones |
| 4 | T027–T044 | Dominio |
| 5 | T045–T057 | Puertos, adaptadores, despachador y colas |
| 6 | T058–T064 | Servidor base |
| 7 | T065–T071 | US1 (MVP) |
| 8 | T072–T077 | US2 |
| 9 | T078–T089 | US3 |
| 10 | T090–T096 | US4 |
| 11 | T097–T101 | US5 |
| 12 | T102–T107 | Polish y build-log |

- **MVP (US1)**: Setup + Fundacional + US1. Parar y validar con quickstart 2.1–2.8; Marco repite
  V-1 en preview antes de unir.
- **Incremental**: US2 → US3 completan el valor P1; luego US4 y US5. Cada historia se prueba sola.
- **Un PR por lote o grupo de lotes**, con `pnpm lint`, `pnpm typecheck`, `pnpm test` y
  `pnpm test:db` en verde. No se despliega ni se corre ningún script de Marco.
