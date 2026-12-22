# Feature Specification: Política de seguridad del HTML en producción

**Feature Branch**: `014-csp-html-produccion`

**Created**: 2026-12-21

**Status**: Draft

**Input**: User description: "014 · Emitir una Content-Security-Policy estricta (y revisar COOP, COEP
y Permissions-Policy de cámara y ubicación) en las respuestas HTML principales (`/mapa` y la SPA)
en producción y preview, compatible con Amplify Gen 3, MapLibre + PMTiles del mismo origen, glifos
`.pbf` locales, ONNX/WebAssembly (`edge-blur`), `blob:` y `data:` estrictamente necesarios y `uqr`.
Mantener intacta `cabecerasMarco` en `/insertar/obras/:cui` y sin regresiones en `tests/e2e/` ni
llamadas externas."

## Clarifications

### Session 2026-12-21

Hechos verificados en el código y en el skill `aws-amplify` (`references/core-routes.md`,
`integration-overview.md` y el README de `@aws-amplifygen3/adapter-nodejs`):

- Q: ¿Quién sirve hoy el HTML de `/mapa` en Amplify? → A: Depende del camino de despliegue.
  - Con `amplify.jsonc` tal cual (`adapter-nodejs build --route /api --static-dir apps/web/dist` y
    `spa_fallback: /index.html`), solo `/api` llega a Hono y las rutas de la SPA reciben el
    `index.html` **estático**.
  - El despliegue real usa `scripts/desplegar-preview.sh` (`--prebuilt`, ADR 0004). Ese script
    copia `index.html` dentro del cómputo (paso «d») y cambia `routes[1].fallback` del manifiesto
    a `{ kind: "compute", computeName: "default" }` (paso «e»). Así, una ruta de la SPA sin archivo
    estático (`/mapa`, `/panel/…`, `/insertar/obras/{cui}`) **llega a Hono** y pasa por
    `conFallbackSpa`. Lo más probable es que `/` siga saliendo del `index.html` estático. Hay que
    comprobarlo en `preview` (SC-004).
- Q: ¿Se pueden poner cabeceras en el HTML estático? → A: No desde Amplify: `amplify.jsonc` no
  tiene opción de cabeceras, `routes` no las pone, y un sitio estático sin Next.js, Nuxt, Astro o
  SvelteKit no puede fijar cabeceras de respuesta. El CDN solo agrega
  `Strict-Transport-Security` y `X-Content-Type-Options: nosniff`; nunca CSP ni `X-Frame-Options`.
  Las cabeceras de `crearApp` (`secureHeaders`) cubren solo `/api`; `conFallbackSpa` hoy pone solo
  `Cache-Control` en el HTML.
- Q: ¿Y el service worker? → A: `apps/web/src/sw.ts` responde las navegaciones con la copia en caché
  de `/index.html` (`NavigationRoute` + `createHandlerBoundToURL`). Aunque el servidor pusiera la
  CSP en la primera visita, las siguientes la perderían. Por eso la política tiene que viajar con
  el documento o la tiene que poner el propio service worker.
- Q: Entonces, ¿cómo se aplica? → A: En tres capas que salen de una sola función:
  1. **Cabeceras desde Hono** (`conFallbackSpa`): la CSP completa (con `frame-ancestors 'none'`),
     COOP, `Permissions-Policy` y `Referrer-Policy` (COEP solo en desarrollo, D-199) en la primera visita a toda ruta de la
     SPA que llega al servidor (Amplify con el manifiesto del script, local y Docker).
  2. **`<meta http-equiv="Content-Security-Policy">`** en `dist/index.html`, puesta en el build de
     producción. Llega con cada copia del HTML: el `index.html` estático de `/`, la caché del
     service worker y un despliegue que use solo `spa_fallback`. No admite `frame-ancestors`, COOP,
     COEP ni `Permissions-Policy`.
  3. **Cabeceras desde el service worker** en sus respuestas de navegación, con el mismo juego que
     Hono, para que las visitas servidas desde la caché no pierdan COOP, `frame-ancestors` ni
     `Permissions-Policy`.
