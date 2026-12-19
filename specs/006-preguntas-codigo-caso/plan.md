# Implementation Plan: Preguntas con código de caso

**Branch**: `006-preguntas-codigo-caso` | **Date**: 2026-12-18 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/006-preguntas-codigo-caso/spec.md`

## Summary

El vecino elige "Emergencia", "Denuncia" o "Consulta", escribe una pregunta sin cuenta y sin
contacto, y recibe en una sola respuesta un código de caso de 12 caracteres y la ficha oficial de
la obra. La detección de temas sensibles y peligros es una función pura del dominio, sin IA y con
falla cerrada. Las consultas sin marca reciben un borrador de la IA, que se prepara al abrir el
caso en el panel y que un funcionario aprueba antes de que el vecino lo vea. "No me sirvió" pasa
el caso a una persona. Los casos cerrados se borran tras `caso.retencion_dias`, los sensibles
solo los ven moderación y administración, y las respuestas útiles pueden publicarse como
preguntas frecuentes sin vínculo con el caso. Agrupar preguntas parecidas queda para el piloto
(D-90).

## Technical Context

**Language/Version**: TypeScript estricto, Node.js ≥ 24

**Primary Dependencies**: Hono (API), React + Vite + i18next (PWA), Web Crypto (códigos y HMAC);
puerto `LlmProvider` con Bedrock (`us.amazon.nova-2-lite-v1:0`, en `us-east-2`), Vertex y el
adaptador fijo local. No se agregan dependencias nuevas.

**Storage**: PostgreSQL (Amplify Gen 3 managed Postgres, Cloud SQL o Docker con PostgREST), con
RLS; IndexedDB en el teléfono para "Mis casos".

**Testing**: Vitest (con `fast-check`), `pnpm test:db` (RLS y disparadores), `pnpm test:docker`,
contratos de nube aparte.

**Target Platform**: PWA en Android de gama media con datos móviles; servidor en Amplify, Cloud Run
o Docker.

**Project Type**: Web (PWA + API + panel) en monorepo pnpm.

**Performance Goals**: SC-001: código y ficha en menos de 3 s en el p90 con 4G (un solo `POST`, sin
IA). La pantalla de emergencia aparece sin esperar a la red.

**Constraints**: Ningún contacto (FR-011). La pregunta no llega a la IA si es sensible o
indeterminada (FR-021). El código nunca va en la URL. `packages/domain` sin SDK, `fetch` ni UI.
Migraciones aditivas, con RLS y sin `SECURITY DEFINER`. Un solo cron de 6 horas (ADR 0009).
Bedrock solo con el perfil `us.*` desde `us-east-2` (ADR 0010).

**Scale/Scope**: Demostración y piloto: decenas de obras, hasta unos 10⁵ casos vivos por
instalación. Unas 4 pantallas de vecino y 3 de panel.

Las decisiones de diseño están en [research.md](./research.md) (D-72 a D-92). No quedan puntos
"NEEDS CLARIFICATION". Las nueve decisiones que pedían aprobación las aprobó Marco el 2026-12-18 (ver al final).

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principio | Cómo se cumple | Estado |
|---|---|---|
| I. Privacidad primero | Sin contacto ni id anónimo en el caso (FR-011, D-88). La pregunta pasa por el filtro de la 003 (FR-013). Se borra a los `caso.retencion_dias`, solo hacia abajo (D-84, D-92). La auditoría no guarda el texto. Ley 29733. | ✅ |
| II. Vecinos sin cuenta | Se sigue con el código. Sin registro. | ✅ |
| III. Seguridad verificable | RLS en las 8 tablas nuevas, con una política por operación y rol. `anon` sin acceso: todo pasa por el servidor. Permisos validados en el servidor y en la base (D-86). Código de 59 bits guardado como hash (D-72). | ✅ |
| IV. La IA ayuda, no decide | Borrador solo con aprobación humana (FR-006). La pregunta va en `datos` y no en `instrucciones`, con salida validada (D-78). Sin IA para la detección ni para los casos que requieren persona (disparador). | ✅ |
| V. Sentimiento sobre la obra | No aplica: no hay calificaciones. | ✅ |
| VI. Abierto y portable | Detección, idioma, código, estados y validación del borrador en `packages/domain`. La IA detrás de `LlmProvider`. Sin servicios nuevos por nube: no hay colas (D-77). | ✅ |
| VII. Costo controlado | Borrador solo al abrir el caso. Límite diario por teléfono. Tope mensual por municipalidad con `ia.tope_mensual_usd` y `consumo_ia` (D-79). | ✅ |
| VIII. Pruebas primero | Pruebas antes del código para: código de caso, detección, límite diario, permisos (FR-028) y borrado. Cada FR-### tiene su prueba ([quickstart.md](./quickstart.md)). | ✅ |
| IX. Bilingüe y accesible | Todo en `es.ts` y `en.ts` (FR-016). Botones `tel:` grandes. WCAG 2.2 AA como en 004. | ✅ |
| X. Solo datos de demostración | Fichas, canales y casos de demostración. Teléfonos nacionales públicos de Perú, sin municipalidades reales. | ✅ |
| XI. Amplify según AWS | Migraciones en `migrations/`, con `(select auth.uid())`, sin `SECURITY DEFINER` y compatibles hacia atrás. Bedrock solo desde el servidor. | ✅ |
| XII. Agentes con límites | Sin despliegue ni scripts de Marco. Entrega por PR. | ✅ |
| XIII. Configurable | Cinco claves en el catálogo (D-92). `caso.retencion_dias` es de privacidad (solo bajar). Las municipalidades solo **agregan** palabras clave (D-75). `borrar_en` no es retroactivo. | ✅ |

**Resultado**: pasa. Se vuelve a evaluar
después de la fase 1: el diseño no agrega violaciones.

## Project Structure

### Documentation (this feature)

```text
specs/006-preguntas-codigo-caso/
├── plan.md
├── research.md          # D-72 a D-92
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── casos.openapi.yaml
│   └── pantallas.md
├── checklists/requirements.md
└── tasks.md             # /speckit.tasks (todavía no)
```

### Source Code (repository root)

```text
packages/domain/src/
├── codigo-caso.ts                 # D-72: reusa codigo-propuesta.ts; hash con prefijo
├── deteccion-sensible.ts          # D-75: normalizar, plegar, comparar; falla cerrada
├── idioma.ts                      # D-76
├── casos.ts                       # D-82, D-83: transiciones, estadoPublico, prioridad, vencido
├── borrador-caso.ts               # D-78: armarPedidoBorrador, validarBorrador
├── ia/precios.ts                  # D-79
├── panel-roles.ts                 # + puedeVerCasoSensible
├── identificador-rotativo.ts      # + ámbito 'caso_dia'
├── configuracion/catalogo.ts      # + 5 claves (D-92)
└── datos/
    ├── palabras-sensibles.json    # lista por defecto es/en
    └── perfil-pais-pe.json        # teléfonos de emergencia por defecto (D-81)

