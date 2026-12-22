# Implementation Plan: Política de seguridad del HTML en producción

**Branch**: `014-csp-html-produccion` | **Date**: 2026-12-21 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/014-csp-html-produccion/spec.md`. Consulta al skill
`aws-amplify` (solo lectura, sin llamadas a AWS): `references/core-routes.md` («Response Headers»,
`spa_fallback`), `references/integration-overview.md` (variables de integración solo en el
servidor), `references/firewall.md` y el README de `@aws-amplifygen3/adapter-nodejs` 1.0.0
(`--route` repetible, prefijos literales anclados, `/` no puede tapar el estático).

## Summary

Una función pura arma la política. Hono la agrega cuando sirve el HTML: con el manifiesto que
parchea `scripts/desplegar-preview.sh` (paso «e»), eso cubre la primera visita a toda ruta de la SPA
desplegada. El build la pone además como meta en `index.html`, para `/` estático y las copias en
caché. El service worker la agrega a sus navegaciones. `cabecerasMarco` no cambia. El origen del
bucket entra por una variable de build validada (meta y SW) y por la configuración del servidor
(Hono).

## Technical Context

**Language/Version**: TypeScript estricto; Vite 8 (plugin `transformIndexHtml`), Workbox 7
(`injectManifest`), Hono.

**Primary Dependencies**: Ninguna nueva.

**Storage**: Sin cambios.

**Testing**: Vitest (función, plugin, service worker con un `Response` simulado, rutas de Hono),
verificación del `dist/` en el CI, Playwright con un proyecto `produccion` sobre `vite preview`
(escucha `securitypolicyviolation` y pedidos a otros orígenes).

**Target Platform**: Chromium, Firefox y Safari móviles recientes.

**Project Type**: Web + servidor.

**Constraints**: Sin `'unsafe-inline'` ni `'unsafe-eval'` en producción; sin tocar `cabecerasMarco`;
sin migraciones; `pnpm dev` y sus e2e no cambian de política.

## Constitution Check

| Principio | Cómo lo cumple la 014 | Estado |
|---|---|---|
| I. Privacidad | La política impide mandar datos a terceros (`connect-src` cerrado) y `Referrer-Policy: no-referrer` | ✅ |
| III. Seguridad verificable (ASVS 5.0 N2, V3) | CSP estricta, aislamiento de origen, permisos mínimos; pruebas automáticas en build, SW, servidor y e2e | ✅ |
| VI. Portable | La misma función en Amplify, Docker y Google Cloud; el origen de fotos se configura, no se fija | ✅ |
| VII. Costo | Sin cómputo extra: las rutas de la SPA ya llegan al servidor hoy (parche del manifiesto); la 014 solo agrega cabeceras | ✅ |
| VIII. Pruebas primero | Las pruebas de la política y del marco se escriben antes | ✅ |
| XI. Amplify como lo indica AWS | Cabeceras desde la app y no desde `amplify.jsonc` (que no las admite), según el skill | ✅ |
| XII. Agentes con límites | Los cambios a `scripts/desplegar-preview.sh` se editan y prueban, no se ejecutan | ✅ |

## Decisiones

- **D-191 · `politicaSeguridad({ origenesFotos, modo })`** en
  `packages/domain/src/seguridad/politica.ts` (pura, sin nube): devuelve `{ cspCabecera, cspMeta,
  cabeceras }`. `modo: 'produccion' | 'desarrollo'`; desarrollo agrega `'unsafe-inline'` y `ws:
  wss:` como hoy `cabecerasApp`. `validarOrigen(texto)` acepta `https://host[:puerto]`, y `http://`
  solo hacia `localhost`, `127.0.0.1`, `[::1]` o un nombre de servicio sin puntos (SeaweedFS o MinIO
  en Docker). La regla no depende del modo: el build de Docker también es de producción. `cspMeta`
  nunca lleva `frame-ancestors` (FR-018); `cspCabecera` sí.
- **D-192 · Plugin `obravecina:csp-meta`** en `apps/web/vite.config.ts`: en `apply: 'build'`,
  `transformIndexHtml` inserta `<meta http-equiv="Content-Security-Policy" content="…">` como
  primer hijo de `<head>`. Lee `OBRAVECINA_CSP_ORIGENES` (lista separada por comas) de
  `process.env` en Node; nunca la expone al cliente. `cabecerasApp` pasa a armarse con la misma
  función en modo desarrollo, y `preview.headers` en modo producción (FR-012).