- Q: ¿Qué orígenes externos necesita la app? → A: Uno: el del bucket de fotos. Las siluetas son
  URL firmadas de S3 (`urlLectura`, que la captura lee con `fetch` y muestra con `<img>`) y la
  subida es un POST firmado a S3 (`subirConPostFirmado`). Ese origen va en `img-src` y
  `connect-src`. Las variables de la integración S3 (`BUCKET_NAME`, `BUCKET_REGION`) son solo de
  servidor, así que el build las recibe por una variable explícita (ver FR-006).
- Q: ¿Hay que nombrar las carpetas de fuentes `.pbf` en la CSP? → A: No. Los glifos
  (`/mapas/fuentes/Noto Sans Regular/…`, `/mapas/fuentes/Noto Sans Medium/…`, rangos `0-255`,
  `256-511` y `8192-8447`) y los `.pmtiles` son del mismo origen; MapLibre los pide con `fetch`
  desde su worker, cubiertos por `connect-src 'self'`.
- Q: ¿OpenCV.js? → A: No está en el repositorio. La alineación usa un worker propio
  (`alineacion.worker.ts`) y el difuminado `onnxruntime-web` con WASM del mismo origen. Solo hace
  falta `'wasm-unsafe-eval'`.
- Q: ¿`uqr`? → A: Arma el QR en el navegador, en un fragmento propio (010 FR-014), sin red. Lo
  cubren `script-src 'self'` e `img-src data:`.
- Q: ¿Cambia `cabecerasMarco`? → A: No. `/insertar/obras/:cui` sigue con sus cabeceras byte a byte, y
  el service worker sigue sin tocar `/insertar/*`.
- Q: ¿Se alinea `amplify.jsonc` (`spa_fallback` estático) con el parche del manifiesto del script?
  → A: No en esta entrega (decisión de Marco del 2026-12-21, opción «a» de D-196). Se documenta el
  parche de `scripts/desplegar-preview.sh` y la 014 se apoya en él. Queda por verificar en `preview`
  si `/` también recibe la CSP como cabecera HTTP desde Hono o depende de la meta y del service
  worker.
- Q: ¿Qué pasa con la variable de orígenes de fotos fuera de Amplify? → A: El script de despliegue a
  `preview` y producción falla de forma explícita si no logra resolver el origen de S3: nunca
  despliega en silencio una política sin el bucket. Los builds del CI, locales y de Docker siguen
  funcionando con la variable vacía (política solo con `'self'`) o con el origen de un almacenamiento
  local compatible con S3 (SeaweedFS en el Docker del repositorio, o MinIO).
- Q: ¿Interactúa con el firewall (WAF) de Amplify? → A: No hace falta cambiarlo: el firewall
  administrado cubre por igual el estático y el servidor, y la CSP no agrega pedidos. La 014 no
  agrega un punto de reporte de violaciones (sería un POST nuevo a `/api`); queda fuera.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - El HTML de producción trae su política (Priority: P1)

Un vecino abre `/mapa` en producción por primera vez. El navegador recibe el HTML con una política
que solo permite scripts, estilos, teselas, glifos, modelos y WASM del propio origen, y las fotos
del bucket propio. Si un tercero lograra inyectar un `<script>` o un estilo en línea, el navegador lo
bloquearía.

**Why this priority**: Hoy el HTML de producción no tiene ninguna CSP: solo la tienen `/api` y el
servidor de desarrollo.

**Independent Test**: Con `pnpm --filter @obravecina/web build`, `dist/index.html` trae la etiqueta
meta con la política esperada y ningún script ni estilo en línea; con `vite preview`, recorrer
`/mapa`, la llegada, la captura con difuminado y el alta con QR no produce ninguna violación de CSP.

**Acceptance Scenarios**:

