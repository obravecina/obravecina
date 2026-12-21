# Implementation Plan: Mapa real de cada municipalidad

**Branch**: `015-onboarding-mapa-municipalidad` | **Date**: 2026-12-21 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/015-onboarding-mapa-municipalidad/spec.md`.

## Summary

Cuatro columnas opcionales en `municipalidades` guardan la ruta del `.pmtiles`, el `bbox`, los bytes
y una versión. Un endpoint público cacheable las lista; la web elige la zona en el teléfono y, si no
hay, usa `configMapa()` como hoy. `/operacion` gana la sección «Mapa de la zona» en la ficha
existente, con el `bbox` sugerido y el comando del script. El script genera y valida el extracto en
la máquina de quien instala, sin tocar Git. La copia sin conexión pasa a tener una clave por
municipalidad y versión, sin romper la copia guardada de hoy ni la firma de `useFuenteMapa` (011).

## Technical Context

**Language/Version**: TypeScript estricto, React 19, Vite 8, Hono; SQL de Postgres; Bash 3.2
compatible para el script.

**Primary Dependencies**: `maplibre-gl` 6 y `pmtiles` 4 (ya instalados; el validador del script usa
la misma biblioteca `pmtiles`). **Sin dependencias nuevas.** El script usa la herramienta
`pmtiles` (go-pmtiles) de la máquina, como ya documenta `docs/mapas.md`.

**Storage**: Postgres (4 columnas nuevas en `municipalidades`); OPFS o IndexedDB en el teléfono.

**Testing**: `pnpm test:db` (`tests/db/municipalidades_mapa.test.sql`), Vitest (dominio, rutas,
contratos de adaptadores, componentes, almacén), Playwright (`/mapa`, llegada, `/operacion`,
sin conexión) y una prueba del script con un `pmtiles` falso en el `PATH`.

**Target Platform**: PWA en Android de gama media; `/operacion` en escritorio.

**Project Type**: Web + servidor + base.

**Performance Goals**: `/mapa/zonas` es una lista de decenas de filas como mucho, cacheable 5
minutos; no agrega pedidos por movimiento del mapa.

**Constraints**: Sin orígenes nuevos (014); sin `SECURITY DEFINER`; migración aditiva; sin textos
fijos; sin `.pmtiles` nuevos en Git; los SDK de nube solo en `packages/adapters-*`.

**Scale/Scope**: 1 migración, 3 funciones de dominio, 2 métodos de puerto en cada adaptador, 4
rutas, 1 componente de operación, 1 hook de zona, cambios en el almacén sin conexión, 1 script y 1
herramienta de validación.

## Constitution Check

| Principio | Cómo lo cumple la 015 | Estado |
|---|---|---|
| I. Privacidad | `/mapa/zonas` no recibe nada del vecino; la zona se elige en el teléfono. La copia vive solo en el teléfono | ✅ |
| III. Seguridad verificable | Ruta validada en dominio, base y web (triple barrera, SC-003); solo operadores escriben; auditoría de cada cambio | ✅ |
| VI. Portable | El archivo es estático del mismo origen: funciona igual en Amplify, Docker o cualquier servidor | ✅ |
| VII. Costo | Sin servicios nuevos; el `.pmtiles` sale del hosting estático; `/mapa/zonas` cacheable | ✅ |
| VIII. Pruebas primero | Las pruebas de la ruta (validación, permisos de operación) y de la base van antes | ✅ |
| IX. Bilingüe y accesible | Textos en es/en; formulario con errores junto al campo, como el resto de `/operacion` | ✅ |
| X. Solo datos de demostración | Pruebas con municipalidades inventadas y un `.pmtiles` de prueba | ✅ |
| XI. Amplify como lo indica AWS | Sin cambios en `amplify.jsonc`; el archivo viaja con el estático, como `zona.pmtiles` | ✅ |
| XII. Agentes con límites | El script se edita y se prueba con un `pmtiles` falso; contra la fuente remota lo corre el operador a mano (P-2) | ✅ |
| XIII. Configurable | `MARGEN_BBOX_SUGERIDO_M` es una constante de **presentación**: solo rellena una sugerencia editable (P-3, aprobada) | ✅ con nota |

**Nota XIII**: igual que `UMBRAL_LEJOS_M` y `FACTOR_ACERCANDOSE` (011), el margen no habilita ni
bloquea nada: es el valor inicial de un campo que la persona edita. Se propone dejarlo como
constante sin migración ni entrada en el catálogo; aprobado por Marco el 2026-12-21 (P-3).

## Decisiones

- **D-201 · Migración** `migrations/20261221001500_municipalidades_mapa.sql` (aditiva, compatible
  con el código anterior, que no lee estas columnas):

  ```sql
  alter table public.municipalidades
    add column mapa_pmtiles_url text
      check (mapa_pmtiles_url ~ '^/mapas/[a-z0-9][a-z0-9-]{0,62}\.pmtiles$'),
    add column mapa_bbox double precision[]
      check (mapa_bbox is null or (
        array_ndims(mapa_bbox) = 1 and array_length(mapa_bbox, 1) = 4
        and mapa_bbox[1] between -180 and 180 and mapa_bbox[3] between -180 and 180
        and mapa_bbox[2] between -90 and 90 and mapa_bbox[4] between -90 and 90
        and mapa_bbox[1] < mapa_bbox[3] and mapa_bbox[2] < mapa_bbox[4])),
    add column mapa_bytes bigint check (mapa_bytes > 0),
    add column mapa_version integer not null default 0 check (mapa_version >= 0),
    add constraint municipalidades_mapa_completo check (
      (mapa_pmtiles_url is null) = (mapa_bbox is null)
      and (mapa_bbox is null) = (mapa_bytes is null));
  ```

  Sin políticas nuevas: las de lectura (`using (true)`) ya cubren las columnas, que son públicas por
  diseño, y la escritura sigue siendo de `service_role`. Sin funciones. `NaN` queda fuera porque no
  cumple `between`.
- **D-202 · Dominio** `packages/domain/src/mapa-zona.ts` (puro, sin nube):
  `validarRutaMapa(texto)`, `validarBbox(valor)`, `bboxSugerido(areas, margenM)` (usa `desplazar()`
  de `geo.ts` para el margen en metros), `elegirZona(zonas, { municipalidadId?, centro? })` (por id;
  si no, la de menor superficie que contiene el centro) y `MARGEN_BBOX_SUGERIDO_M = 1000`.
- **D-203 · Puertos y adaptadores**: `packages/ports` gana `ZonaMapa` y, en el puerto de operación,
  `mapaMunicipalidad(id)`, `vincularMapa(id, datos)` (sube `mapa_version` en la misma sentencia),
  `quitarMapa(id)` y `areasDeObras(id)`; en el de puntos, `zonasMapa()`. Se implementan en
  `adapters-local` (PostgREST) y `adapters-aws` (`backend.ts`) con sus pruebas de contrato.
- **D-204 · Rutas**: `crearRutasMapa` (`server/src/rutas/v1/puntos.ts`) gana `.get('/zonas')` con
  `Cache-Control: public, max-age=300`. `crearRutasOperacion` gana `GET`, `PUT` y `DELETE
  /municipalidades/:municipalidadId/mapa`, con `leerCuerpo(c, ['pmtilesUrl', 'bbox', 'bytes'])`,
  `problemaValidacionApi` y las dos auditorías (`agregarAuditoriaInstalacion` y `auditarMunicipal`),
  como `POST …/administradoras`.
- **D-205 · `/operacion`**: componente `apps/web/src/operacion/MapaZona.tsx`, montado al final de
  `Ficha.tsx`. Muestra el estado, el `bbox` sugerido editable (4 campos numéricos), el comando del
  script con un botón «Copiar» y el formulario de vínculo. El `HEAD` usa `fetch(ruta, { method:
  'HEAD', cache: 'no-store' })` del mismo origen.
- **D-206 · Elección de zona en la web**: `apps/web/src/mapa/zonas.ts` con `leerZonas(json)` (aplica
  `validarRutaMapa` y descarta lo inválido) y el hook `useZonaMapa({ municipalidadId?, centro? })`,
  que devuelve un `ConfigMapa`. La variante `real` de `ConfigMapa` gana un campo opcional `copia?: {
  clave; municipalidadId?; version?; nombre?; bbox? }`. Sin zona, devuelve `configMapa()` tal cual.
  **La firma `useFuenteMapa(cfg: ConfigMapa)` de la 011 no cambia**: el hook lee
  `cfg.copia?.clave` y, si falta, la clave de respaldo.
- **D-207 · Almacén sin conexión con clave**: `AlmacenMapa` pasa a `leer(clave?)`,
  `abrirEscritor(clave?)`, `borrar(clave?)` y `listar()`; sin clave usa `CLAVE_RESPALDO = 'actual'`
  (la de hoy), así una copia guardada antes de la 015 sigue valiendo (FR-017). La clave de una zona
  es `zona-<municipalidadId>-v<version>`. `MetadatosMapa` gana `municipalidadId?`, `version?`,
  `bbox?` y `nombre?`. Sin red, `useZonaMapa` elige entre las copias de `listar()` con
  `elegirZona`. Al completar una versión nueva, se borran las claves `zona-<id>-v<menor>`.
- **D-208 · Barra sin conexión**: `ControlSinConexion` recibe `versionNueva?: boolean` y muestra
  `mapa.sinConexion.versionNueva` con la acción de actualizar. Se aplica sobre el marcado de la 013
  (D-184).
- **D-209 · Script** `scripts/generar-mapa-zona.sh` (`set -euo pipefail`): argumentos `--bbox`,
  `--nombre`, `--fuente` (por defecto, la de `docs/mapas.md`); valida el nombre con la misma regla de
  la ruta; escribe solo en `apps/web/public/mapas/`; corre `pmtiles extract … --maxzoom=15`; valida
  con `pnpm --silent mapas:validar <archivo>` (nuevo, `tools/mapas/validar-extracto.ts`, que lee
  `vector_layers` de los metadatos con la biblioteca `pmtiles` y exige las 6 capas y los campos
  `kind` y `name`); si falla, borra el archivo y sale con código 1; comprueba `git check-ignore`;
  imprime ruta, bytes y `bbox`.
- **D-210 · Guardia de Git**: `tools/mapas/sin-pmtiles.test.ts` comprueba con `git ls-files
  '*.pmtiles'` que el único `.pmtiles` versionado es `apps/web/public/mapas/demostracion.pmtiles`
  (SC-006). Corre con `pnpm test`.

## Decisiones aprobadas (Marco, 2026-12-21)

- **P-2 · El script queda fuera de la lista del ADR 0006.** No despliega ni toca la nube ni datos:
  escribe un archivo ignorado en la máquina local. Las pruebas lo corren con `--fuente` local y un
  `pmtiles` falso. Correrlo contra la fuente remota de Protomaps es un **paso manual del operador**
  (descarga grande); un agente no lo hace. Se anota en `docs/mapas.md`.
- **P-3 · `MARGEN_BBOX_SUGERIDO_M = 1000` como constante de presentación** (nota XIII), sin migración
  ni catálogo, con el mismo criterio que D-163 de la 011.

## Choques con lo existente

- **C-1** `useFuenteMapa` (011, D-164) y `Mapa.tsx` leen `crearAlmacen().leer()` sin clave: siguen
  funcionando por la clave de respaldo; la 015 solo pasa `cfg.copia?.clave`.
- **C-2** `ControlSinConexion` cambia de marcado en la 013 (D-184): la 015 va después y solo agrega
  una línea y una prop.
- **C-3** `apps/web/src/mapa/sin-conexion/almacen.test.ts` y `descarga.test.ts` prueban la clave
  única: se amplían con claves por zona sin borrar los casos de hoy.
- **C-4** El service worker no cambia: el `.pmtiles` sigue fuera del precaché (`docs/mapas.md`) y
  `/api/v1/mapa/zonas` no se guarda en caché del SW; la elección sin red usa los metadatos de las
  copias (D-207).

## Plan de pruebas

| Nivel | Archivo | Qué cubre |
|---|---|---|
| DB | `tests/db/municipalidades_mapa.test.sql` | FR-001, FR-002, FR-003, SC-003: columnas nulas por defecto, rutas inválidas y `bbox` fuera de rango rechazados, todo o nada, `anon` no escribe, sin funciones `SECURITY DEFINER` nuevas. **Primero** |
| Vitest | `packages/domain/src/mapa-zona.test.ts` | FR-002, FR-007, FR-009, FR-014, SC-003, SC-004: tabla de rutas válidas e inválidas, `bbox`, sugerido con margen, elección por id y por superficie |
| Vitest | `packages/adapters-local/src/operacion.contrato.ts`, `packages/adapters-aws/src/operacion.contrato.test.ts` (ampliar) | FR-006: vincular sube la versión; quitar deja las tres columnas nulas |
| Vitest | `server/src/rutas/v1/operacion.mapa.test.ts` | FR-006, FR-007: solo operador, 422 con puntero, 404, auditorías. **Primero** (permisos) |
| Vitest | `server/src/rutas/v1/mapa.zonas.test.ts` | FR-004, FR-005: solo municipalidades con mapa, campos exactos, `Cache-Control` |
| Vitest | `apps/web/src/operacion/MapaZona.test.tsx` | FR-008, FR-009, FR-010, FR-020: estados, sugerido editable, comando, `HEAD` 404, en es y en |
| Vitest | `apps/web/src/mapa/zonas.test.ts`, `useZonaMapa.test.ts` | FR-014, FR-015, FR-016: lista inválida descartada, respaldo, error de red |
| Vitest | `apps/web/src/mapa/sin-conexion/almacen.test.ts` (ampliar) | FR-017, FR-018, SC-005: claves por zona, clave de respaldo, `listar()`, la versión vieja se borra solo al completar |
| Vitest | `apps/web/src/mapa/ControlSinConexion.test.tsx` (ampliar) | FR-018: aviso de versión nueva |
| Vitest | `tools/mapas/validar-extracto.test.ts` | FR-012: metadatos con y sin cada capa y campo |
| Vitest | `tests/despliegue/generar-mapa-zona.test.ts` | FR-011, FR-012, FR-013: argumentos, nombre inválido, salida fuera de la carpeta, validación fallida borra el archivo, `git check-ignore`; con `pmtiles` falso en el `PATH` |
| Vitest | `tools/mapas/sin-pmtiles.test.ts` | SC-006 |
| Playwright | `tests/e2e/mapa-zonas.spec.ts` | FR-014, FR-015, FR-016, FR-019, SC-002, SC-004: dos municipalidades, ruta pedida por cada punto, `/mapa/zonas` caído, ningún otro origen |
| Playwright | `tests/e2e/operacion-mapa.spec.ts` | FR-008, FR-010, SC-001, SC-002: vincular y quitar con un `.pmtiles` de prueba; axe sin violaciones serias |
| Playwright | `tests/e2e/sin-conexion.spec.ts` (ampliar) | FR-017, FR-018, SC-005 |

## Project Structure

```text
migrations/20261221001500_municipalidades_mapa.sql        # D-201
tests/db/municipalidades_mapa.test.sql
packages/domain/src/mapa-zona.ts (+ .test.ts)             # D-202
packages/ports/src/index.ts                               # D-203
packages/adapters-local/src/postgrest.ts, operacion.contrato.ts
packages/adapters-aws/src/backend.ts, operacion.contrato.test.ts
server/src/rutas/v1/puntos.ts, operacion.ts (+ pruebas)   # D-204
apps/web/src/operacion/MapaZona.tsx (+ .test.tsx), Ficha.tsx  # D-205
apps/web/src/mapa/zonas.ts, useZonaMapa.ts (+ pruebas)    # D-206
apps/web/src/mapa/zona.ts                                 # ConfigMapa.copia
apps/web/src/mapa/useFuenteMapa.ts, Mapa.tsx              # pasan la clave
apps/web/src/mapa/sin-conexion/almacen.ts, descarga.ts    # D-207
apps/web/src/mapa/ControlSinConexion.tsx                  # D-208
apps/web/src/i18n/es.ts, en.ts
scripts/generar-mapa-zona.sh                              # D-209
tools/mapas/validar-extracto.ts (+ .test.ts), sin-pmtiles.test.ts  # D-209, D-210
package.json                                              # mapas:validar
tests/despliegue/generar-mapa-zona.test.ts
tests/e2e/mapa-zonas.spec.ts, operacion-mapa.spec.ts
docs/mapas.md
```

## Complexity Tracking

| Desvío | Por qué hace falta | Alternativa más simple descartada |
|---|---|---|
| La ruta se valida tres veces (dominio, base, web) | Una ruta a otro origen rompería la promesa de la 014 y filtraría datos de uso; cada capa protege de un error distinto (API, SQL directo, respuesta manipulada) | Solo en la API: un `update` directo o un adaptador nuevo podrían saltarla |
