# Research: Captura guiada (y decisiones comunes del proyecto)

**Feature**: [spec.md](./spec.md) | **Plan**: [plan.md](./plan.md) | **Fecha**: 2026-12-14

Este documento resuelve las incógnitas del contexto técnico. Las decisiones **D-01 a D-16** son
comunes a todo el proyecto: los planes de las especificaciones 002 a 008 las citan en lugar de
repetirlas. Las **D-20 en adelante** son propias de la captura guiada.

Fuente para Amplify: el skill `aws-amplify` del Agent Toolkit for AWS (plugin `aws-core` 1.4.0),
leído el 2026-12-14. El servidor MCP de AWS no estaba disponible en la sesión; las referencias se
leyeron de la copia local del skill.

## Decisiones comunes

### D-01. Una sola app de Amplify Gen 3 con su backend

- **Decision**: Una app `obravecina` de Amplify Gen 3 (CLI `aws amplifygen3`), región `us-east-2`,
  perfil `obravecina`, con `amplify.jsonc` en la raíz del monorepo. La app sirve la PWA desde
  `apps/web/dist` y la API Hono bajo `/api` con `@aws-amplifygen3/adapter-nodejs`:
  `deploy.build` = `npx @aws-amplifygen3/adapter-nodejs build --entrypoint server/dist/main.js
  --route /api --static-dir apps/web/dist`, `spa_fallback` = `/index.html`. Entornos `preview` y
  `production`; nada va a producción sin un `preview` revisado (principio XI).
- **Rationale**: Es el modelo que recomienda el skill para "sitio estático más API" en Node.js. El
  adaptador conserva el prefijo `/api` y el resto lo sirve desde `dist`.
- **Alternatives considered**: Amplify Gen 2 (no se mezclan las CLI y el skill recomienda Gen 3
  para apps nuevas); Lambda con API Gateway (más piezas y no lo pide la constitución).
- **Restricciones que impone**: el servidor escucha en `process.env.HOST` y `process.env.PORT`; el
  cuerpo de cada pedido a la API tiene un máximo de 6 MB; no hay WebSockets ni tareas programadas;
  las cabeceras de seguridad (CSP, HSTS, X-Frame-Options) las pone Hono, porque `amplify.jsonc` no
  las define, y la CSP permite la URL del backend en `connect-src`.
- **Para los agentes**: `deploy`, `promote`, `rollback` y borrar entornos o datos están prohibidos
  (principio XII y `.claude/settings.json`). Crear la app, conectar integraciones y desplegar los
  hace Marco.

### D-02. Rutas públicas de la API: `/api/v1`

- **Decision**: La interfaz versionada de la especificación 008 vive en `/api/v1/...` (por
  ejemplo, `PUT /api/v1/obras/{cui}`). Las rutas internas de la PWA usan el mismo prefijo `v1`.
  `/api/cron` y `/api/salud` quedan fuera de la versión.
- **Rationale**: El adaptador envía al servidor todo lo que empieza con `/api`; la versión va
  dentro de ese prefijo. El contrato OpenAPI declara el servidor con la ruta base `/api`, así que
  las rutas del documento siguen siendo `/v1/...`.
- **Alternatives considered**: Un segundo prefijo `/v1` en el adaptador (el adaptador acepta un
  solo `--route`).

### D-03. Datos: PostgreSQL del backend de Amplify, migraciones y RLS

- **Decision**: Esquema en `migrations/` (un archivo nuevo por cambio, con
  `aws amplifygen3 local migration create --description`; nunca se edita uno aplicado). Tablas en
  `public`. Cada migración que crea una tabla también la `GRANT`ea, activa RLS y agrega una
  política por operación y rol con `(select auth.uid())`. Nunca `USING (true)` sobre datos
  privados ni `SECURITY DEFINER` (principios III y XI). El rol `anon` solo tiene `SELECT` sobre
  vistas públicas; **no escribe en ninguna tabla**. Los funcionarios leen y escriben con su JWT y
  RLS. `db lint` corre en el CI.
- **Rationale**: Es lo que exigen la constitución y el skill (reglas de backend 2 a 4).
- **Alternatives considered**: Aurora DSQL como integración (sin RLS de Postgres ni `auth.uid()`).

### D-04. Escrituras de los vecinos: siempre por el servidor