- **D-193 · Service worker**: el manejador de `NavigationRoute` envuelve
  `createHandlerBoundToURL('/index.html')` y devuelve `new Response(r.body, { status, statusText,
  headers })` con las cabeceras de la política. Las cabeceras se arman en el build (Vite `define`
  de un JSON con la política, sin variables de entorno del cliente). La lista `denylist` de
  `/insertar/*` no cambia.
- **D-194 · Hono**: `conFallbackSpa` recibe `cabecerasHtml` (opcional) y las agrega en
  `servidor.get('*')` y en `/obras/:cui`, junto al `Cache-Control` de hoy. `main.ts` las arma con
  `politicaSeguridad` y los orígenes de fotos de la configuración: en Amplify,
  `https://${BUCKET_NAME}.s3.${BUCKET_REGION}.amazonaws.com`; en Docker, el origen de
  `OBRAVECINA_S3_ENDPOINT`. `cabecerasMarco()` no se toca y la ruta del marco se registra antes, como
  hoy.
- **D-195 · Variable de build** `OBRAVECINA_CSP_ORIGENES`. `scripts/desplegar-preview.sh` (lo corre
  solo Marco) hoy obtiene `AMPLIFY_BACKEND_URL` con `aws amplifygen3 backend info`. Junto a eso se le
  agrega el origen del bucket, a partir de la integración S3 del entorno (`BUCKET_NAME` y
  `BUCKET_REGION`, por ejemplo con `aws amplifygen3 integration get`). Si no lo resuelve, termina
  con un error explícito y código distinto de 0 antes de compilar (FR-016). Aprobado por Marco: la
  edición del script va en el PR de implementación de la 014, no en la rama de documentación. En el
  CI, local y Docker la variable puede quedar vacía o con el origen local compatible con S3; el
  aviso del plugin no rompe el build (FR-017).
- **D-196 · `amplify.jsonc` frente al parche del manifiesto: decidido (a).** `amplify.jsonc` declara
  `spa_fallback: /index.html` (estático), pero el script cambia el `fallback` del manifiesto al
  cómputo. Marco eligió el 2026-12-21 documentar el parche y apoyarse en él para esta entrega: es el
  único camino de despliegue que funciona hoy (ADR 0004). Si algún día vuelve el build en la nube,
  las rutas de la SPA quedarían solo con la meta y el service worker; la alternativa (b), agregar
  `--route /panel --route /operacion --route /insertar` a `deploy.build`, queda anotada para
  entonces. Pendiente en `preview`: si `/` recibe la CSP como cabecera desde Hono o depende de la
  meta y del service worker (T023).
- **D-198 · El marco no se toca.** `/insertar/*` sigue en la `denylist` de `NavigationRoute`, y el
  manejador de navegación del service worker además comprueba la ruta y devuelve la respuesta de red
  sin cambios si empieza por `/insertar/` (doble barrera, FR-009).
- **D-197 · Estilos**: se verifica que el build no genere `<style>` en línea ni atributos `style` en
  el HTML (Vite emite `<link>`). Los estilos que MapLibre y React ponen por JavaScript
  (`element.style`) no los bloquea `style-src 'self'`. Si apareciera un estilo en línea inevitable,
  se usa su hash, nunca `'unsafe-inline'`.
