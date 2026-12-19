# Quickstart: validar la 008 de punta a punta

Guía de validación, no de implementación. Los detalles están en
[contracts/](./contracts/), [data-model.md](./data-model.md) y [research.md](./research.md).
Solo datos de demostración (principio X). Ningún paso despliega, promueve ni borra datos fuera del
stack local (principio XII): lo marcado **(Marco)** lo hace él.

## Requisitos

- Stack local: `pnpm install`, Docker (PostgreSQL + PostgREST + SeaweedFS, `tests/docker/ejecutar.sh`)
  y el stack local de Amplify (`aws amplifygen3 local …`).
- Variables nuevas del servidor (en `.env.local`, nunca en el repositorio):
  `OBRAVECINA_CIFRADO_WEBHOOKS` (32 bytes base64; en local se genera con
  `openssl rand -base64 32`). **(Marco)** crea la misma como secreto del entorno `preview`.
- Un receptor de prueba local: `tests/contrato/receptor-prueba.ts` (lo crea la implementación)
  escucha en `https://localhost:<puerto>` con certificado propio y anota encabezados, firma
  verificada y clave de idempotencia. El validador SSRF no tiene excepciones: las pruebas inyectan
  un `ResolvedorDns` falso que devuelve una IP pública de documentación y un `EmisorWebhook` que
  la dirige al receptor local. Ningún interruptor de entorno debilita la validación.

## 0 · Verificación de arranque V-1 (bloqueante en AWS)

| # | Paso | Resultado esperado |
|---|---|---|
| 0.1 | `aws amplifygen3 local migration apply` con `20261219006100_rol_api.sql` | Aplica sin error; `select rolbypassrls from pg_roles where rolname = 'obravecina_api'` → `f` |
| 0.2 | Prueba `packages/adapters-aws/src/obras-api.v1.test.ts` (conexión `db-js` local: `set local role obravecina_api`) | Pasa; una `select` de otra municipalidad devuelve 0 filas |
| 0.3 | `aws amplifygen3 local db lint` | Sin advertencias nuevas |
| 0.4 | **(Marco)** despliega un preview y corre la misma prueba contra él | Pasa. Si 0.1–0.4 fallan: se detiene US1 en AWS y se escala (research.md V-1) |

## 1 · Pruebas automáticas (primero en lo crítico, FR-020)

```bash
pnpm lint && pnpm typecheck
pnpm test                                    # dominio, puertos, servidor, contrato en memoria
tests/db/ejecutar.sh                         # RLS, rol obravecina_api, reinicio demo
tests/docker/ejecutar.sh                     # contrato contra PostgREST
```

| Área | Pruebas (citan su FR) | Esperado |
|---|---|---|
| Firma | `packages/domain/src/webhooks/firma.test.ts` | Vectores fijos; doble `v1` en rotación; tolerancia de marca de tiempo (FR-010, FR-015) |
| SSRF | `packages/domain/src/webhooks/url-receptor.test.ts` | Rechaza `http:`, credenciales en URL, cada rango de D-114, IPv4 escondida en IPv6; acepta IP pública |
| Área | `packages/domain/src/geo.area-api.test.ts` | Polígono abierto, autointersección, demasiados vértices, demasiada superficie → error por campo (FR-003) |
| Obra | `packages/domain/src/obras-api.test.ts` | Errores por campo como punteros JSON; hash canónico estable (FR-002, FR-003) |
| Privacidad | `packages/domain/src/webhooks/cuerpo-evento.test.ts`, `server/src/rutas/v1/api-publica.privacidad.test.ts` | Ningún campo excluido en eventos ni lecturas (FR-005, FR-014, SC-007) |
| RLS | `tests/db/claves_api.test.sql`, `tests/db/obras_api_rls.test.sql` | Clave ajena, revocada, sin alcance o municipalidad que no coincide con el hash → 0 filas escritas (FR-008, SC-008) |
| Demo | `tests/db/webhooks_demo.test.sql` | Tras `reiniciar_demostracion()`: 0 claves, suscripciones, envíos y eventos de la demo; ningún evento nuevo |
| Contrato | `tests/contrato/openapi.test.ts`, `api-v1.contrato.test.ts`, `compatibilidad-v1.test.ts` | OpenAPI 3.1 válido; memoria, PostgREST y Amplify local cumplen el documento; un cambio incompatible falla (FR-019, SC-001, SC-002) |

## 2 · Escenarios manuales en el stack local

Base: `http://localhost:<puerto>/api/v1`. La clave de demostración se crea en el panel
(Entrar como funcionario de demostración → Integración → Claves).