- **Decision**: Los vecinos no tienen cuenta (principio II). Sus capturas, opiniones, preguntas y
  propuestas entran por rutas de Hono, que validan todo en el servidor y escriben como
  `service_role`: `createClient(url, { awsCredentialsProvider })` de
  `@aws-amplifygen3/backend-client-js` para los datos, y `createServerAdmin` de
  `@aws-amplifygen3/auth-js/server` para administrar usuarios funcionarios (invitar, dar de baja,
  reiniciar el segundo factor). Ese acceso vive solo en `packages/adapters-aws`, nunca en el
  navegador ni en variables `VITE_*`.
- **Rationale**: El texto del plan pide que "el servidor escriba con createServerAdmin y el rol
  anónimo no escriba". En el skill, `createServerAdmin` administra usuarios y el cliente firmado
  con `awsCredentialsProvider` es el que escribe datos como `service_role`; se usan los dos, cada
  uno para lo suyo. Desde el código desplegado, ambos firman con el rol del entorno
  (`amplifygen3:Connect` en el modo `scoped`).
- **Alternatives considered**: Dar `INSERT` al rol `anon` con políticas (lo prohíbe el principio
  III).

### D-05. Arquitectura de puertos y adaptadores

- **Decision**: `packages/domain` (reglas puras) y `packages/ports` (interfaces) no importan
  ningún SDK de nube; ESLint (`no-restricted-imports`) ya lo bloquea. Adaptadores:
  - `packages/adapters-aws`: backend de Amplify (datos y usuarios), S3 (fotos) y Bedrock (IA);
  - `packages/adapters-gcp`: Cloud Run, Cloud SQL, Cloud Storage y Vertex AI;
  - `packages/adapters-local`: Docker con PostgreSQL, PostgREST y MinIO, más adaptadores en
    memoria para las pruebas.

  `server/src/contenedor.ts` elige los adaptadores por la variable `OBRAVECINA_NUBE`
  (`aws | gcp | local`).
- **Rationale**: Principio VI. La Data API del backend de Amplify (`/rest/<tabla>`) y PostgREST
  hablan el mismo estilo REST, así que el adaptador local se parece mucho al de AWS.
- **Alternatives considered**: Un ORM único para las tres nubes (ata el dominio a una librería).

### D-06. Geometría en el dominio, sin PostGIS

- **Decision**: Distancias (haversine), punto en polígono, rumbo entre puntos y diferencia de
  ángulos se calculan en `packages/domain/src/geo.ts`, con pruebas de propiedades (fast-check).
  La base guarda latitud y longitud como `numeric(9,6)` y las áreas como GeoJSON en `jsonb`.
- **Rationale**: El backend desplegado tiene `postgis`, pero el stack local de Amplify no, y una
  migración con `create extension postgis` impide levantar el stack local. Además, el mismo
  dominio debe correr igual en GCP y en Docker. El volumen (decenas de puntos por obra) no
  necesita índices espaciales.
- **Alternatives considered**: PostGIS (rompe el stack local); `earthdistance` (no está
  garantizada en la imagen local).

### D-07. Identificadores anónimos que rotan

- **Decision**: Cada teléfono genera una vez un `tokenDispositivo` aleatorio de 256 bits y lo
  guarda en IndexedDB. Lo envía por HTTPS en cada escritura. El servidor calcula
  `id = HMAC-SHA256(clavePeriodo, tokenDispositivo ‖ ámbito ‖ periodo)` y guarda solo `id`. Nunca
  guarda ni registra el token. Las `clavePeriodo` (diaria para capturas, semanal para opiniones y
  propuestas) son aleatorias, viven en la tabla `claves_rotativas` y el cron las borra al vencer
  su ventana más un margen. Sin la clave, los `id` de periodos distintos no se pueden unir. Las
  reglas viven en `packages/domain/src/identificador-rotativo.ts`.
- **Rationale**: Cumple el principio I y las especificaciones 001 (FR-017), 003 (FR-006) y 005
  (FR-011) con un solo mecanismo. El cálculo en el servidor evita confiar en un hash que mande el
  teléfono.
- **Alternatives considered**: Hash calculado en el teléfono (falsificable); huella del navegador
  (rastreo, viola el principio I).

### D-08. Fotos: bucket S3 privado, subida directa con URL firmada

