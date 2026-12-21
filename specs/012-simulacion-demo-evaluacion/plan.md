# Implementation Plan: Simulación de captura en obras de demostración

**Branch**: `012-simulacion-demo-evaluacion` | **Date**: 2026-12-21 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/012-simulacion-demo-evaluacion/spec.md`.

## Summary

Un módulo nuevo `apps/web/src/simulacion/` agrega la ruta `/p/:codigo/simulacion` y un botón en la
ficha y la llegada de los puntos de demostración. La marca sale de `obra.demostracion` de la vista
pública de la 007/010. La simulación reúsa la cámara (`getUserMedia`), la silueta y el componente
`Revision` (difuminado real) y no importa nada de la cola ni del envío: una regla de ESLint lo
impide. Sin backend ni migraciones.

## Technical Context

**Language/Version**: TypeScript estricto, React 19, Vite 8.

**Primary Dependencies**: las de la captura (worker de difuminado con `onnxruntime-web` y
`@obravecina/edge-blur`). **Sin dependencias nuevas.**

**Storage**: Ninguno. La simulación no escribe en IndexedDB ni en OPFS.

**Testing**: Vitest + Testing Library (componentes, con `Revision` y `getUserMedia` simulados),
ESLint (regla de importaciones), Playwright con `--use-fake-device-for-media-stream`, axe.

**Target Platform**: PWA en Android de gama media; también escritorio con cámara web.

**Project Type**: Web (`apps/web`).

**Constraints**: Cero pedidos distintos de `GET`; cero escrituras locales; sin GPS; sin textos
fijos; `sin-difuminado-falso.sh` intacto; nada en `server/`, `packages/` ni `migrations/`.

## Constitution Check

Ver «Revisión constitucional» en [spec.md](./spec.md): sin conflicto en I, II, III, V, VIII, IX, X y
XIII. Puertas de este plan:

| Puerta | Verificación |
|---|---|
| I. Sin envío ni almacenamiento | Regla de ESLint (D-172) + prueba de unidad + e2e con escucha de red e IndexedDB |
| I. Difuminado real | Reúso de `Revision`; la prueba falla si `simulacion/` menciona `VITE_DIFUMINADO_FALSO` |
| III. Falla cerrado | Pruebas de `useEsDemostracion` con 404, error, sin red y `false` |
| VIII. Pruebas primero | Fases 2 y 3 empiezan por las pruebas y deben fallar |

## Decisiones

- **D-171 · `useEsDemostracion(cui)`** en `apps/web/src/simulacion/demostracion.ts`:
  `GET /api/v1/publica/obras/{cui}`; devuelve `true` solo con `obra.demostracion === true`; en
  cualquier otro caso, `false`. Una sola consulta por punto, sin reintentos ni caché propia (la
  respuesta ya tiene caché pública de la 007).
- **D-172 · Frontera de módulo.** Bloque nuevo en `eslint.config.*` para
  `apps/web/src/simulacion/**`: `no-restricted-imports` con los patrones de SDK de nube que ya existen
  (`sdkDeNube`) más `**/cola/**`, `**/cola/pendientes-difuminar*`, `**/cola/envio*`,
  `**/opinion/**` y `**/dispositivo/token*`. En la configuración plana, el bloque reemplaza la regla
  entera: por eso repite `sdkDeNube`.
- **D-173 · `CamaraSimulada`**: `getUserMedia({ video: { facingMode: 'environment' }, audio: false })`,
  `<video>` + `<img class="silueta-simulacion">` con `opacity: var(--silueta-simulacion-opacidad)`
  (token `0.6`) y botón «Tomar foto». Sin `useSensores`, sin worker de alineación, sin disparo
  automático. Al desmontar: `track.stop()` y `URL.revokeObjectURL`.
- **D-174 · Revisión**: `<Revision original={foto} placasBajoMeta={…} onLista={terminar}
  onError={descartar} />`. `onError` muestra `errores.difuminado.<motivo>` y vuelve al estado
  inicial; nunca llama a `guardarPendiente`.
- **D-175 · Ruta**: `PantallaPunto` agrega `paso === 'simulacion'` → `<Simulacion punto={punto} />`
  (import diferido con `React.lazy`, para no sumar al fragmento de entrada). El estado del punto
  `inactivo` sigue mostrando su mensaje.
- **D-176 · Etiqueta**: componente `EtiquetaSimulacion` fijo arriba del contenido (no `position:
  fixed`, para no tapar la cámara con zoom de texto), `role="note"`, tono ámbar de los tokens.
  `document.title` = `t('simulacion.tituloPagina')`.

## Plan de pruebas

| Nivel | Archivo | Qué cubre |
|---|---|---|
| Vitest | `apps/web/src/simulacion/demostracion.test.ts` | FR-001, FR-002: `true` solo con `demostracion === true`; 404, 500, rechazo de `fetch` y sin CUI → `false` |
| Vitest | `apps/web/src/simulacion/Simulacion.test.tsx` | FR-003 a FR-009, FR-012 a FR-014: etiqueta siempre visible; opacidad por token; `Revision` recibe la foto; `onError` descarta; `fetch` solo con `GET`; `indexedDB.open` nunca llamado (espía); `geolocation` nunca llamado; sin `Opinion` |
| Vitest | `apps/web/src/simulacion/frontera.test.ts` | FR-007, FR-008, FR-011: lee los archivos de `simulacion/` y falla si importan la cola, el envío, la opinión o mencionan `VITE_DIFUMINADO_FALSO` (además de ESLint) |
| Vitest | `apps/web/src/punto/PantallaPunto.simulacion.test.tsx` | FR-001, FR-002, FR-010: botón solo con la marca; la llegada real sigue igual |
| Playwright | `tests/e2e/simulacion-demo.spec.ts` | FR-001, FR-004 a FR-008, SC-001: ubicación lejana, botón, cámara falsa, foto, revisión, final; `page.on('request')` falla con un método distinto de `GET`; cuenta las bases de IndexedDB y sus almacenes antes y después |
| Playwright | `tests/e2e/simulacion-no-real.spec.ts` | FR-002, FR-003, SC-002: punto de una obra no de demostración (con `page.route` que devuelve `demostracion: false` en la vista pública) |
| Playwright | `tests/e2e/a11y-simulacion.spec.ts` | FR-015, SC-004 |
| CI | `tests/despliegue/sin-difuminado-falso.sh` (sin cambios) | FR-011, SC-003 |

## Project Structure

```text
apps/web/src/
├── simulacion/                      # nuevo
│   ├── demostracion.ts              # useEsDemostracion (D-171)
│   ├── Simulacion.tsx               # pasos: cámara → revisión → final (D-173, D-174)
│   ├── CamaraSimulada.tsx
│   ├── EtiquetaSimulacion.tsx       # D-176
│   ├── simulacion.css
│   └── *.test.ts(x)
├── punto/PantallaPunto.tsx          # botón y paso 'simulacion' (D-175)
├── estilos/tokens.css               # --silueta-simulacion-opacidad: 0.6
└── i18n/es.ts, en.ts                # simulacion.*
eslint.config.*                      # bloque de D-172
tests/e2e/simulacion-*.spec.ts, a11y-simulacion.spec.ts
```

## Complexity Tracking

Sin desvíos de la constitución que justificar.
