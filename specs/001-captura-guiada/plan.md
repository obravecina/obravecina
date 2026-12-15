# Implementation Plan: Captura guiada

**Branch**: `001-captura-guiada` | **Date**: 2026-12-14 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/001-captura-guiada/spec.md`

## Summary

El vecino abre un punto de foto desde su QR o desde el mapa, sin cuenta, y toma una foto
repetible guiada por ubicación, rumbo, inclinación y la silueta de la última foto aprobada. La
foto se dispara sola al alinearse y pasa al difuminado (002). La PWA en React valida el radio, el
servidor Hono vuelve a validarlo y descarta la ubicación, aplica una captura por teléfono, punto
y día con un identificador anónimo que rota, y entrega un POST firmado para subir la foto ya
difuminada a la cuarentena de un bucket S3 privado. Todo corre en una app de Amplify Gen 3 en
`us-east-2`, detrás de puertos y adaptadores.

Este plan también fija la **base común del proyecto** ([research.md](./research.md), D-01 a
D-16), que reutilizan los planes de 002 a 008.

## Technical Context

**Language/Version**: TypeScript ~6.0 (estricto) sobre Node.js 24.

**Primary Dependencies**:

- **Web**: React 19, Vite 8, vite-plugin-pwa (Workbox), i18next con react-i18next, idb y MapLibre
  GL con PMTiles.
- **API**: Hono 5 con `@hono/node-server`, servida por `@aws-amplifygen3/adapter-nodejs` en
  `/api`.
- **Adaptadores AWS**: `@aws-amplifygen3/backend-client-js`, `@aws-amplifygen3/auth-js`,
  `@aws-sdk/client-s3` y `@aws-sdk/s3-presigned-post`, y el Vercel AI SDK (`ai`) con
  `@ai-sdk/amazon-bedrock`.
- **Adaptadores GCP** (hasta el 20 de diciembre, solo la IA): `ai` con
  `@ai-sdk/google-vertex` (D-10).
- **Adaptadores locales**: PostgREST, SeaweedFS y `better-auth` sobre PostgreSQL en Docker (D-18).
- **Elección de adaptadores**: por puerto, con `OBRAVECINA_NUBE` como valor por defecto (D-05).

**Storage**:

- PostgreSQL del backend de Amplify, con migraciones en `migrations/` y RLS (D-03).
- Bucket S3 privado por la integración `s3`, con URL firmadas (D-08).
- IndexedDB en el teléfono (cola de envío, preferencias).

**Testing**: Vitest con happy-dom, fast-check, pgTAP en Docker, Playwright y pruebas de contrato
por adaptador (D-14).

**Target Platform**:

- PWA en Chrome para Android de gama media y Safari para iOS 17 o superior.
- Servidor Node 24 en el cómputo de Amplify Gen 3, región `us-east-2`, perfil `obravecina`.
- La misma API corre en Cloud Run (GCP) y en Docker.

**Project Type**: Aplicación web (PWA más API) en un monorepo pnpm.

**Performance Goals**:

- Ficha del punto lista en menos de 5 s con 4G (SC-005).
- Bucle de alineación de unas 8 evaluaciones por segundo en un Android de gama media.
- Captura en menos de 60 s con brújula (SC-001) y en menos de 90 s solo con silueta (SC-002).

**Constraints**:

- La ubicación nunca se guarda (FR-004).
- Funciona sin conexión hasta `captura.envio_pendiente_max_horas` (FR-018).
- Sin realidad aumentada (FR-011).
- Cuerpo de cada pedido a la API: 6 MB como máximo; la foto va directo a S3.
- Sin PostGIS (D-06); sin cron en Amplify (D-11).
- WCAG 2.2 AA; bilingüe es/en.

**Scale/Scope**: Piloto de demostración con 1 a 3 municipalidades, decenas de obras, unos 10
puntos por obra y cientos de capturas por semana. Siete pantallas para el vecino.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

Constitución 3.3.0.

| Principio | Cómo lo cumple este plan | Estado |
|---|---|---|
| I. Privacidad primero | La foto sube solo después del difuminado (002); la ubicación se valida y se descarta, sin columnas ni registros (D-22); el identificador anónimo rota y la clave se borra (D-07); aviso de privacidad (D-26). | ✅ |
| II. Vecinos sin cuenta | Captura sin sesión; los límites usan el identificador anónimo. | ✅ |
| III. Seguridad verificable | RLS y grants en cada tabla, `anon` sin escritura, validación en el servidor y bucket privado con TLS; pgTAP lo prueba. | ✅ |
| IV. La IA ayuda, no decide | Esta especificación no usa IA. | ✅ n/a |
| V. Sentimiento sobre la obra | Esta especificación no tiene opiniones. | ✅ n/a |
| VI. Abierto y portable | Dominio y puertos sin SDK de nube ni de IA; adaptador elegido por puerto (D-05); prompts, validación y gasto de la IA en el núcleo (D-10); identidad detrás de un puerto que llena `auth.uid()` en todas las plataformas (D-18); infraestructura por plataforma (D-19, ADR 0012); geometría en el dominio (D-06). | ✅ |
| VII. Costo controlado | Plan gratuito, subida directa a S3, mapas sin teselas de pago (D-15, D-23). | ✅ |
| VIII. Pruebas primero | Límites (FR-017), ubicación descartada (FR-004) y permisos RLS con pruebas escritas antes; cada FR con su prueba. | ✅ |
| IX. Bilingüe, claro y accesible | Catálogos es/en, regla de lint, axe en Playwright y guía con dos canales (FR-015). | ✅ |
| X. Solo datos de demostración | Semillas de demostración (D-16). | ✅ |
| XI. Amplify como lo indican AWS y su skill | Gen 3 según el skill `aws-amplify`; migraciones con `(select auth.uid())`; `db lint` en el CI; `preview` antes de producción. | ✅ |
| XII. Agentes con límites | El plan no despliega; crear el bucket, conectar integraciones y desplegar quedan para Marco. | ✅ |
| XIII. Configurable con valores seguros | Cada número de comportamiento se lee del catálogo de parámetros (001/research.md D-17) por su clave; las pruebas usan los valores por defecto del catálogo, no literales. | ✅ |
| Flujo de desarrollo | Solo el workflow de cron del ADR 0009 se suma al CI. | ✅ |

**Resultado**: pasa sin excepciones. Re-evaluado después de la fase 1: sin cambios.

## Project Structure

### Documentation (this feature)

```text
specs/001-captura-guiada/
├── plan.md
├── research.md          # decisiones comunes D-01 a D-19 y propias D-20 a D-26
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── captura.openapi.yaml
│   └── pantallas.md
└── tasks.md             # /speckit-tasks
```

### Source Code (repository root)

```text
amplify.jsonc                      # app, build con adapter-nodejs, spa_fallback, backend.auth
platform/                          # infraestructura por plataforma (D-19, ADR 0012)
├── aws/README.md                  # apunta a amplify.jsonc
├── gcp/                           # HCL para Terraform u OpenTofu (después del 20)
└── docker/                        # compose.yaml, auth.sql, identidad.sql, postgrest/
migrations/                        # SQL con grants, RLS y políticas
.github/workflows/
├── ci.yml
└── cron.yml                       # ADR 0009
apps/web/src/
├── i18n/                          # catálogos es/en (existe)
├── punto/                         # /p/:codigo y llegada
├── captura/                       # cámara guiada, disparo, aviso "No ingreses a la obra"
├── sensores/                      # ubicación, orientación, inclinación, modo de guía
├── workers/alineacion.worker.ts   # bordes y coincidencia con la silueta
├── cola/                          # IndexedDB, reintentos, Pendientes
├── privacidad/                    # aviso versionado
└── mapa/                          # P3
server/src/
├── app.ts                         # Hono con basePath /api, cabeceras de seguridad
├── contenedor.ts                  # un adaptador por puerto; OBRAVECINA_NUBE por defecto (D-05)
├── middleware/sin-registro-de-cuerpo.ts
├── rutas/v1/puntos.ts
├── rutas/v1/capturas.ts
└── rutas/cron.ts
packages/domain/src/
├── geo.ts                         # haversine, radio con margen, rumbo, ángulos
├── identificador-rotativo.ts
├── captura.ts                     # tolerancias y plazos del catálogo (D-17), modo de guía
├── ia/                            # prompts, esquemas, precios y gasto (D-10; lo llenan 004 y 006)
└── opiniones.ts                   # existe
packages/ports/src/index.ts        # RepositorioPuntos, RepositorioCapturas, AlmacenFotos,
                                   # ProveedorClaves, LlmProvider, Notificador, Reloj