| # | Escenario (spec) | Pedido | Esperado |
|---|---|---|---|
| 2.1 | US1-6 | Crear una clave con `obras:escribir` y `webhooks:suscribir` | Se ve una vez (`ovk_demo_…`); entrada en la auditoría |
| 2.2 | US1-1 | `PUT /obras/DEMO-0002` con el ejemplo de `ObraEntrada` | `201`, `resultado: creada`, `ETag: "1"` |
| 2.3 | US1-2 | Mismo `PUT` otra vez | `200`, `resultado: sin_cambios`, `ETag: "1"` |
| 2.4 | US1 | `PUT` con `avance_pct: 50` e `If-Match: "1"` | `200`, `actualizada`, `ETag: "2"`; la ficha de `/obras/DEMO-0002` lo muestra tras la regeneración |
| 2.5 | Concurrencia | `PUT` con `If-Match: "1"` | `412`, `codigo: version_distinta` |
| 2.6 | US1-3 | `PUT` con un anillo abierto y `monto` negativo | `422` con dos `errors[]` (`/area/coordinates/0`, `/monto/valor`); nada cambia |
| 2.7 | US1-4 | `PUT` a un CUI de otra municipalidad (semilla de prueba en `tests/db`) | `404` idéntico al de un CUI inexistente |
| 2.8 | US1-5 | Sin clave · clave revocada · `?api_key=ovk_…` · clave sin `obras:escribir` | `401` · `401` · `400 clave_en_url` · `403`; nada se guarda |
| 2.9 | US2-1/2 | `GET /obras/DEMO-0001/resumen` | Igual a la página pública; `animo.pocas_opiniones` según la regla de 10 |
| 2.10 | US2-3 | `GET /obras/DEMO-0001/puntos/K7MPQ2RX/time-lapse` | Solo aprobadas, en orden, con `reducida` y `completa` |
| 2.11 | US2-6 | Mismo `GET` con `Authorization: Bearer <clave>` | Cuerpo idéntico byte a byte; cambia `RateLimit-Policy` |
| 2.12 | US2-5 | Más de `api.limite_sin_clave_por_min` pedidos en un minuto | `429` con `Retry-After` |
| 2.13 | Seguridad | `POST /suscripciones` con `http://…`, `https://127.0.0.1/`, `https://169.254.169.254/` y un nombre que resuelve a `10.x` | `422 destino_no_permitido` en los cuatro |
| 2.14 | US3-1/2/6 | Suscribir el receptor de prueba a los cinco tipos; aprobar una foto en el panel | Llega `captura.aprobada` en menos de 1 minuto (SC-004); firma válida, `schema_version: 1`, `Idempotency-Key` |
| 2.15 | US3-3 | Receptor responde `500` dos veces y luego `200` | Tres intentos con la misma `Idempotency-Key`, esperas crecientes (en Docker sin intervención; en AWS el reintento llega con la siguiente corrida de cron: `POST /api/cron` con `CRON_SECRET`) |
| 2.16 | Edge | Receptor caído más de `webhook.reintentos_max_horas` (reloj simulado en la prueba) | Envío `fallido` en el panel y en la auditoría |
| 2.17 | FR-015 | `POST /suscripciones/{id}/rotar-secreto` y aprobar otra foto | Dos `v1`; el receptor valida con cualquiera |
| 2.18 | US3-4 | Reloj simulado: punto 14 días sin fotos; dos corridas de cron | Un solo `punto.sin_fotos`; tras aprobar una foto y otros 14 días, otro |
| 2.19 | US3-5 | Reloj simulado en lunes; corrida de cron | Un `resumen.semanal` por obra con la semana anterior |
| 2.20 | US4 | Subir un CSV de 20 filas con 2 errores; luego el mismo otra vez | 18 aceptadas y 2 rechazos con motivo; segunda carga: 18 `sin_cambios`, 0 duplicadas |
| 2.21 | SC-006 | CSV de 500 filas (`tests/carga/csv-500.csv`) | Informe en menos de 2 minutos |
| 2.22 | Demo | `POST /api/cron` que dispara `reinicio_demostracion` | Claves y suscripciones demo borradas; el receptor no recibe nada |
| 2.23 | US5 | `GET /openapi.json` | El documento publicado |

## 3 · Antes del pull request

- `pnpm lint`, `pnpm typecheck` y `pnpm test` en verde; `db lint` sin advertencias nuevas.
- Filas nuevas en "Uso del skill aws-amplify" de `docs/build-log.md`.
- El PR lista los principios que toca (III, VI, VIII, IX, XI, XII, XIII) y los FR que cubre.