- **Decision**: Integración `s3` del Amplify nuevo, conectada a un bucket privado existente
  (variables `BUCKET_NAME` y `BUCKET_REGION`). El bucket tiene cifrado SSE-S3, bloqueo de acceso
  público y una política que rechaza HTTP sin TLS. Prefijos:
  - `cuarentena/`: con una regla de ciclo de vida que borra a 1 día;
  - `aprobadas/`;
  - `reducidas/`: versiones livianas de la especificación 007.

  El teléfono sube a `cuarentena/` con un **POST firmado** de 5 minutos, con
  `content-length-range` de hasta 1 MB y tipo `image/webp` o `image/jpeg`. La lectura de fotos
  aprobadas usa URL firmadas de corta vida, o el caché de la página pública (007).
- **Rationale**: El skill indica subir directo a S3 con URL firmada para no pasar por el cómputo.
  El POST firmado permite limitar el tamaño, cosa que un PUT firmado no hace.
- **Alternatives considered**: Subir por la API (pasa por el cómputo y su límite de 6 MB); bucket
  público (viola el principio I).
- **Prerrequisito (Marco)**: el CLI de Amplify no crea buckets. Crear el bucket es un recurso con
  costo y lo hace Marco, con su visto bueno; luego `aws amplifygen3 integration connect s3`.

### D-09. Inicio de sesión: Better Auth gestionado, solo funcionarios

- **Decision**: `amplify.jsonc` `backend.auth` con:
  - `appName`;
  - `emailAndPassword` (`enabled: true`, `disableSignUp: true`, `minPasswordLength: 12`);
  - los plugins `twoFactor` (código TOTP y códigos de respaldo) y `passkey` (opcional);
  - `trustedOrigins` solo para orígenes que Amplify no aloja.

  El servidor exige el segundo factor en cada sesión de funcionario. No confía en `trustDevice`:
  el panel rechaza una sesión sin el segundo paso completo. La única excepción es la
  municipalidad de demostración (ADR 0008). Los roles viven en la tabla
  `roles_funcionario`, no en el JWT (004).
- **Rationale**: Better Auth gestionado deja el segundo factor como opción de cada usuario; la
  obligación la impone la app. Lo detalla el plan de la especificación 004.
- **Alternatives considered**: Cognito (no es el servicio de inicio de sesión del backend de
  Amplify Gen 3).

### D-10. IA detrás del puerto `LlmProvider`

- **Decision**: El puerto `ProveedorIA` actual pasa a llamarse `LlmProvider`, con operaciones
  concretas (`redactarBorrador`, `traducir`, `agrupar`). Adaptadores:
  - `adapters-aws`: integración `bedrock` fijada al perfil de inferencia geográfico de EE. UU.
    `us.amazon.nova-2-lite-v1:0` (por `--arn`, en `us-east-2`), con el Vercel AI SDK (`ai`,
    `@ai-sdk/amazon-bedrock`). El adaptador rechaza al arrancar cualquier modelo `global.*`;
  - un adaptador xAI (Grok), opcional y apagado por defecto, con su clave como secreto del
    entorno;
  - `adapters-gcp`: Vertex AI;
  - `adapters-local`: un modelo de respuestas fijas para las pruebas.

  Los textos de los vecinos van como datos, nunca como instrucciones (principio IV). Cada
  municipalidad tiene un tope mensual de gasto en IA (principio VII).
- **Región (ADR 0010)**: en `us-east-2`, Nova 2 Lite solo se ofrece por inferencia entre
  regiones. Se permite el perfil geográfico de EE. UU. (la llamada sale de `us-east-2` y se
  procesa dentro de EE. UU.) y se prohíben los perfiles `global.*`. Antes de conectar se confirma
  que el perfil existe (`aws bedrock list-inference-profiles --region us-east-2`).

### D-11. Tareas programadas: `/api/cron` llamado por GitHub Actions

- **Decision**: Según el ADR 0009, `.github/workflows/cron.yml` hace `POST /api/cron` cada 6 horas
  con `permissions: {}`, solo `schedule` y `workflow_dispatch`, y `timeout-minutes` corto. El
  secreto `CRON_SECRET` va en un encabezado. `/api/cron` compara el secreto en tiempo constante,
  es idempotente, tiene límite de uso y despacha las tareas que tocan según el reloj.
- **Rationale**: Amplify no tiene tareas programadas (el skill lo confirma).

### D-12. Correo saliente detrás del puerto `Notificador`

- **Decision**: El backend de Amplify solo envía los correos de inicio de sesión de los
  funcionarios. El MVP no envía correos de la app: la adopción de puntos (003) y los avisos de
  casos (006) quedan para el piloto, y los vecinos no dejan ningún contacto. En el piloto, esos
  correos irán por el puerto `Notificador`, con un adaptador de Amazon SES (configuración aparte,
  que hace Marco), uno de consola para lo local y uno nulo.

