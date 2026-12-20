# Implementation Plan: Contrato de API y webhooks

**Branch**: `008-api-webhooks` | **Date**: 2026-12-19 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/008-api-webhooks/spec.md` (con las clarificaciones de
2026-12-14 y 2026-12-19).

## Summary

008 convierte a ObraVecina en un plug-in integrable: una API REST `/v1` descrita en OpenAPI 3.1,
con `PUT /v1/obras/{cui}` para cargar obras (también por CSV desde el panel), lectura pública del
resumen y del time-lapse por CUI, y cinco eventos firmados con HMAC-SHA256.

Enfoque técnico:

- **Outbox transaccional** sobre la tabla `eventos_salida` que ya existe (004): cada hecho escribe
  su evento en la misma función SQL; `envios_webhook` guarda un envío por receptor con reintentos.
  Un puerto `ColaDeEnvios` decide cuándo drenar: en memoria (pruebas), con un proceso largo
  (Docker) o **en línea, dentro del mismo pedido y antes de responder, más la tarea de cron**
  (AWS Amplify y GCP), sin infraestructura nueva ni cambios en el empaquetado de `adapter-nodejs`
  (research.md D-109 a D-112).
- **Claves de cliente con RLS y sin `SECURITY DEFINER`**: la clave se guarda como `sha256`; el
  servidor llama por la Data API, como `anon` (`rolbypassrls = false`), a funciones
  `SECURITY INVOKER` que fijan con `set_config(..., true)` el hash de la clave; las políticas por
  operación vuelven a comprobar en la base que la clave existe, está activa, tiene el alcance y es
  de esa municipalidad (D-113, revisada tras V-1: sin `CREATE ROLE`, sin `SET ROLE`). V-1 pasó en
  el stack local; falta repetirla en un preview que despliega Marco antes de unir US1.
- **Dominio puro** para la validación SSRF, el GeoJSON `Polygon`, la firma, la concurrencia
  optimista y los problemas RFC 9457 (D-114, D-116, D-122 a D-124).
- La lectura pública es una **proyección de la instantánea de 007**: mismas reglas de privacidad
  por construcción (D-120).

## Technical Context

**Language/Version**: TypeScript estricto (Node ≥ 24, `engines` de la raíz), SQL de PostgreSQL 17 (imagen de `tests/docker`; PostgREST v13).

**Primary Dependencies**: Hono (API), React + Vite (panel), `@aws-amplifygen3/backend-client-js`
(Data API), `@aws-amplifygen3/db-js` + `pg` (nueva, solo en `packages/adapters-aws`, para la
transacción con `set local role`), `undici` (nueva en `server`: emisor HTTP con IP fijada), WebCrypto (HMAC, AES-GCM,
SHA-256). De desarrollo: `@readme/openapi-parser` (validar OpenAPI 3.1), `ajv` 2020 (ya instalado).

**Storage**: PostgreSQL de Amplify Gen 3 (AWS) y PostgreSQL + PostgREST (Docker y GCP). Tablas
nuevas: `claves_api`, `suscripciones_webhook`, `envios_webhook`, `avisos_punto_sin_fotos`,
`contadores_api`, `cargas_csv`; columnas nuevas en `obras` y `eventos_salida`.

**Testing**: Vitest (dominio, servidor, contrato), pruebas SQL en `tests/db` (RLS y funciones),
`tests/docker` (PostgREST), stack local de Amplify, Playwright para el panel de integración.

**Target Platform**: Amplify Gen 3 con `adapter-nodejs` (ruta `/api`), Cloud Run (GCP) y Docker.

**Project Type**: Web (monorepo pnpm: `apps/web`, `server`, `packages/*`).

**Performance Goals**: 99 % de eventos entregados en menos de 1 minuto con el receptor disponible
(SC-004); CSV de 500 obras en menos de 2 minutos (SC-006); lecturas servidas desde la instantánea
(sin consultas pesadas por pedido).

**Constraints**: sin procesos de fondo ni colas en Amplify; cron solo cada `cron.intervalo_horas`
(ADR 0009); plan gratuito (principio VII); ningún SDK de nube fuera de `packages/adapters-*`;
ninguna IP guardada; todos los números de comportamiento en el catálogo.

**Scale/Scope**: municipalidades de decenas de obras, decenas de suscripciones por municipalidad,
cientos de eventos por día por instalación.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principio | Cómo lo cumple el diseño | Estado |
|---|---|---|
| I. Privacidad primero | Lecturas y eventos solo con datos de la instantánea pública; prueba de campos excluidos (SC-007); límites por HMAC con clave rotativa, ninguna IP guardada; el cuerpo de la respuesta del receptor no se guarda | ✅ |
| II. Vecinos sin cuenta | Las claves son de municipalidades, no de vecinos; el panel de integración exige sesión con doble factor salvo la excepción de demo, que solo alcanza a su municipalidad | ✅ |
| III. Seguridad verificable | RLS con política por operación y rol en cada tabla nueva, también para `obravecina_api`; `anon` no escribe; permisos validados en servidor **y** en la base (hash dentro de la política); SSRF con IP fijada; secretos cifrados; ASVS V4/V13 (API) y V12 (SSRF) | ✅ |
| IV. La IA ayuda, no decide | La 008 no usa IA | ✅ N/A |
| V. Sentimiento sobre la obra | `animo` con `opinion.minimo_publicar`, sin cifras por debajo | ✅ |
| VI. Abierto y portable | Puertos `ColaDeEnvios`, `RepositorioWebhooks`, `RepositorioObrasApi`, `ResolvedorDns`, `EmisorWebhook`; adaptadores en `adapters-local`, `adapters-aws`, `adapters-gcp`; mismas pruebas de contrato para todos | ✅ |
| VII. Costo controlado | Sin servicios nuevos de AWS; despacho en el mismo cómputo | ✅ |
| VIII. Pruebas primero | Firma, idempotencia, SSRF, permisos por municipalidad y límites con pruebas antes de implementar; cada FR con prueba que cita su ID | ✅ (se verifica en tareas) |
| IX. Bilingüe | Textos del panel en `es.ts`/`en.ts`; `title`/`detalle` de los problemas en catálogo es/en del servidor según `Accept-Language` | ✅ |
| X. Solo demo | CUI `DEMO-…`, claves `ovk_demo_…`, dominios `*.example` | ✅ |
| XI. Amplify según su skill | Migraciones con marca de tiempo, aditivas, sin `SECURITY DEFINER`, `search_path = ''`; `db lint` en CI; preview antes de producción | ✅ con V-1 (abajo) |
| XII. Agentes con límites | El plan no despliega; V-1 en preview y la variable `OBRAVECINA_CIFRADO_WEBHOOKS` las hace Marco | ✅ |
| XIII. Configurable | 3 parámetros nuevos + 5 del inventario de 009 entran al catálogo; la curva de esperas se deriva de parámetros (D-119) | ✅ con una nota (Complexity Tracking) |

**Resultado del gate (antes de Phase 0)**: pasa. Riesgo que se materializó: Amplify no deja crear
ni asumir el rol `obravecina_api` desde `amplify_admin` (V-1 falló dos veces en local). D-113 se
revisó para usar `anon` + funciones `SECURITY INVOKER` por la Data API, sin atajos
(research.md D-113; checklists/verificacion-v1.md).

**Re-check después de Phase 1**: pasa. El modelo de datos tiene políticas por operación para los
tres roles en cada tabla nueva; ninguna función nueva usa `SECURITY DEFINER`; el reinicio de demo
sigue como `service_role` y no emite eventos por construcción (D-110); los contratos no exponen
campos fuera de la página pública.

## Project Structure

### Documentation (this feature)

```text
specs/008-api-webhooks/
├── plan.md                    # Este archivo
├── research.md                # D-109 a D-129 y verificación V-1
├── data-model.md              # Tablas, rol, políticas, funciones y migraciones
├── quickstart.md              # Validación de punta a punta
├── contracts/
│   ├── openapi.yaml           # OpenAPI 3.1: lectura pública, PUT de obras, suscripciones, webhooks
│   ├── eventos.md             # Firma, entrega, reintentos y versionado de eventos
│   ├── eventos.schema.json    # JSON Schema 2020-12 del cuerpo de cada evento
│   ├── csv-obras.md           # Formato del CSV, informe y rutas del panel
│   └── plantilla-obras.csv    # Plantilla con una fila de demostración
├── checklists/requirements.md # (de /speckit.specify)
└── tasks.md                   # Lo crea /speckit.tasks (no este comando)
```

### Source Code (repository root)

```text
packages/domain/src/
├── webhooks/
│   ├── firma.ts                 # firmar / verificarFirma (HMAC-SHA256, doble v1)
│   ├── url-receptor.ts          # validarUrlReceptor, clasificarIp (SSRF)
│   ├── cuerpo-evento.ts         # sobre schema_version 1 por tipo, sin datos privados
│   └── esperas.ts               # curva de reintentos derivada de parámetros
├── obras-api.ts                 # validarObraEntrada, forma canónica y hash, If-Match
├── api-publica.ts               # resumenApi / timeLapseApi desde InstantaneaPublica
├── problema.ts                  # problemas RFC 9457 y errors[]
├── geo.ts                       # + validarAreaGeoJson (Polygon WGS84, vértices, km²)
└── configuracion/catalogo.ts    # + 8 claves (D-127)

packages/ports/src/index.ts      # + RepositorioObrasApi, RepositorioClavesApi, RepositorioWebhooks,
                                 #   ColaDeEnvios, ResolvedorDns, EmisorWebhook, RepositorioCargasCsv,
                                 #   ContadorLimites; AmbitoClave + 'limite_api_dia'

packages/adapters-local/src/
├── memoria-webhooks.ts          # ColaDeEnviosMemoria y repositorios en memoria
├── cola-proceso.ts              # ColaDeEnviosProceso (Docker)
└── postgrest.ts                 # + repositorios de 008; JWT role obravecina_api para guardar_obra_api

packages/adapters-aws/src/
├── obras-api.ts                 # db-js + pg: begin / set local role / set_config / guardar_obra
├── webhooks.ts                  # RepositorioWebhooksAmplify (Data API, service_role)
└── cola-en-linea.ts             # ColaDeEnviosEnLinea

packages/adapters-gcp/src/
└── cola-en-linea.ts             # misma estrategia sobre PostgREST

server/src/
├── contrato/openapi.v1.json     # documento publicado en /api/v1/openapi.json
├── webhooks/
│   ├── despachador.ts           # expandir, tomar, resolver, validar IP, firmar, enviar, cerrar
│   ├── emisor-http.ts           # undici con IP fijada, sin redirecciones, timeout
│   └── resolvedor-dns.ts        # node:dns (A + AAAA)
├── middleware/
│   ├── clave-cliente.ts         # Bearer, rechazo de clave en URL, alcance
│   └── limites-api.ts           # RateLimit / Retry-After
├── i18n/{es,en}.ts              # títulos y detalles de problemas
├── rutas/v1/
│   ├── obras-api.ts             # PUT /v1/obras/:cui
│   ├── api-publica.ts           # GET resumen y time-lapse
│   ├── suscripciones.ts         # /v1/suscripciones
│   └── panel.integracion.ts     # claves, envíos fallidos, cargas CSV, plantilla
├── rutas/cron.ts                # + tareas webhooks, webhooks_punto_sin_fotos, webhooks_resumen_semanal
├── contenedor.ts                # + adaptadores y OBRAVECINA_CIFRADO_WEBHOOKS
└── arranque.ts                  # monta lo nuevo solo si el contenedor lo ofrece (patrón actual)

apps/web/src/
├── panel/integracion/           # pantallas de claves, suscripciones, fallidos, CSV
└── i18n/{es,en}.ts              # + claves panel.integracion.* y parametros.<clave>

migrations/20261219006000 … 20261219006800_*.sql   # ver data-model.md

tests/
├── contrato/{openapi,api-v1.contrato,compatibilidad-v1}.test.ts, receptor-prueba.ts
├── db/{claves_api,obras_api_rls,webhooks,webhooks_demo,contadores_api,cargas_csv}.test.sql
└── e2e/panel-integracion.spec.ts
```

**Structure Decision**: se mantiene el monorepo existente. Lo puro va a `packages/domain`, las
interfaces a `packages/ports`, cada nube a su `packages/adapters-*`, los casos de uso y rutas a
`server`, y el panel a `apps/web`. El emisor HTTP y el resolvedor DNS viven en `server` porque son
Node puro, no SDK de nube.

## Decisiones clave (resumen; detalle en research.md)

1. **Outbox** (D-109, D-110): `eventos_salida` + `envios_webhook`; eventos solo desde funciones
   explícitas, nunca disparadores.
2. **Worker en Amplify** (D-111, D-112): `ColaDeEnviosEnLinea` drena en el mismo pedido antes de
   responder, con presupuesto `webhook.timeout_envio_seg`, y la tarea de cron `webhooks` hace los
   reintentos. Arriendo con `for update skip locked`.
3. **RLS con `anon` y `set_config`** (D-113 revisada): Data API como `anon`, función
   `SECURITY INVOKER` que fija el hash en `set_config(..., true)`, política de `anon` que relee
   `claves_api`. V-1 pasó en local; pendiente en preview (Marco).
4. **SSRF** (D-114): `https` solo, clasificación pura de IP (v4, v6 y v4 escondida), DNS al
   suscribir y en cada envío, conexión a la IP validada, sin redirecciones, timeout.
5. **Contratos** (D-116, D-117, D-124, D-126): OpenAPI 3.1 con `webhooks`, JSON Schema de eventos,
   RFC 9457 con `errors[]`, pruebas de compatibilidad contra una copia congelada.

## Seguimiento para 009

No se edita `specs/009` en esta fase. Checklist para que la 009 lo incorpore a su inventario de
parámetros:

- [ ] `webhook.timeout_envio_seg` · 10 s · 2–10 s · instalación · sin sentido de privacidad ·
      008 Clarificaciones (SSRF), D-112, D-114
- [ ] `obra.area_max_vertices` · 500 · 4–2000 · instalación · — · 008 Clarificaciones (área), D-123
- [ ] `obra.area_max_km2` · 25 (decimal) · 0,01–500 · instalación · — · 008 Clarificaciones
      (área), D-123
- [ ] Confirmar que las 5 filas ya inventariadas (`webhook.reintentos_max_horas`,
      `webhook.rotacion_secreto_horas`, `webhook.tolerancia_marca_tiempo_min`,
      `api.limite_sin_clave_por_min`, `api.limite_con_clave_por_min`) citan D-127.

## Complexity Tracking

| Punto a revisar | Por qué se necesita | Alternativa más simple descartada porque |
|---|---|---|
| Tráfico de la API como `anon` con funciones `SECURITY INVOKER` que fijan el contexto de la clave (sustituye al rol propio, que Amplify no deja crear) | Sin rol limitado, la separación por municipalidad la garantiza la RLS de `anon` exigiendo el hash de la clave dentro de la política (FR-008) | `service_role` + filtro en servidor: no cumple FR-008 ni el principio III; `SECURITY DEFINER`: prohibido; rol propio: `amplify_admin` no puede crearlo ni asumirlo (V-1) |
| Tamaño de tramo del CSV (100 filas) como constante de protocolo, fuera del catálogo | Partir el trabajo en pedidos cortos sin procesos de fondo | Un parámetro más: el alcance de 008 fija solo tres nuevos; no cambia lo que se acepta ni lo que ven los vecinos. Marco confirma o pide moverlo a 009 |
| Variable secreta nueva `OBRAVECINA_CIFRADO_WEBHOOKS` | Cifrar en reposo los secretos de firma, que no se pueden guardar como hash | Guardarlos en claro: un volcado de la base los entregaría |