- **D-199 · Sin COEP en producción; el service worker no intercepta otros orígenes** (corrección
  tras la primera prueba en `preview`). Con `Cross-Origin-Embedder-Policy: credentialless` en el
  documento, Chrome exige COEP también en el script de cada worker cargado por URL. Amplify sirve
  `maplibre-gl-worker-*.mjs` y `difuminado.worker-*.js` como estáticos del CDN, sin cabeceras
  propias, así que el worker del mapa no arrancaba («Worker failed to load», un _Issue_ de
  DevTools, no una violación CSP) y `/mapa` quedaba en blanco. Además, la ruta de siluetas del
  service worker (`-silueta.webp`) no miraba el origen: tomaba las imágenes firmadas de S3
  (`reducidas/{uuid}-silueta.webp`), y bajo COEP su respuesta opaca sin
  `Cross-Origin-Resource-Policy` se bloqueaba (`ERR_FAILED`). Decisión: COEP solo en desarrollo
  (el servidor de Vite sí lo pone en cada archivo). `crossOriginIsolated` deja de valer `true` en
  producción y el difuminado usa un hilo (ya previsto en 002 D-35); Safari no admite
  `credentialless`, así que allí ya era así. Se mantienen COOP, la CSP completa y la
  `Permissions-Policy`. El service worker solo guarda en caché siluetas del propio origen o de
  `OBRAVECINA_CSP_ORIGENES` (`esSiluetaCacheable`); `vite preview` pone las cabeceras solo en las
  respuestas HTML, como Amplify, para que las e2e de `produccion` vean lo mismo que el CDN.

## Riesgo aceptado

Si `/` sale del `index.html` estático, su primera visita (sin service worker) tiene solo la meta
CSP: sin `frame-ancestors`, COOP ni `Permissions-Policy`. El navegador aplica la
`Permissions-Policy` por defecto (cámara y ubicación piden permiso igual). `/` no usa cámara ni
ubicación y no tiene acciones sensibles, así que el riesgo de clickjacking es bajo. El panel, la
captura y el mapa reciben las cabeceras de Hono desde la primera visita. SC-004 lo comprueba en
`preview`.

## Plan de pruebas

| Nivel | Archivo | Qué cubre |
|---|---|---|
| Vitest | `packages/domain/src/seguridad/politica.test.ts` | FR-001, FR-002, FR-003, FR-006, FR-007: directivas exactas, sin `unsafe-*` ni comodines, `validarOrigen` con casos válidos e inválidos. **Primero** |
| Vitest | `apps/web/vite.csp.test.ts` | FR-004, FR-006, FR-012: el plugin inserta la meta en build, no en dev; falla con un origen inválido |
| Vitest | `apps/web/src/sw.cabeceras.test.ts` | FR-005: el manejador de navegación agrega las cabeceras; `/insertar/*` no pasa por él |
| Vitest | `server/src/app.csp.test.ts` | FR-008, FR-009, SC-003: cabeceras en `/mapa` y `/obras/{cui}`; `/insertar/obras/{cui}` igual a la instantánea de `cabecerasMarco` de hoy |
| Vitest | `tests/despliegue/desplegar-preview.test.ts` (ampliar) | D-195: el script exige `OBRAVECINA_CSP_ORIGENES` |
| CI | paso `pnpm csp:verificar` (`tools/web/csp.ts`) tras el build de la web | FR-013 |
| Playwright | proyecto `produccion` en `playwright.config.ts` (`vite build` + `vite preview` con `/api` al servidor) y `tests/e2e/csp-produccion.spec.ts` | FR-010, FR-011, SC-001, SC-002: `/mapa`, llegada, captura con difuminado, copia sin conexión, alta con QR; inyección de `<script>` bloqueada |
| Playwright | `tests/e2e/csp-service-worker.spec.ts` | FR-005, US2: segunda navegación con cabeceras; `crossOriginIsolated` en Chromium |
| Playwright | `tests/e2e/rendimiento-difuminado.spec.ts` (sin cambios, en el proyecto `produccion`) | SC-005 |
| Manual (Marco) | `preview` | SC-004 |

## Project Structure

```text
packages/domain/src/seguridad/politica.ts (+ .test.ts)   # D-191
apps/web/vite.config.ts                                   # D-192
apps/web/src/sw.ts                                        # D-193
server/src/app.ts, server/src/main.ts                     # D-194
tools/web/csp.ts (+ .test.ts), package.json, ci.yml       # FR-013
scripts/desplegar-preview.sh                              # D-195 (se edita, no se ejecuta)
playwright.config.ts, tests/e2e/csp-*.spec.ts
docs/despliegue-aws.md                                    # FR-014
```

## Complexity Tracking

| Desvío | Por qué hace falta | Alternativa más simple descartada |
|---|---|---|
| Tres capas para una política | `/` y los despliegues con `spa_fallback` salen del estático (sin cabeceras) y el service worker sirve el HTML desde su caché | Solo cabeceras en Hono: no llegan a `/` estático ni a las visitas servidas por el SW |