### D-13. PWA, idioma y accesibilidad

- **Decision**: La PWA actual (React 19, Vite 8, vite-plugin-pwa con Workbox, i18next) se
  mantiene. Todo texto va al catálogo (principio IX) y la regla `obravecina/sin-textos-fijos` lo
  verifica. La meta de accesibilidad es WCAG 2.2 AA, verificada con axe en Playwright.

### D-14. Pruebas

- **Decision**:
  - **Vitest**: unidades y componentes, con happy-dom.
  - **fast-check**: propiedades del dominio (geometría, identificadores, límites, reglas de
    publicación).
  - **pgTAP**: RLS y grants. Corre en el PostgreSQL de Docker (`adapters-local`) con las mismas
    migraciones y un esquema `auth` de prueba que imita `auth.uid()`. El backend de Amplify no
    permite la extensión `pgtap`.
  - **Playwright**: flujos completos, con geolocalización emulada, orientación simulada y cámara
    falsa de Chromium.
  - **Contrato**: una sola batería de pruebas por puerto que corre contra cada adaptador (memoria,
    Docker y, a mano, AWS en `preview`).

  Cada FR-### tiene al menos una prueba con su ID en el nombre (principio VIII).

### D-15. Costo

- **Decision**: Plan gratuito de Amplify (el backend sin uso se pausa y `backend resume` lo
  reactiva). Alerta de presupuesto y tope de IA por municipalidad (principio VII). El mapa no usa
  teselas de terceros de pago (D-23).

### D-16. Entornos y datos de demostración

- **Decision**: Las semillas de la municipalidad de demostración van en una migración y en
  `local backend seed`. Solo hay datos de demostración (principio X). El reinicio de la
  demostración cada 6 horas (ADR 0008) lo hace `/api/cron`.

### D-17. Parámetros del catálogo (principio XIII)

- **Decision**: Desde la 001, todo número de comportamiento (lo que cambia lo que vive el
  vecino o la municipalidad, o la privacidad) se lee del catálogo de parámetros por su clave
  (inventario de la especificación 009):
  - `packages/domain/src/configuracion/` tiene el catálogo (clave, tipo, unidad, defecto, rango,
    nivel, sentido de privacidad, textos es/en) y `valorVigente(clave, contexto)`, sin nube;
  - la migración `migrations/0000_parametros.sql` crea `parametros_defecto` (generada desde el
    catálogo) y la función SQL `parametro_vigente(clave, municipalidad, obra, punto)`, de solo
    lectura y sin `SECURITY DEFINER`, que las vistas y las políticas usan en lugar de literales;
  - la ficha del punto entrega al teléfono los valores vigentes que necesita la captura
    (`parametros` en `PuntoPublico`).

  En la 001 a la 003 `valorVigente` devuelve el valor por defecto del código (y del perfil de
  país cuando exista). La herencia completa por niveles, la tabla de valores con RLS y la
  pantalla de configuración llegan con la 009, sin cambiar a quien llama.
- **Constantes técnicas**: los detalles internos de un algoritmo que no cambian lo que se
  promete (tamaños de procesamiento, umbral de IoU, calidad de codificación, tiempo de
  estabilidad de 500 ms, vigencia del POST firmado) quedan en el código, con nombre y prueba.
- **Rationale**: El principio XIII exige un catálogo único; poner el punto de lectura desde el
  primer día evita reescribir reglas cuando llegue la 009.
- **Alternatives considered**: Constantes en el dominio y migrar en la 009 (doble trabajo y
  números repartidos); leer la configuración en cada adaptador (rompe el principio VI).

## Decisiones propias de la captura guiada

### D-20. Sensores y cámara sin realidad aumentada

- **Decision**:
  - **Cámara**: `getUserMedia({ video: { facingMode: 'environment' } })`.
  - **Ubicación**: `navigator.geolocation.watchPosition` con `enableHighAccuracy`.
  - **Rumbo**: `deviceorientationabsolute`, o `webkitCompassHeading` en iOS, después de
    `DeviceOrientationEvent.requestPermission()` cuando existe. Sin WebXR (FR-011).
  - **Inclinación**: `beta` y `gamma` de `deviceorientation`, que funcionan sin brújula.

  `apps/web/src/sensores/` expone un estado único con lo disponible y detecta el modo de guía:
  completa, solo silueta, sin silueta o manual (FR-016).
