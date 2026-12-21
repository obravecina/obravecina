# Implementation Plan: Llegada al punto con minimapa

**Branch**: `011-llegada-minimapa` | **Date**: 2026-12-21 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/011-llegada-minimapa/spec.md`.

## Summary

Un componente `MinimapaPMTiles` reutiliza lo que ya hace `/mapa` (estilo, `Protocol` único, copia
sin conexión) en un lienzo fijo de ~240 px. La llegada (`/p/:codigo/llegada`) lo usa con un
indicador de radio de tres estados que sale de la misma función pura que habilita la cámara. Lejos o
sin GPS no hay cifras. `/mapa` acepta `?punto=<codigo>`. Las props para `/proponer` quedan definidas
(US3, opcional). Sin backend ni migraciones.

## Technical Context

**Language/Version**: TypeScript estricto (catálogo de pnpm), React 19, Vite 8.

**Primary Dependencies**: `maplibre-gl` 6 y `pmtiles` 4 (ya instalados). **Sin dependencias
nuevas.**

**Storage**: Sin cambios. Lee la copia sin conexión de OPFS o IndexedDB con `crearAlmacen()`.

**Testing**: Vitest + Testing Library + happy-dom (funciones puras y componente con `maplibre-gl`
simulado), Playwright (`tests/e2e/`, con la geolocalización de `context.setGeolocation` y la
configuración de `playwright.config.ts`), axe en las e2e de accesibilidad.

**Target Platform**: PWA en Android de gama media con datos móviles (principio IX).

**Project Type**: Web (`apps/web`).

**Performance Goals**: El minimapa se dibuja con el fragmento de MapLibre que ya carga la app; no
añade dependencias. Una sola instancia de mapa por pantalla.

**Constraints**: Sin pedidos a otros orígenes; sin datos del vecino en ningún pedido; sin textos
fijos; sin cambios en `server/`, `packages/` ni `migrations/`.

**Scale/Scope**: 1 componente nuevo, 1 hook extraído de `Mapa.tsx`, 1 función de estado, cambios en
`PantallaPunto.tsx` (`Llegada`) y `Mapa.tsx` (`?punto=`); opcional, `Proponer.tsx`.

## Constitution Check

| Principio | Cómo lo cumple la 011 | Estado |
|---|---|---|
| I. Privacidad | La posición se usa solo en el teléfono para dibujar y calcular; ningún pedido la lleva (el minimapa no llama a `/api/v1/mapa/puntos`) | ✅ |
| II. Vecinos sin cuenta | Sin cambios | ✅ |
| III. Seguridad verificable | La validación del radio sigue en el servidor (`fuera_del_radio`); el indicador solo informa | ✅ |
| VI. Portable | Sin SDK de nube; mismas teselas propias | ✅ |
| VII. Costo | Sin servicios nuevos; teselas del propio origen o copia local | ✅ |
| VIII. Pruebas primero | La función de estado se prueba antes (tabla de casos), porque decide si se habilita la cámara | ✅ |
| IX. Bilingüe y accesible | Textos en es/en, indicador con texto y forma, `role="status"` por cambio, sin trampas de foco | ✅ |
| X. Solo datos de demostración | Pruebas con los puntos inventados de las semillas | ✅ |
| XIII. Configurable | `radioM` y `captura.espera_gps_s` salen del catálogo. `UMBRAL_LEJOS_M` (ya existente) y `FACTOR_ACERCANDOSE` son constantes de **presentación**: no habilitan ni bloquean nada | ✅ con nota |

**Nota XIII**: `FACTOR_ACERCANDOSE` solo cambia un texto de ayuda. Marco aprobó el 2026-12-21
dejarlo como constante de presentación junto a `UMBRAL_LEJOS_M`, sin migración ni entrada en el
catálogo.

## Decisiones

- **D-161 · Umbral compartido.** La llegada usa `UMBRAL_LEJOS_M` y `estadoUbicacion` de `/mapa`, con
  la lista de un solo punto. Mismo criterio en todas las pantallas.
- **D-162 · Una sola función decide el indicador y el botón.** Nueva función pura
  `estadoLlegada({ posicion, sinGps, punto, desde, ahora })` en `apps/web/src/punto/llegada.ts`,
  que devuelve el estado y `habilitado`. `Llegada` deja de calcular `habilitado` por su cuenta.
  Envuelve `dentroDelRadio`, `distanciaM`, `rumbo` y `cardinal` de `@obravecina/domain`.
- **D-163 · `FACTOR_ACERCANDOSE = 4`** en `apps/web/src/mapa/zona.ts`, junto a `UMBRAL_LEJOS_M`
  (aprobada por Marco: constante de presentación, sin catálogo).
- **D-164 · Hook `useFuenteMapa(cfg)`** extraído de `Mapa.tsx` (el efecto que crea el almacén, lee
  la copia, la pone en el `Protocol` y calcula el centro). Lo usan `Mapa` y `MinimapaPMTiles`;
  `Mapa` sigue recreando el mapa al guardar o borrar la copia.
- **D-165 · `MinimapaPMTiles`** en `apps/web/src/mapa/MinimapaPMTiles.tsx`:

  ```ts
  interface PropsMinimapa {
    centro: { lng: number; lat: number };      // punto, o el de la obra
    zoom?: number;                             // por defecto 16 (cerca) o 13 (lejos)
    punto?: { lng: number; lat: number; radioM?: number };
    posicion?: { lng: number; lat: number };   // solo si el estado lo permite
    area?: AreaGeoJson;                        // Polygon | MultiPolygon (US3)
    rumbo?: number;                            // grados, línea desde `posicion` (US3)
    alTocar?: (lngLat: { lng: number; lat: number }) => void; // si existe, es interactivo
    etiqueta: string;                          // nombre accesible, ya traducido
    alFallar?: () => void;                     // sin WebGL: el padre muestra el respaldo
  }
  ```

  Capas: GeoJSON propio (`minimapa-radio`: polígono de 64 lados armado con `desplazar()` de
  `packages/domain/src/geo.ts`, que ya existe, sin dependencias nuevas; `minimapa-area`;
  `minimapa-rumbo`) y marcadores como en `/mapa`. Los colores de las capas nuevas van en
  `estilo.ts` (un `.ts`, como los del estilo actual); los CSS y los `.tsx` usan solo `var(--…)`,
  como exige `sin-colores-literales.test.ts`. `interactive` es `alTocar !== undefined`. `attributionControl` compacto en modo
  real, con el texto `mapa.atribucion`.
- **D-166 · `/mapa?punto=<codigo>`.** `Mapa` lee el parámetro con `URLSearchParams`, pide
  `GET /api/v1/puntos/{codigo}` (ya existe, sin datos del vecino), centra con `bboxAlrededor` y fija
  `seleccion`. Un código inválido se ignora.
- **D-167 · `/proponer` (US3, opcional).** `Proponer.tsx` monta `MinimapaPMTiles` con `area`,
  `posicion`, `rumbo` y `alTocar` (que calcula el rumbo con `rumbo()` del dominio y redondea como
  `MapaPropuesta`). Si `alFallar`, vuelve a `MapaPropuesta`. El `data-testid="mapa-propuesta"` se
  conserva en el respaldo para las e2e actuales.

## Choques con lo existente

- **C-1** `tests/e2e/radio-y-gps.spec.ts` y `mapa.spec.ts` buscan textos de la llegada actual
  (`/\d+ m/`, «Abrir la cámara»). Se conservan: la distancia sigue en metros y el botón no cambia de
  nombre. La frase con grados (`llegada.distancia`) se reemplaza por `mapa.distancia` y
  `mapa.distanciaKm`; las claves viejas se borran de `es.ts` y `en.ts`.
- **C-2** `Mapa.test.tsx` simula `maplibre-gl`; el hook extraído debe seguir pasando esas pruebas
  sin cambiar los textos.

## Plan de pruebas

| Nivel | Archivo | Qué cubre |
|---|---|---|
| Vitest | `apps/web/src/punto/llegada.test.ts` | FR-005, FR-009, SC-003: tabla de estados (sin GPS, buscando, lejos del umbral, lejos, acercándote, impreciso en espera, impreciso vencido, dentro) y `habilitado` |
| Vitest | `apps/web/src/mapa/MinimapaPMTiles.test.tsx` | FR-001, FR-002, FR-007, FR-011, FR-012: estilo del `configMapa`, sin segundo `addProtocol`, círculo del radio, `interactive: false`, nombre accesible, `alFallar` sin WebGL |
| Vitest | `apps/web/src/mapa/useFuenteMapa.test.ts` | FR-003: con copia guardada llama a `usarCopiaLocal` antes de crear el mapa |
| Vitest | `apps/web/src/punto/Llegada.test.tsx` | FR-004, FR-009, FR-010, FR-013: textos por estado en es y en, sin grados, sin cifras lejos, respaldo sin WebGL |
| Vitest | `apps/web/src/mapa/Mapa.test.tsx` (ampliar) | FR-008: `?punto=` centra y elige |
| Playwright | `tests/e2e/llegada-minimapa.spec.ts` | FR-002, FR-004, FR-005, FR-009, SC-001, SC-002: cerca (140 m), dentro, lejos (1000 km), permiso denegado; escucha `page.on('request')` y falla con otro origen |
| Playwright | `tests/e2e/a11y-llegada.spec.ts` | FR-006, FR-012, SC-004: axe en los tres estados |
| Playwright | `tests/e2e/sin-conexion.spec.ts` (ampliar) | FR-003, SC-005: copia guardada, red cortada, minimapa dibujado |

Sin pruebas de base de datos: la 011 no la toca.

## Project Structure

```text
apps/web/src/
├── mapa/
│   ├── MinimapaPMTiles.tsx        # nuevo (D-165)
│   ├── MinimapaPMTiles.test.tsx   # nuevo
│   ├── useFuenteMapa.ts           # nuevo, extraído de Mapa.tsx (D-164)
│   ├── useFuenteMapa.test.ts      # nuevo
│   ├── Mapa.tsx                   # usa el hook; lee ?punto= (D-166)
│   ├── zona.ts                    # + FACTOR_ACERCANDOSE (D-163)
│   └── mapa.css                   # + .minimapa (altura con token)
├── punto/
│   ├── llegada.ts                 # nuevo: estadoLlegada (D-162)
│   ├── llegada.test.ts            # nuevo
│   ├── Llegada.test.tsx           # nuevo
│   └── PantallaPunto.tsx          # Llegada con minimapa e indicador
├── propuesta/Proponer.tsx         # opcional (US3, D-167)
├── estilos/tokens.css             # + --minimapa-alto: 15rem (240 px)
└── i18n/es.ts, en.ts              # claves llegada.* nuevas
tests/e2e/
├── llegada-minimapa.spec.ts       # nuevo
└── a11y-llegada.spec.ts           # nuevo
```

## Complexity Tracking

Sin desvíos de la constitución que justificar.
