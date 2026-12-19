# Implementation Plan: Página pública y time-lapse

**Branch**: `007-pagina-publica` | **Date**: 2026-12-19 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/007-pagina-publica/spec.md`

## Summary

Cada obra tiene una página pública en `/obras/{cui}` y un marco insertable en
`/insertar/obras/{cui}`. Las dos leen una **instantánea pública** por obra: un `jsonb` que arma
una función pura de `packages/domain` (con la regla de 10 opiniones y las metas del barrio sobre
`semana-lima.ts`) y que solo escribe el servidor. Publicar o retirar algo la regenera al momento;
las opiniones la marcan sucia y se regenera al leer, como mucho una vez cada
`publica.actualizacion_max_min`; el cron de 6 horas es el respaldo. La fuente oficial no se
consulta nunca por visita. Al aprobar una foto, el servidor genera una sola vez dos versiones WebP
(480 y 1280 px) con clave no adivinable, que se sirven por el mismo origen con caché de CDN. El
time-lapse es una secuencia de esas imágenes, sin video. El marco es una entrada de Vite aparte,
sin React, de menos de 100 KB, aislado con `sandbox` y CSP propia.

## Technical Context

**Language/Version**: TypeScript estricto, Node.js ≥ 24

**Primary Dependencies**: Hono (API), React + Vite + i18next (PWA), `sharp` (ya en `server`, para
las versiones reducidas), Web Crypto (claves). Ninguna dependencia nueva. El marco no usa React ni
i18next.

**Storage**: PostgreSQL (Amplify Gen 3 managed Postgres, Cloud SQL o Docker con PostgREST), con
RLS. Almacén de fotos privado de D-08 (S3, Cloud Storage o SeaweedFS), prefijo `reducidas/`.

**Testing**: Vitest (con `fast-check` y `expectTypeOf`), `pnpm test:db` (RLS y disparadores),
`pnpm test:docker` (carga SC-002), Playwright solo para el contrato del marco (cabeceras,
cookies, pedidos, aislamiento), axe para SC-005, prueba de peso del build para SC-004.

**Target Platform**: PWA en Android de gama media con 4G; servidor en Amplify, Cloud Run o Docker.

**Project Type**: Web (PWA + API + panel) en monorepo pnpm.

**Performance Goals**: SC-001: LCP < 2,5 s en el p75 con 4G. SC-002: 10 000 visitas/hora sin
consultas a la fuente oficial. SC-003: cambios visibles en ≤ 5 min. SC-004: marco < 100 KB antes
de imágenes.

**Constraints**: `packages/domain` sin SDK, `fetch`, Node ni UI. Migraciones aditivas, en UTC, con
RLS por operación y rol, sin `SECURITY DEFINER`. `anon` solo `SELECT` en `instantaneas_publicas`.
Un solo cron de 6 horas (ADR 0009). Bucket privado (D-08). Sin servicios nuevos por nube.

**Scale/Scope**: Demostración y piloto: decenas de obras, hasta 30 puntos por obra y cientos de
cuadros por punto. Dos pantallas públicas (página y marco), un botón nuevo en el panel.

Las decisiones de diseño están en [research.md](./research.md) (D-93 a D-108). No quedan puntos
"NEEDS CLARIFICATION". Las decisiones que pedían aprobación las aprobó Marco el 2026-12-19 (ver
al final).

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principio | Cómo se cumple | Estado |
|---|---|---|
| I. Privacidad primero | Solo fotos aprobadas (ya difuminadas, revisadas y moderadas) con versión reducida. Las reducidas salen de la aprobada, que ya no tiene EXIF; `sharp` no copia metadatos. Retirar una foto borra sus reducidas y la ruta responde 404 al instante (D-95, D-104). Ninguna ubicación de vecino. | ✅ |
| II. Vecinos sin cuenta | Página y marco sin sesión ni cookies. | ✅ |
| III. Seguridad verificable | RLS en las 2 tablas nuevas, una política por operación y rol. `anon` solo `SELECT` en la instantánea de obras visibles; `versiones_reducidas` solo `service_role`. La instantánea no tiene campos privados por tipo (D-93). Marco con `sandbox` sin `allow-same-origin`, CSP propia; el resto de la app sigue con `frame-ancestors 'none'` (D-103). Retiro de fotos validado en el servidor por rol. | ✅ |
| IV. La IA ayuda, no decide | No hay IA en esta especificación. | ✅ |
| V. Sentimiento sobre la obra | Ánimo con la regla de 10, aplicada en SQL y otra vez en el dominio (SC-006). Metas solo agregadas (D-98). | ✅ |
| VI. Abierto y portable | Instantánea, metas, caché y punto por defecto en `packages/domain`. Puertos `RepositorioPaginaPublica`, `RepositorioReducidas`, `ReductorImagenes`. Imágenes por el mismo origen, sin CloudFront ni política de bucket propia de AWS (D-95). | ✅ |
| VII. Costo controlado | Caché de CDN en JSON e imágenes; regeneración por evento, no por visita (D-94, D-100). Sin servicios nuevos. Backfill de reducidas acotado por corrida. | ✅ |
| VIII. Pruebas primero | Pruebas antes del código para: RLS de las tablas nuevas, permiso de retiro de fotos, regla de 10 en la instantánea y aislamiento del marco. Cada FR-### tiene su prueba ([quickstart.md](./quickstart.md)). | ✅ |
| IX. Bilingüe y accesible | Claves `publica.*` e `insertar.*` en `es.ts` y `en.ts`; el marco usa un extracto generado de esos catálogos (D-102). Selector ES/EN en la página. Reproductor con controles, teclado y movimiento reducido (WCAG 2.2.2). | ✅ |
| X. Solo datos de demostración | Imágenes sintéticas sin personas para el time-lapse de demostración. | ✅ |
| XI. Amplify según AWS | Migraciones en `migrations/`, `(select auth.uid())`, sin `SECURITY DEFINER`, compatibles hacia atrás. S3 solo desde el servidor. | ✅ |
| XII. Agentes con límites | Sin despliegue ni scripts de Marco. `pnpm demo:fotos` solo escribe en el almacén local. Entrega por PR. | ✅ |
| XIII. Configurable | `publica.actualizacion_max_min` (ya en la 009) y cinco claves nuevas (D-108), anotadas para la 009. Ningún número fijo fuera del catálogo. | ✅ |

**Resultado**: pasa. Se vuelve a evaluar después de la fase 1: el diseño no agrega violaciones.
D-95 interpreta la "lectura pública" de Q2 sin abrir el bucket, para no contradecir D-08.

## Project Structure

### Documentation (this feature)

```text
specs/007-pagina-publica/
├── plan.md
├── research.md          # D-93 a D-108
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── publica.openapi.yaml
│   └── insertar.md
├── checklists/requirements.md
└── tasks.md             # /speckit.tasks (todavía no)
```

### Source Code (repository root)

```text
packages/domain/src/
├── pagina-publica.ts              # D-93, D-94, D-99, D-100, D-106: armarInstantanea, vistaPublica,
│                                  # cuadrosDePunto, puntoPorDefecto, cabecerasCachePublica,
│                                  # debeRegenerarAlLeer
├── metas-barrio.ts                # D-97, D-98: calcularMetas, rachaSemanas (usa semana-lima.ts)
├── reducidas.ts                   # D-96: claveReducida, objetoReducido
├── semana-lima.ts                 # se reusa sin cambios
├── resultados.ts, respuestas.ts   # se reusan (puedePublicarResultado, textoPublicoRespuesta)
└── configuracion/catalogo.ts      # + 6 claves publica.* (D-108)