- **Rationale**: Son APIs estándar en Android de gama media y Safari.
- **Alternatives considered**: WebXR (no disponible en muchos equipos y prohibido por FR-011).

### D-21. Silueta y alineación

- **Decision**: Al aprobar una foto (004), el servidor genera la **silueta**: un mapa de bordes en
  WebP con transparencia, de 480 px, guardado junto a las versiones reducidas. En el teléfono,
  un Web Worker con `OffscreenCanvas` reduce cada cuadro de la cámara a 160 px, calcula los bordes
  (Sobel) y mide la coincidencia con la silueta, con distancia de chaflán, unas 8 veces por
  segundo. La foto se dispara sola cuando:
  - el rumbo está dentro de `captura.tolerancia_rumbo_grados`, si hay brújula;
  - la inclinación está dentro de `captura.tolerancia_inclinacion_grados`;
  - la coincidencia supera el umbral;
  - todo se mantiene así durante 500 ms (FR-007).

  Al cumplir `captura.disparo_manual_tras_s` sin alinear aparece el disparo manual (FR-009).
  Las tolerancias y los plazos salen del catálogo (D-17); el umbral de coincidencia con la
  silueta y los 500 ms son constantes técnicas de `packages/domain/src/captura.ts`, ajustables
  tras las pruebas en campo.
- **Rationale**: Es liviano para un Android de gama media, funciona sin brújula (FR-008) y no
  depende de modelos pesados.
- **Alternatives considered**: Detección de puntos clave tipo ORB en WASM (más precisa, pero más
  pesada); comparación de píxeles (sensible a la luz).

### D-22. Validación del radio, y la ubicación se descarta

- **Decision**: El teléfono valida el radio para guiar al vecino. El pedido de captura envía
  `{lat, lng, precision}` una sola vez, y el servidor vuelve a validar con
  `domain/geo.dentroDelRadio` (incluido el margen por precisión, FR-003). Esos campos no se
  guardan, no se registran y se descartan después de responder (FR-004). Un middleware de Hono
  quita el cuerpo de esas rutas de cualquier registro, y una prueba lo verifica (SC-006).
- **Rationale**: La validación en el servidor evita capturas trivialmente falsas sin guardar la
  ubicación.
- **Alternatives considered**: Validar solo en el teléfono (falsificable con facilidad).

### D-23. Mapa (historia 3, P3)

- **Decision**: MapLibre GL JS con teselas vectoriales en un archivo PMTiles de la zona de
  demostración, servido desde nuestro propio dominio. No se cargan teselas de terceros.
- **Rationale**: No hay costo por uso, no hay rastreo de terceros y no se abusa de las teselas de
  OpenStreetMap. Es P3: puede empezar como una lista con distancias si el tiempo no alcanza.
- **Alternatives considered**: Leaflet con teselas de OpenStreetMap (su política de uso lo
  impide); servicios comerciales de mapas (costo, rastreo).

### D-24. Sin conexión y cola de envío

- **Decision**: Workbox precarga el armazón de la app. Las fichas de punto y las siluetas se
  guardan con `StaleWhileRevalidate` para la próxima visita. La foto **ya difuminada** se guarda
  en IndexedDB (`cola_envio`) con su punto, momento, modo de guía y marcas. Se reintenta al volver
  `online`, al abrir la app y con Background Sync donde exista. Lo que pase de
  `captura.envio_pendiente_max_horas` desde la captura se borra y se avisa (FR-018). La pantalla "Pendientes" lista y deja borrar.
- **Rationale**: Es lo más simple que funciona en Android y en iOS (Safari no tiene Background
  Sync).

### D-25. QR del punto

- **Decision**: Cada punto tiene un `codigo` corto, aleatorio y no secuencial (8 caracteres de un
  alfabeto sin ambigüedades). El QR codifica `https://<dominio>/p/<codigo>`. El panel (004)
  genera el QR imprimible.
- **Rationale**: Es estable aunque cambie el nombre del punto y no revela cuántos puntos hay.

### D-26. Aviso de privacidad versionado

- **Decision**: El texto del aviso vive en el catálogo es/en. Su versión es un hash del texto que
  se calcula al construir la app. La aceptación se guarda solo en el teléfono (IndexedDB) con esa
  versión; si la versión cambia, el aviso vuelve a mostrarse (FR-019). No se guarda nada en el
  servidor.