1. **Given** el build de producción, **When** se abre `dist/index.html`, **Then** tiene una meta CSP
   sin `'unsafe-inline'`, sin `'unsafe-eval'` y sin comodines.
2. **Given** la app servida desde el build, **When** se recorren `/mapa` (demostración y real),
   `/p/{codigo}/llegada`, la captura con difuminado y `/panel/entrar` con el alta del QR, **Then**
   no hay ningún evento `securitypolicyviolation`.
3. **Given** un `<script>` en línea inyectado en una prueba, **When** se carga la página, **Then** el
   navegador lo bloquea.

---

### User Story 2 - Aislamiento y permisos desde el service worker (Priority: P1)

En la segunda visita, el service worker entrega el HTML con la CSP completa, `frame-ancestors
'none'`, COOP (sin COEP en producción, D-199) y una
`Permissions-Policy` que solo concede cámara, ubicación y sensores de movimiento al propio origen.

**Why this priority**: Las visitas que responde el service worker desde su caché no pasan por el
servidor: sin esta capa perderían COOP, `frame-ancestors` y `Permissions-Policy`, también sin
conexión.

**Independent Test**: Tras instalar el service worker, una navegación a `/mapa` devuelve esas
cabeceras (Playwright, `response.headers()` de la navegación servida por el SW), y
no trae COEP (`self.crossOriginIsolated` es `false`: los workers del CDN no llevan COEP, D-199).

**Acceptance Scenarios**:

1. **Given** el service worker activo, **When** se navega a una ruta de la app, **Then** la
   respuesta trae CSP con `frame-ancestors 'none'`, `Cross-Origin-Opener-Policy: same-origin`,
   `Permissions-Policy` y `Referrer-Policy: no-referrer`, sin COEP (D-199).
2. **Given** el service worker activo, **When** se navega a `/insertar/obras/{cui}`, **Then** el
   service worker no responde y el marco conserva sus cabeceras.
3. **Given** una página que intenta usar el micrófono, **When** lo pide, **Then** la política lo
   niega.

---

### User Story 3 - Las cabeceras completas cuando el HTML pasa por el servidor (Priority: P1)

En Amplify (con el manifiesto que deja el script de despliegue), en Docker y en el stack local, toda
ruta de la SPA que llega a Hono sale con las cabeceras completas, generadas por la misma función que
usan el build y el service worker.

**Why this priority**: Es la capa que da la primera visita con todas las cabeceras en las rutas de
la SPA desplegadas, y mantiene una sola política en todos los despliegues (principio VI).

**Independent Test**: Pruebas de `conFallbackSpa` comprueban las cabeceras de `/mapa` y de
`/obras/{cui}`, y que `/insertar/obras/{cui}` sigue con `cabecerasMarco` exactas.

**Acceptance Scenarios**:

1. **Given** el servidor con el HTML de la SPA, **When** se pide `/mapa`, **Then** la respuesta trae
   las cabeceras de la política.
2. **Given** el servidor, **When** se pide `/insertar/obras/{cui}`, **Then** las cabeceras son
   exactamente las de `cabecerasMarco` de hoy.
3. **Given** el servidor con el bucket configurado, **When** se pide `/mapa`, **Then** `img-src` y
   `connect-src` incluyen el origen del bucket y ningún otro.

---

### Edge Cases

- Build sin la variable de orígenes de fotos (CI, local, Docker): la política queda solo con
  `'self'`; el build avisa y termina bien. El script de despliegue a `preview` o producción, en
  cambio, se detiene con un error claro si no resuelve el origen de S3.
- Build con un almacenamiento local compatible con S3 (`http://localhost:8333`, `http://minio:9000`):
  se acepta, porque `http:` solo vale para `localhost`, `127.0.0.1`, `[::1]` o un nombre de servicio
  sin puntos.
- Valor inválido en la variable (ruta, comodín, `http:` hacia un dominio público, esquema raro): el
  build falla con un mensaje claro.