packages/adapters-aws/src/         # backend de Amplify (datos e identidad), S3, Bedrock
packages/adapters-gcp/src/         # Vertex AI; Cloud SQL y Cloud Storage después del 20
packages/adapters-local/src/       # memoria, IA fija, PostgREST, SeaweedFS y Better Auth en Docker
tests/
├── e2e/                           # Playwright
├── db/                            # pgTAP
└── contrato/                      # una batería por puerto, contra cada adaptador (D-14)
```

**Structure Decision**: Se mantiene el monorepo actual (`apps/web`, `server`, `packages/*`). Se
agregan `migrations/` y `amplify.jsonc` en la raíz, como pide el skill, y `tests/` para las
pruebas que cruzan paquetes. Las pruebas unitarias viven junto a su código (`*.test.ts`).

## Prerrequisitos fuera del código (los hace Marco)

1. Crear la app con `aws amplifygen3 create --name obravecina` en `us-east-2`.
2. Crear el bucket privado, con su cifrado, la política de TLS y el ciclo de vida de
   `cuarentena/`, y conectarlo con `integration connect s3` (D-08).
3. Confirmar que el perfil `us.amazon.nova-2-lite-v1:0` existe en `us-east-2` antes de conectar
   `bedrock` (D-10, ADR 0010).
4. Cargar `CRON_SECRET` en GitHub Secrets y como secreto del entorno (D-11).
5. Solo para correr a mano la prueba de contrato de Vertex AI: un proyecto de GCP con Vertex AI
   activado y una cuenta de servicio con permiso para invocar modelos, cuya credencial queda
   como secreto del entorno, nunca en el repositorio (D-10, docs/adaptadores.md).

Ningún agente hace estos pasos (principio XII).

## Complexity Tracking

Sin violaciones de la constitución que justificar.