packages/ports/src/index.ts        # RepositorioPaginaPublica, RepositorioReducidas, ReductorImagenes
packages/adapters-local/src/       # postgrest.ts y memoria.ts: los dos repositorios
packages/adapters-aws/src/         # backend.ts: los dos repositorios (mismo SQL)
packages/adapters-gcp/src/         # los repositorios si el adaptador los tiene

server/src/
├── publica/
│   ├── reductor-sharp.ts          # ReductorImagenes con sharp (como difuminado/lienzo-sharp.ts)
│   ├── regenerar.ts               # regenerarInstantanea(obraId): lee, arma, guarda con version
│   └── og.ts                      # metadatos de vista previa con escape (FR-016)
├── rutas/v1/publica.ts            # GET /publica/obras/:cui, /puntos/:codigo/cuadros,
│                                  # /imagenes/:nombre; CORS * y caché (D-100)
├── rutas/v1/panel.ts              # aprobar: + reducidas y regenerar; + POST /fotos/:id/retirar;
│                                  # respuestas: + regenerar
├── rutas/v1/panel.preguntas-frecuentes.ts  # + regenerar al publicar/retirar
├── rutas/v1/opiniones.ts          # + marcarSucia
├── rutas/cron.ts                  # + tareas 'pagina_publica' y 'reducidas'; reinicio_demostracion borra
│                                  #   antes los objetos reducidos de la demostración
└── app.ts                         # conFallbackSpa: og en /obras/:cui; /insertar/* con sus cabeceras