- Safari sin soporte de `credentialless`: ignora la cabecera; el difuminado usa un hilo, como hoy.
- Workers servidos por el CDN sin COEP (MapLibre, difuminado): con COEP en el documento Chrome no
  los carga y `/mapa` queda en blanco. Por eso producción no manda COEP (D-199) y el difuminado
  usa un hilo en todos los navegadores.
- Imágenes firmadas del bucket (`reducidas/…-silueta.webp`): el service worker no las intercepta
  salvo para guardar en caché siluetas de los orígenes del bucket; nunca toca otros orígenes.
- Primera visita a `/` (si sale del `index.html` estático y aún no hay service worker): rige solo la
  meta CSP; COOP y `frame-ancestors` llegan en la siguiente navegación (riesgo aceptado y
  documentado, ver plan). Las demás rutas de la SPA reciben las cabeceras de Hono desde la primera
  visita.
- Un despliegue que use `amplify.jsonc` sin el parche del manifiesto (build en la nube): las rutas
  de la SPA quedan como `/`, solo con la meta, hasta que el service worker se instala.
- Desarrollo (`pnpm dev`): conserva `cabecerasApp` con `'unsafe-inline'` y `ws:` para React Refresh;
  la meta solo se pone en el build de producción.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Debe existir una única función pura que arme la política (CSP y demás cabeceras) a
  partir de una lista de orígenes extra validada, usada por el build, el service worker y el
  servidor.
- **FR-002**: La CSP de producción debe ser: `default-src 'self'`; `script-src 'self'
  'wasm-unsafe-eval'`; `style-src 'self'`; `img-src 'self' data: blob:` + orígenes de fotos;
  `connect-src 'self'` + orígenes de fotos; `media-src 'self' blob:`; `worker-src 'self' blob:`;
  `font-src 'self'`; `manifest-src 'self'`; `frame-src 'none'`; `object-src 'none'`; `base-uri
  'self'`; `form-action 'self'`; y, solo como cabecera, `frame-ancestors 'none'`.
- **FR-003**: La política no debe contener `'unsafe-inline'`, `'unsafe-eval'`, `*`, `https:` sin
  host ni orígenes de terceros.
- **FR-004**: El build de producción debe insertar la CSP (sin las directivas que la meta no admite)
  en `dist/index.html`, y `dist/index.html` no debe tener scripts ni estilos en línea.
- **FR-005**: El service worker debe agregar a sus respuestas de navegación la CSP completa,
  `Cross-Origin-Opener-Policy: same-origin`, `Permissions-Policy`, `Referrer-Policy: no-referrer`
  y `X-Content-Type-Options: nosniff`, sin tocar `/insertar/*`. En producción no lleva
  `Cross-Origin-Embedder-Policy` (D-199), y no intercepta pedidos de otros orígenes salvo las
  siluetas de los orígenes del bucket.
- **FR-006**: El build debe leer los orígenes de fotos de una variable de entorno de build explícita
  (`OBRAVECINA_CSP_ORIGENES`, no `VITE_`) y validar cada uno como origen sin ruta ni comodín:
  `https://host[:puerto]`, o `http://` solo hacia `localhost`, `127.0.0.1`, `[::1]` o un nombre de
  servicio sin puntos. Debe fallar si alguno no es válido.
- **FR-007**: `Permissions-Policy` debe conceder `camera`, `geolocation`, `accelerometer`,
  `gyroscope` y `magnetometer` solo a `self`, y negar `microphone`, `payment`, `usb`, `serial`,
  `bluetooth` y `display-capture`.
- **FR-008**: `conFallbackSpa` debe agregar las mismas cabeceras a las respuestas HTML de la SPA y de
  `/obras/{cui}`, con los orígenes de fotos derivados de la configuración del servidor.
- **FR-009**: `cabecerasMarco` y la respuesta de `/insertar/obras/{cui}` no deben cambiar. El service
  worker no debe responder ni reescribir esa ruta: sus cabeceras de la app (`frame-ancestors
  'none'`, COOP, COEP) nunca deben pisar las del marco (`frame-ancestors *`).
