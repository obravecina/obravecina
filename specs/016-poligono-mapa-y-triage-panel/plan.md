# Implementation Plan: Área de la obra en el mapa y triage en el panel

**Branch**: `016-poligono-mapa-y-triage-panel` | **Date**: 2026-12-21 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/016-poligono-mapa-y-triage-panel/spec.md`.

## Summary

Dos partes independientes, en PRs separados. **Mapa**: un endpoint público y cacheable por CUI
devuelve el área de la obra; `/mapa` la pide una vez por obra y la dibuja con una capa GeoJSON
debajo de los marcadores; la llegada (011) puede pasarla a `MinimapaPMTiles`. `/mapa/puntos` no
cambia. **Panel**: la vista `v_panel_casos` gana `vence_en` y `tiene_ficha` al final; la cola
agrega `venceEn` y `borrador` (estado, nunca texto); las filas de la 013 muestran antigüedad,
vencimiento y un chip, sin columnas nuevas.

## Technical Context

**Language/Version**: TypeScript estricto, React 19, Vite 8, Hono; SQL de Postgres.

**Primary Dependencies**: `maplibre-gl` 6 (ya instalado); componentes de la 010 (`Insignia`) y de la
013. **Sin dependencias nuevas.** El `ETag` usa `node:crypto` en el servidor (no es un SDK de nube).

**Storage**: Postgres: `create or replace view` de `v_panel_casos` con dos columnas al final. Sin
tablas nuevas.

**Testing**: `pnpm test:db` (`tests/db/casos_triage.test.sql`), Vitest (rutas, contratos,
funciones puras, componentes), Playwright (`/mapa`, llegada, panel) con axe.

**Target Platform**: `/mapa` y la llegada en Android de gama media; panel en escritorio y teléfono.

**Project Type**: Web + servidor + base.

**Performance Goals**: Un pedido de área por obra y por pantalla; con la caché del navegador, cero
pedidos al volver a la pantalla dentro de 5 minutos y `304` después. La cola no agrega consultas:
las columnas nuevas salen de la misma vista.

**Constraints**: Sin orígenes nuevos (014); sin `SECURITY DEFINER`; migración aditiva; sin textos
fijos; sin colores literales fuera de `tokens.css` y `estilo.ts`; sin columnas nuevas en la fila de
la 013.

**Scale/Scope**: 1 ruta pública, 1 método de puerto, 1 hook y 2 capas de mapa; 1 migración, 2
campos del puerto de casos, 2 campos en la cola, 1 módulo de funciones puras y cambios en
`Preguntas.tsx`.

## Constitution Check

| Principio | Cómo lo cumple la 016 | Estado |
|---|---|---|
| I. Privacidad | El área se pide por CUI, nunca con la ubicación del vecino. La cola expone el estado del borrador, no su texto (SC-005) | ✅ |
| III. Seguridad verificable | La cola sigue con la misma RLS y los mismos roles (`puedeVerCasoSensible`); la vista conserva `security_invoker` | ✅ |
| IV. La IA ayuda, no decide | El chip solo informa que hay un borrador; aprobarlo sigue siendo de una persona | ✅ |
| VI. Portable | Sin SDK de nube; mismo endpoint en cualquier despliegue | ✅ |
| VII. Costo | Endpoint aparte cacheable en lugar de repetir polígonos en un endpoint `no-store` que se pide en cada movimiento | ✅ |
| VIII. Pruebas primero | La equivalencia `vence_en` ⇔ `vencido` en la base y la ausencia del texto del borrador en la cola se prueban antes | ✅ |
| IX. Bilingüe y accesible | Textos en es/en; vencida con texto e ícono; nombre accesible de la fila; borde del área con 3:1 | ✅ |
| X. Solo datos de demostración | Semillas de la 005 y la 006 | ✅ |
| XIII. Configurable | El plazo sale de `caso.respuesta_objetivo_dias` (catálogo); `max-age=300` repite la convención de `/ficha` | ✅ |

## Decisiones

- **D-211 · `GET /api/v1/obras/{cui}/area`**: `crearRutaAreaObra(d)` en
  `server/src/rutas/v1/fichas.ts`, montada junto a `crearRutaFicha` en `server/src/app.ts`. Usa un
  método nuevo del puerto de puntos, `areaDeObra(cui)` → `{ cui, estado, area } | undefined` (solo
  `activa` y `terminada`). `ETag` débil `W/"<sha-256 corto del JSON del área>"`; `coincideEtag` se
  mueve de `api-publica.ts` a un módulo compartido (`server/src/rutas/v1/etag.ts`) y lo usan las
  dos rutas. `Cache-Control: public, max-age=300`.
- **D-212 · Capa del área en `/mapa`**: `apps/web/src/mapa/areas.ts` con `useAreasObra(cuis)`: un
  `Map<cui, AreaGeoJson | null>` por montaje; pide solo los CUI nuevos; un error deja la entrada
  vacía sin reintentar en la sesión. `Mapa.tsx` arma una `FeatureCollection` y la pone en la fuente
  GeoJSON `obras-areas`, con las capas `obras-area` (`fill`) y `obras-area-borde` (`line`), creadas
  después de `load` y antes de los marcadores; se vuelven a agregar si el mapa se recrea (copia sin
  conexión). Sin manejadores de clic en esas capas (FR-007).
- **D-213 · Colores compartidos**: `capasAreaObra(fuente)` en `apps/web/src/mapa/estilo.ts` devuelve
  las dos capas con `COLOR_AREA_OBRA`, `OPACIDAD_AREA_OBRA` y `COLOR_BORDE_AREA_OBRA`. La capa
  `minimapa-area` de la 011 (D-165) usa la misma función: si la 011 se une antes, la 016 la cambia
  para usarla; si se une después, la 011 la usa al crearse. El contraste del borde se mide en
  `estilo.test.ts` contra `tierra` y `tierra` demo.
- **D-214 · Llegada (US4, P3)**: `Llegada` (`apps/web/src/punto/PantallaPunto.tsx`) llama a
  `useAreasObra([punto.obra.cui])` si hay CUI y pasa `area` a `MinimapaPMTiles`. Sin cambios en las
  props de la 011.
- **D-215 · Migración** `migrations/20261221001600_casos_triage.sql`: `create or replace view
  public.v_panel_casos with (security_invoker = true) as select` con las 23 columnas de hoy en el
  mismo orden y, al final:

  ```sql
  case when c.estado in ('abierto', 'en_revision', 'atencion_personal')
       then c.creado_en + ((public.parametro_vigente(
              'caso.respuesta_objetivo_dias', o.municipalidad_id, o.id) #>> '{}')::integer
            * interval '1 day')
  end as vence_en,
  exists (select 1 from public.fichas_obra f where f.obra_id = c.obra_id) as tiene_ficha
  ```

  Postgres solo admite agregar columnas al final en `create or replace view`, que es lo que se
  hace. Los permisos de la vista se conservan; la prueba los comprueba igual.
- **D-216 · Puerto y adaptadores de casos**: `CasoPanel` gana `venceEn: Date | null` y
  `tieneFicha: boolean`. `COLUMNAS_CASO_PANEL` y `aCasoPanel` en `adapters-aws/src/backend.ts`, y la
  consulta de `adapters-local/src/postgrest.ts`, piden las dos columnas nuevas.
- **D-217 · Cola**: en `server/src/rutas/v1/panel.casos.ts`, `vistaCola` agrega `venceEn` y
  `borrador: estadoBorrador(k)`, con `estadoBorrador = (k) => !admiteBorrador(k) ? 'sin' :
  k.ultimoBorrador !== null ? 'listo' : k.tieneFicha ? 'ficha_disponible' : 'sin'` (regla de P-1).
  El detalle
  (`GET /casos/{id}`) hereda los campos porque usa `vistaCola`. `CasoColaWeb` en
  `apps/web/src/panel/tipos.ts` gana los dos campos.
- **D-218 · Funciones de la web**: `apps/web/src/panel/triage.ts`: `antiguedad(creadoEn, ahora)` →
  horas el primer día, días después (redondeo hacia abajo); `vencimiento(caso, ahora)` →
  `{ tipo: 'faltan', dias }` (días hacia arriba), `{ tipo: 'hoy' }`, `{ tipo: 'vencida', dias }`
  (hacia abajo; «hoy» si es menos de un día) o `null` si `venceEn` es `null`. Si `vencido` es
  `true`, el resultado es siempre `vencida` (FR-015), aunque el reloj del teléfono diga otra cosa.
- **D-219 · Fila**: en `Preguntas.tsx` (rejilla de la 013, D-188), la celda «fecha» usa `<time
  dateTime>` con la antigüedad y una segunda línea con el vencimiento (ícono de reloj o de alerta del
  set de íconos de la app); la celda «estado» agrega `Insignia` con el chip. Tonos existentes de
  `Insignia`; sin tokens nuevos. El nombre accesible de la fila suma antigüedad, vencimiento y chip.

## Decisiones aprobadas

- **P-1 · Estado `ficha_disponible`** (aprobado por Marco el 2026-12-21). Regla de D-217, sin
  columna nueva: sin borrador, el caso admite borrador y la obra tiene ficha. En el panel se
  muestra «Ficha disponible» con la ayuda y el nombre accesible «La obra tiene ficha oficial; aún
  sin borrador de IA» (claves `panel.casos.borrador.fichaDisponible` y
  `panel.casos.borrador.fichaDisponibleAyuda`). Se descartó la etiqueta «Ficha oficial», que podía
  leerse como un caso ya respondido automáticamente, y la variante que marcaba respuestas armadas
  con la ficha (pedía otra columna).

## Choques con lo existente

- **C-1** `server/src/rutas/v1/panel.casos.test.ts` compara la forma de la cola: se amplía con los
  dos campos nuevos.
- **C-2** `apps/web/src/panel/Preguntas.test.tsx` (013) busca la fecha con `toLocaleDateString`: se
  cambia al texto de antigüedad.
- **C-3** `apps/web/src/mapa/Mapa.test.tsx` simula `maplibre-gl`: el doble gana `addSource`,
  `addLayer` y `getSource().setData` si no los tiene.
- **C-4** `coincideEtag` sale de `api-publica.ts`; sus pruebas (`api-publica.test.ts`) deben seguir
  en verde sin cambios.

## Plan de pruebas

| Nivel | Archivo | Qué cubre |
|---|---|---|
| DB | `tests/db/casos_triage.test.sql` | FR-011, FR-020, SC-003: `vence_en < now()` ⇔ `vencido` en los estados por atender (antes, en y después del plazo); `vence_en` nulo en los demás; `tiene_ficha`; las 23 primeras columnas iguales; `security_invoker`; `anon` no lee. **Primero** |
| Vitest | `packages/adapters-*/…casos…contrato` (ampliar) | FR-011, FR-020: `venceEn` y `tieneFicha` mapeados |
| Vitest | `server/src/rutas/v1/panel.casos.triage.test.ts` | FR-012, SC-005: `venceEn`, `borrador` en los tres casos, ningún texto de borrador en la cola, orden sin cambios. **Primero** |
| Vitest | `server/src/rutas/v1/obras.area.test.ts` | FR-001, FR-002, FR-003: área, `null`, `404` con `inactiva`, `Cache-Control`, `ETag` y `304` |
| Vitest | `server/src/rutas/v1/puntos.test.ts` (ampliar) | FR-004: la respuesta de `/mapa/puntos` no cambia (instantánea de campos) |
| Vitest | `apps/web/src/mapa/areas.test.ts` | FR-005, FR-008: un pedido por CUI; error sin reintento |
| Vitest | `apps/web/src/mapa/Mapa.test.tsx` (ampliar) | FR-005, FR-006, FR-007: fuente y dos capas, sin `on('click', 'obras-area')` |
| Vitest | `apps/web/src/mapa/estilo.test.ts` (ampliar) | FR-006: contraste del borde ≥ 3:1 |
| Vitest | `apps/web/src/punto/Llegada.test.tsx` (ampliar) | FR-010: `area` pasada al minimapa; sin área si falla |
| Vitest | `apps/web/src/panel/triage.test.ts` | FR-013, FR-014, FR-015, SC-003: tabla de antigüedades y vencimientos; `vencido` manda |
| Vitest | `apps/web/src/panel/Preguntas.test.tsx` (ampliar) | FR-013, FR-014, FR-016, FR-017, FR-018, FR-019: textos en es y en, chip, seis celdas, nombre accesible |
| Playwright | `tests/e2e/mapa-areas.spec.ts` | FR-005, FR-008, FR-009, SC-001, SC-002: diez movimientos, un pedido por área, endpoint caído, ningún otro origen |
| Playwright | `tests/e2e/panel-triage.spec.ts` | FR-014, FR-016, SC-003, SC-006: semillas con casos de 1, 4 y 9 días; KPI «vencidos» igual a filas vencidas |
| Playwright | `tests/e2e/panel-a11y.spec.ts` y `mapa.spec.ts` (ampliar) | SC-004 |

## Project Structure

```text
server/src/rutas/v1/fichas.ts, etag.ts, api-publica.ts      # D-211
server/src/app.ts                                            # montar la ruta
packages/ports/src/index.ts                                  # areaDeObra, CasoPanel (D-216)
packages/adapters-local/src/postgrest.ts
packages/adapters-aws/src/backend.ts
apps/web/src/mapa/areas.ts (+ .test.ts)                      # D-212
apps/web/src/mapa/estilo.ts, Mapa.tsx                        # D-212, D-213
apps/web/src/punto/PantallaPunto.tsx                         # D-214 (opcional)
migrations/20261221001600_casos_triage.sql                   # D-215
tests/db/casos_triage.test.sql
server/src/rutas/v1/panel.casos.ts                           # D-217
apps/web/src/panel/tipos.ts, triage.ts (+ .test.ts)          # D-217, D-218
apps/web/src/panel/Preguntas.tsx                             # D-219
apps/web/src/i18n/es.ts, en.ts
tests/e2e/mapa-areas.spec.ts, panel-triage.spec.ts
```

## Complexity Tracking

Sin desvíos de la constitución que justificar.