apps/web/
├── insertar.html                  # D-102: segunda entrada de Vite
├── vite.config.ts                 # + entrada insertar (rollupOptions.input)
└── src/
    ├── publica/                   # PaginaObra.tsx, Timelapse.tsx, Metas.tsx (carga diferida)
    ├── insertar/                  # main.ts, reproductor.ts, estilos.css, textos.generados.ts
    ├── panel/Fotos.tsx            # + botón "Retirar" (D-104)
    ├── App.tsx                    # + ruta /obras/:cui
    └── i18n/es.ts, en.ts          # claves publica.*, insertar.*, panel.fotos.retirar.*

tools/
├── i18n/extraer-insertar.ts       # genera insertar/textos.generados.ts (D-102)
└── demo/generar-fotos-demo.ts     # pnpm demo:fotos, solo almacén local (D-107)

migrations/                        # 2026121900NNNN_* (D-107)
├── …5000_parametros_publica.sql   # generado con pnpm parametros:generar
├── …5100_versiones_reducidas.sql
├── …5200_instantaneas_publicas.sql
├── …5300_semillas_publica.sql
└── …5400_publica_reinicio_demo.sql

tests/
├── db/                            # RLS de las 2 tablas, disparador de reducidas, reinicio
├── parametros/inventario.test.ts  # + publica.actualizacion_max_min en la lista de claves de la 009
├── build/insertar-peso.test.ts    # SC-004
├── e2e/insertar.contrato.spec.ts  # aislamiento, cookies, terceros (contrato, no backlog UI/UX)
└── carga/                         # SC-002 con un centinela (la 008 aún no define puerto de fuente oficial)
```

**Structure Decision**: Se sigue el monorepo existente. La lógica nueva va en `packages/domain`
como funciones puras y se reusan `semana-lima.ts`, `resultados.ts` y `respuestas.ts`. Las tablas
siguen el patrón de RLS de `fichas_obra` y `preguntas_frecuentes` (006): una política por
operación y rol, las prohibidas con `(select auth.uid()) is not null and false`, `revoke all` y
`grant` mínimos. `reiniciar_demostracion()` se reemplaza con el cuerpo de `20261219004800` más los
borrados y semillas de la 007. La regeneración se llama desde las rutas que ya publican y
retiran.

## Decisiones aprobadas (2026-12-19)

| # | Decisión | Resultado |
|---|---|---|
| D-94 | Las opiniones marcan la instantánea sucia y se regenera **al leer** como mucho una vez cada `publica.actualizacion_max_min`. La alternativa simple deja el ánimo hasta 6 h atrasado (solo cron). | Aprobada: regeneración al leer |
| D-95 | La "lectura pública" de Q2 se cumple con una ruta del mismo origen y caché de CDN (`/api/v1/publica/imagenes/…`), sin abrir el bucket, que sigue privado según D-08. Corrige la letra de la clarificación Q2 en `spec.md` (FR-018). | Aprobada; FR-018 ajustado en `spec.md` |
| D-96 | WebP 480 y 1280 px (no AVIF); "tamaño completo" en la página es la de 1280, nunca la aprobada original. Las fotos aprobadas antes de la 007 se completan con una tarea del cron. | Aprobada |
| D-97 | Se reusa `lunesSemanaLima` sin cambios. Generalizar a la zona de cada municipalidad (perfil de país) queda para la 009. | Aprobada |
| D-101 | `?punto=` usa el **código público** del punto (8 caracteres, el del QR), no su uuid. | Aprobada; FR-012 ajustado en `spec.md` |
| D-103 | `frame-ancestors *` (cualquier web, como dice la especificación). La lista de dominios permitidos por municipalidad queda diferida. | Aprobada |
| D-104 | Agregar la ruta y el botón de **retirar foto aprobada** en el panel (la base ya lo admite; sin la ruta, el caso límite no se prueba de punta a punta). | Aprobada |
| D-107 | Migraciones desde `20261219005000`; nuevo script local `pnpm demo:fotos` con imágenes sintéticas. | Aprobada |
| D-108 | Cinco claves nuevas `publica.*` (tres de solo código), anotadas en el checklist para la 009; la prueba de inventario suma solo `publica.actualizacion_max_min`. | Aprobada |
| — | El panel muestra el código de inserción listo para copiar en la pantalla de la obra (contracts/insertar.md). Es una sola caja de texto; sin ella, el código queda solo documentado. | Aprobada |
| — | Diferido, fuera de la 007: apagar la página pública de una obra desde el panel. Hoy solo `inactiva` la oculta. | Se mantiene diferido |

## Complexity Tracking

Sin violaciones que justificar.