- **FR-010**: Recorrer `/mapa`, la llegada, la captura con difuminado (ONNX y WASM), la copia sin
  conexión del mapa y el alta del QR con la política de producción no debe producir violaciones de
  CSP.
- **FR-011**: Las e2e existentes (`tests/e2e/`) deben seguir en verde y ninguna prueba debe ver
  pedidos a orígenes de terceros.
- **FR-012**: `vite preview` debe servir la política de producción (no la de desarrollo), para poder
  probarla en local.
- **FR-013**: El CI debe verificar, después del build de la web, que `dist/index.html` trae la meta
  CSP esperada y ningún script en línea.
- **FR-014**: La documentación de despliegue debe decir cómo se fija la variable de orígenes de
  fotos y cómo verificar la política en `preview` (`curl -sI` y la meta del HTML).
- **FR-015**: La 014 no debe cambiar la base de datos ni el contrato de la API.
- **FR-016**: `scripts/desplegar-preview.sh` debe resolver el origen de S3 del entorno y exportarlo en
  `OBRAVECINA_CSP_ORIGENES` antes del build; si no lo logra, debe terminar con un error explícito y
  código distinto de 0 antes de compilar o desplegar, nunca seguir en silencio.
- **FR-017**: Los builds del CI, locales y de Docker deben terminar bien con
  `OBRAVECINA_CSP_ORIGENES` vacía (política solo con `'self'`, con un aviso) o con el origen de un
  almacenamiento local compatible con S3 (SeaweedFS o MinIO).
- **FR-018**: La meta CSP no debe incluir `frame-ancestors` (los navegadores la ignoran en una meta).
  `frame-ancestors 'none'` debe llegar como cabecera HTTP: la emiten Hono y el service worker.

### Key Entities

- **Política de seguridad**: directivas CSP + cabeceras de aislamiento y permisos; versión para meta
  (sin `frame-ancestors`) y versión para cabecera.
- **Orígenes de fotos**: lista validada de orígenes del bucket (S3 en Amplify, el punto de SeaweedFS
  en Docker).

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Cero eventos `securitypolicyviolation` en el recorrido de producción de FR-010.
- **SC-002**: Cero pedidos a orígenes de terceros en todas las e2e.
- **SC-003**: La prueba del marco compara byte a byte las cabeceras de `/insertar/obras/{cui}` con
  las de hoy y pasa.
- **SC-004**: En `preview`, `curl -sI` de `/mapa`, `/panel/entrar` e `/insertar/obras/{cui}` muestra
  las cabeceras esperadas (las de la política en las dos primeras; las de `cabecerasMarco` en la
  tercera), y `/` trae la meta CSP. También se anota si `/` recibe además la CSP como cabecera HTTP
  desde Hono, o si depende solo de la meta y del service worker (verificación manual de Marco,
  anotada en el build-log).
- **SC-005**: Con la política activa, el difuminado sigue dentro de su meta de tiempo de la 002 en
  la prueba `rendimiento-difuminado.spec.ts`.

## Alcance y fuera de alcance

- **Dentro**: función de política, meta en el build, cabeceras del service worker y de Hono,
  validación de orígenes, verificación en el CI, e2e de producción, documentación.
- **Fuera**: reporte de violaciones (`report-to`), Trusted Types, SRI, cambios en el firewall,
  cambiar el marco insertable, y cambiar el ruteo de Amplify (`amplify.jsonc` o el parche del
  manifiesto). Marco decidió documentar el parche y no alinear `amplify.jsonc` en esta entrega (plan
  D-196, opción «a»).

## Assumptions

- El bucket de fotos tiene la regla CORS que ya necesita la captura (lectura de la silueta con
  `fetch` y POST firmado); la 014 no la cambia.
- Las URL firmadas usan el estilo de host virtual (`https://<bucket>.s3.<región>.amazonaws.com`),
  el valor por defecto del SDK v3 para nombres de bucket compatibles con DNS.