packages/ports/src/index.ts        # RepositorioCasos, RepositorioCasosPanel,
                                   # RepositorioPreguntasFrecuentes, AmbitoClave + 'caso_dia'
packages/adapters-local/src/       # postgrest.ts y memoria.ts: los repositorios nuevos
packages/adapters-aws/src/         # backend.ts: los repositorios nuevos (mismo SQL)
packages/adapters-gcp/src/         # sin cambios de IA; los repositorios si el adaptador los tiene

server/src/rutas/v1/
├── casos.ts                       # POST /casos, /casos/estado, /casos/reaccion
├── fichas.ts                      # GET /obras/:cui/ficha y /preguntas-frecuentes
├── canales.ts                     # GET /municipalidades/:id/canales
└── panel.casos.ts                 # cola, totales, detalle, borrador, responder, archivar,
                                   # publicar-frecuente, palabras clave, canales
server/src/rutas/cron.ts           # + tarea 'casos': cierre sin reacción, borrado, cupos

apps/web/src/
├── caso/                          # Preguntar, Emergencia, Denuncia, MisCasos, DetalleCaso,
│                                  # PreguntasFrecuentes, mis-casos.ts (IndexedDB)
├── panel/Preguntas.tsx            # reemplaza el contador de 004 por la cola
├── panel/ConfiguracionPreguntas.tsx
├── sw.ts                          # caché de canales
└── i18n/es.ts, en.ts              # claves caso.*, panel.casos.*, errores.casos.*

migrations/                        # 2026121900NNNN_* (D-91)
├── …4000_parametros_casos.sql     # generado con pnpm parametros:generar
├── …4100_casos_base.sql           # casos, respuestas_caso, borradores_caso, disparadores, RLS
├── …4200_casos_canales_palabras.sql
├── …4300_fichas_obra.sql
├── …4400_preguntas_frecuentes.sql
├── …4500_casos_cupos_auditoria.sql  # cupos_caso; amplía auditoria y claves_rotativas
├── …4600_casos_vistas.sql         # v_panel_casos, v_panel_casos_totales, v_caso_publico
├── …4700_semillas_casos.sql
└── …4800_casos_reinicio_demo.sql

tests/db/                          # RLS FR-028, disparadores FR-010, FR-026, SC-005
```

**Structure Decision**: Se sigue el monorepo existente. La lógica nueva va en `packages/domain`
como funciones puras. Los puertos crecen en `packages/ports`. El SQL vive en los adaptadores (la
misma base en AWS, local y GCP). Las rutas Hono y las pantallas siguen los patrones de 005
(`propuestas.ts`, `panel.propuestas.ts`, `mis-propuestas.ts`).

## Decisiones aprobadas (2026-12-18)

| # | Decisión | Resultado |
|---|---|---|
| D-72 | Código de 12 caracteres (59 bits) en lugar de los 8 del ejemplo de la especificación | Aprobar y corregir el ejemplo en `spec.md` |
| D-73 | Sin contador de consultas por teléfono; solo 20 códigos por pedido, como en 005 | Aprobar; el contador queda para el piloto |
| D-75 | Las municipalidades solo **agregan** palabras clave; no quitan las del dominio | Aprobar |
| D-77 | El borrador se prepara al abrir el caso en el panel, no al enviar la pregunta | Aprobar |
| D-79 | Tope mensual de IA en 006: clave `ia.tope_mensual_usd` (ya está en la 009), tabla de precios y `consumo_ia` | Aprobar (cierra el principio VII) |
| D-80 | Tabla `fichas_obra` con datos de demostración hasta que llegue la 008 | Aprobar |
| D-81 | Teléfonos de emergencia de Perú en `perfil-pais-pe.json` hasta que llegue la 009 | Aprobar |
| D-90 | Agrupar preguntas (historia 7) queda para el piloto | Aprobar |
| D-91 | Migraciones con prefijo `20261219004000` en adelante, porque las de 005 ya van por delante de la hora real | Aprobar |

## Complexity Tracking

Sin violaciones que justificar.
