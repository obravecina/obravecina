# Implementation Plan: Mapa y panel más claros

**Branch**: `013-ui-mapa-panel` | **Date**: 2026-12-21 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/013-ui-mapa-panel/spec.md`.

## Summary

Cambios solo en `apps/web`: funciones puras para agrupar y ordenar los puntos del mapa y para
filtrar, ordenar y resumir la cola de casos; componentes que las usan; CSS con los tokens de la
010. Ninguna ruta, API ni tabla cambia.

## Technical Context

**Language/Version**: TypeScript estricto, React 19, Vite 8, CSS con `tokens.css`.

**Primary Dependencies**: Las de la 010 (`NavPildoras`, `Insignia`, `Aviso`, `Boton`). **Sin
dependencias nuevas.**

**Storage**: Sin cambios. La elección «Por obra | Cercanos» vive solo en el estado de la pantalla
(no se guarda).

**Testing**: Vitest + Testing Library (funciones puras y componentes), `contraste.test.ts` y
`tokens.test.ts` (tokens nuevos), Playwright (`mapa.spec.ts`, `panel-*.spec.ts`) con axe.

**Target Platform**: `/mapa` en Android de gama media y escritorio; panel en escritorio.

**Project Type**: Web (`apps/web`).

**Constraints**: Sin textos fijos; sin colores literales fuera de `tokens.css`; sin cambios en
`server/`, `packages/` ni `migrations/`; las e2e existentes se ajustan solo en selectores de texto
que cambian.

## Constitution Check

| Principio | Cómo lo cumple la 013 | Estado |
|---|---|---|
| I. Privacidad | El orden por cercanía se calcula en el teléfono; la consulta sigue usando el rectángulo visible | ✅ |
| III. Seguridad verificable | La navegación agrupa, pero los permisos siguen en el servidor y las rutas no cambian; cada entrada respeta las mismas funciones de rol (`puedeGestionarCanales`, `veIntegracion`, …) | ✅ |
| VI. Portable | Solo frontend | ✅ |
| VIII. Pruebas primero | La visibilidad por rol de la navegación (permisos) se prueba antes de cambiarla | ✅ |
| IX. Bilingüe y accesible | Textos en es/en; estados con texto además de color; contraste AA medido por `contraste.test.ts` | ✅ |
| X. Solo datos de demostración | Pruebas con semillas de demostración | ✅ |
| XIII. Configurable | Reúsa `UMBRAL_LEJOS_M`; los mini-KPI no introducen números de comportamiento | ✅ |

## Decisiones

- **D-181 · `agruparPorObra(puntos)` y `cercanos(puntos, posicion)`** en
  `apps/web/src/mapa/lista.ts`. Agrupa por `obra.cui` (o por `obra.nombre` si no hay CUI), en el
  orden en que llega la primera aparición de cada obra. `cercanos` filtra a `UMBRAL_LEJOS_M` y
  ordena por `distanciaM`.
- **D-182 · `useVistaLista(estado)`**: `{ vista, elegir }`; mientras `elegida === undefined`,
  `vista = estado === 'ok' ? 'cercanos' : 'por_obra'`.
- **D-183 · Selector**: dos `<button aria-pressed>` dentro de `role="group"` con `aria-label`;
  «Cercanos» con `aria-disabled` y `aria-describedby` hacia su motivo (no `disabled`, para que el
  motivo se pueda leer con el foco).
- **D-184 · Barra sin conexión**: `ControlSinConexion` conserva su lógica y sus pruebas; cambia el
  marcado a una `<section class="mapa-sin-conexion-barra">` con un `<h2>` visualmente oculto y una
  línea flexible. La clave `mapa.sinConexion.barra` recibe `{ tamano }`.
- **D-185 · Dos columnas**: `.vista-mapa` usa `grid-template-columns: minmax(0, 3fr) minmax(0, 2fr)`
  desde `64rem`; el lienzo queda `position: sticky` arriba; la altura del lienzo pasa a
  `min(70vh, 40rem)` en escritorio.
- **D-186 · Atribución**: modo real con `attributionControl: false` y un componente propio
  `AtribucionMapa` (texto corto `mapa.atribucionCorta` + botón (i) que muestra `mapa.atribucion`
  y los créditos del extracto); modo demo, `mapa.pie` en la misma línea.
- **D-187 · Navegación del panel**: `gruposPanel(sesion)` en `apps/web/src/panel/navegacion.ts`
  devuelve las 1–4 secciones y las subpáginas de Configuración usando las mismas condiciones que hoy
  arman `enlacesNav`. `seccionActual` sigue sirviendo para cada nivel: la sección es la del grupo
  cuyo prefijo o subpágina coincide.
- **D-188 · Cola**: `apps/web/src/panel/cola-casos.ts` con `kpis(totales)`, `filtrar(cola, filtro)`,
  `ordenarUrgentes(cola)` (estable) y `categoria(caso)` (la más grave + las demás). `Preguntas.tsx`
  usa una lista `<ul role="list">` con filas en rejilla CSS (`grid-template-columns: auto 1fr auto
  auto auto auto`) y etiquetas ocultas por celda, en lugar de `<table>`, porque en el teléfono la
  fila se apila.
- **D-189 · Tokens nuevos**: `--ambar-fondo` y `--ambar-borde` (franja demo, texto en `--noche`),
  `--urgente-borde` (= `--coral`); `Aviso` gana el tono `demo`; el panel usa
  `<Aviso tono="demo">` para `panel.demoBanner`.

## Choques con lo existente

- **C-1** `tests/e2e/mapa.spec.ts` usa el enlace «Esquina del parque» de la lista y el texto «Obra de
  demostración». En «Por obra» el nombre del punto sigue siendo enlace y la obra pasa a la cabecera:
  se ajusta el selector de la obra, no el del punto.
- **C-2** Las e2e del panel que hacen clic en píldoras («Claves de API», «Envíos», «Auditoría») pasan
  por «Configuración» y luego la subnavegación. Se actualizan en la misma tarea.
- **C-3** `Mapa.test.tsx` busca «Proponer un punto» dentro de cada `li`: pasa a la cabecera de la
  obra.

## Plan de pruebas

| Nivel | Archivo | Qué cubre |
|---|---|---|
| Vitest | `apps/web/src/mapa/lista.test.ts` | FR-003, FR-004, FR-009, SC-001 |
| Vitest | `apps/web/src/mapa/Mapa.test.tsx` (ampliar) | FR-001, FR-002, FR-005, FR-006, FR-008 |
| Vitest | `apps/web/src/mapa/ControlSinConexion.test.tsx` | FR-006: los cuatro estados en la barra |
| Vitest | `apps/web/src/panel/navegacion.test.ts` | FR-010, FR-011, FR-012: secciones por rol (administradora, lectura, integración, demo), rutas sin cambio. **Primero** (permisos) |
| Vitest | `apps/web/src/panel/cola-casos.test.ts` | FR-013 a FR-015, FR-017, SC-004 |
| Vitest | `apps/web/src/panel/Preguntas.test.tsx` | FR-013 a FR-018, rol de solo totales |
| Vitest | `apps/web/src/estilos/contraste.test.ts` (ampliar) | FR-019: ámbar y borde urgente |
| Playwright | `tests/e2e/mapa.spec.ts` (ajustar) + `tests/e2e/mapa-vistas.spec.ts` | FR-001 a FR-008, SC-002 |
| Playwright | `tests/e2e/panel-navegacion.spec.ts` | FR-010, FR-011, SC-003 |
| Playwright | `tests/e2e/panel-a11y.spec.ts` (ampliar) | SC-005 |

## Project Structure

```text
apps/web/src/
├── mapa/
│   ├── lista.ts, lista.test.ts            # D-181
│   ├── useVistaLista.ts                   # D-182
│   ├── SelectorVista.tsx                  # D-183
│   ├── AtribucionMapa.tsx                 # D-186
│   ├── ControlSinConexion.tsx             # D-184 (marcado)
│   ├── Mapa.tsx                           # usa lo anterior
│   └── mapa.css                           # D-185
├── panel/
│   ├── navegacion.ts, navegacion.test.ts  # D-187
│   ├── cola-casos.ts, cola-casos.test.ts  # D-188
│   ├── Panel.tsx                          # fila + subnavegación
│   ├── Preguntas.tsx                      # KPI, filtros, filas
│   └── estilos del panel (administracion.css)
├── componentes/ui/Aviso.tsx               # tono 'demo'
├── estilos/tokens.css                     # D-189
└── i18n/es.ts, en.ts
```

## Complexity Tracking

Sin desvíos de la constitución que justificar.
