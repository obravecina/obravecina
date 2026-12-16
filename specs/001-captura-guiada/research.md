# Research: Captura guiada (y decisiones comunes del proyecto)

**Feature**: [spec.md](./spec.md) | **Plan**: [plan.md](./plan.md) | **Fecha**: 2026-12-14

Este documento resuelve las incógnitas del contexto técnico. Las decisiones **D-01 a D-19** son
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

### D-05. Arquitectura de puertos y adaptadores, elegidos por puerto

- **Decision**: `packages/domain` (reglas puras) y `packages/ports` (interfaces) no importan
  ningún SDK de nube ni de proveedor de IA. ESLint (`no-restricted-imports`) ya lo bloquea para
  los SDK de nube, y T072 suma `ai`, `@ai-sdk/*` y `better-auth`. Paquetes de adaptadores:
  - `packages/adapters-aws`: backend de Amplify (datos e identidad), S3 (fotos) y Bedrock (IA);
  - `packages/adapters-gcp`: Cloud SQL, Cloud Storage y Vertex AI;
  - `packages/adapters-local`: PostgreSQL, PostgREST, SeaweedFS y Better Auth propio en Docker, más
    adaptadores en memoria y una IA de respuestas fijas para las pruebas.

  `server/src/contenedor.ts` elige un adaptador **por puerto**. `OBRAVECINA_NUBE`
  (`aws | gcp | local`) da el valor por defecto de todos, y cada puerto puede elegir el suyo con
  su propia variable:

  | Puerto | Variable | Con `aws` | Con `gcp` | Con `local` | Otros valores |
  |---|---|---|---|---|---|
  | Repositorios (datos) | `OBRAVECINA_DATOS` | `amplify` | `postgrest` | `postgrest` | |
  | `AlmacenFotos` | `OBRAVECINA_ARCHIVOS` | `s3` | `gcs` | `seaweedfs` | |
  | `LlmProvider` (D-10) | `OBRAVECINA_IA` | `bedrock` | `vertex` | `fija` | `xai` |
  | `IdentidadFuncionarios` (D-18) | `OBRAVECINA_IDENTIDAD` | `amplify` | `better-auth` | `better-auth` | |
  | `Notificador` (D-12) | `OBRAVECINA_CORREO` | `nulo` | `nulo` | `consola` | `ses` (piloto) |

  Reglas del contenedor:
  - Al arrancar valida la combinación. Falla con un mensaje claro, sin mostrar secretos, si un
    valor no existe, si falta una variable que el adaptador necesita o si la identidad y los
    datos no comparten `auth.uid()`: `amplify` va con `amplify` y `better-auth` con `postgrest`
    (D-18).
  - Se pueden mezclar nubes: por ejemplo, `OBRAVECINA_NUBE=aws` con `OBRAVECINA_IA=vertex` deja
    datos, fotos e identidad en AWS y la IA en Vertex. Elegir un proveedor de IA de otra nube lo
    decide quien opera la instalación; ese proveedor recibe solo lo que el núcleo le manda (D-10).
  - Los puertos atados al alojamiento (la IP del cliente de la 003 y el `Reloj`) siguen solo a
    `OBRAVECINA_NUBE`.
  - El modelo de cada proveedor de IA es un parámetro de instalación del catálogo (D-10, D-17,
    principio XIII). Las credenciales (claves de API, cuentas de servicio) siguen como secretos
    del entorno: nunca en el catálogo, en el repositorio ni en el código.

  Cómo agregar un adaptador, paso a paso: [docs/adaptadores.md](../../docs/adaptadores.md).
- **Almacén de fotos en Docker (2026-12-15)**: SeaweedFS reemplaza a MinIO, que dejó de publicar
  imágenes de Docker. Se evaluaron tres opciones con licencia Apache-2.0 e imagen oficial,
  pasándoles la batería de `AlmacenFotos`:
  - **SeaweedFS** (`chrislusf/seaweedfs`) y **RustFS** (`rustfs/rustfs`) aplican la política del
    POST firmado: rechazan un archivo más grande, otro tipo, una firma alterada y una subida
    vencida.
  - **Adobe S3Mock** acepta el POST, pero no aplica la política ni la firma. No sirve.

  Se eligió SeaweedFS por su madurez: RustFS acaba de llegar a la versión 1.0. El adaptador
  `seaweedfs` es el mismo `AlmacenFotosS3` de AWS, con otro endpoint.
- **Alcance del MVP (hasta el 20 de diciembre de 2026)**: local y AWS completos. De GCP, solo el
  `LlmProvider` de Vertex, con su prueba de contrato, que corre a mano cuando haya un proyecto de
  GCP. `postgrest` sobre Cloud SQL, `gcs`, Better Auth en Cloud Run y la infraestructura de GCP
  (D-19) quedan para después.
- **Rationale**: Principio VI. Elegir por puerto deja mezclar nubes sin tocar el núcleo. La Data
  API del backend de Amplify (`/rest/<tabla>`) y PostgREST hablan el mismo estilo REST, así que
  el adaptador local se parece mucho al de AWS.
- **Alternatives considered**: Una sola variable para todo (no deja mezclar nubes); un ORM único
  para las tres nubes (ata el dominio a una librería).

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
  público, sin versionado (un borrado es definitivo) y una política que rechaza HTTP sin TLS.
  - **Ojo con el nombre.** "Foto en cuarentena" (002 FR-009, 009 FR-019) es todo lo que todavía no
    se moderó, y ocupa dos prefijos: `cuarentena/` (la subida sin revisar) y `revisadas/` (lo que
    espera moderación). El borrado por plazo lo hace la app con el cron, porque los plazos son
    parámetros que cambian por municipalidad u obra. Las reglas de ciclo de vida de S3 son solo
    un respaldo, y su plazo nunca es menor que el máximo del rango del parámetro.

  | Prefijo | Contenido | Borra la app (cron o acción) | Ciclo de vida de S3 (respaldo) |
  |---|---|---|---|
  | `cuarentena/` | archivo tal como llegó del teléfono, sin revisar | al terminar la revisión del servidor (002 D-38) | 1 día |
  | `revisadas/` | versión revisada (y corregida si hizo falta), esperando moderación | al rechazarla, o al cumplir `fotos.cuarentena_max_dias` desde la captura (009 FR-019) | 15 días |
  | `aprobadas/` | foto aprobada | al cumplir `fotos.aprobadas_tras_cierre_dias` desde el cierre de la obra (009 FR-019) | ninguno |
  | `reducidas/` | versiones livianas de la 007 | junto con su foto aprobada | ninguno |

  - **`cuarentena/`, 1 día.** El cron (cada 6 h) reintenta la revisión unas 4 veces antes de que
    el respaldo borre la subida. Una subida que no se pudo revisar en un día no llega a
    moderación (FR-009). Este plazo es de infraestructura, no un parámetro: S3 no lee la base.
  - **`revisadas/`, 15 días.** Es el máximo del rango de `fotos.cuarentena_max_dias` (14 días,
    que solo puede bajar) más un día. Si el cron falla, el respaldo no deja una foto sin moderar
    mucho más allá de su plazo, y nunca la borra antes. Si cambia el rango del parámetro, cambia
    esta regla.
  - **`aprobadas/` y `reducidas/` no tienen regla.** Su plazo depende del cierre de la obra y se
    suspende si la obra se reabre; S3 no puede saberlo.
  - **Todo el bucket:** las subidas multiparte incompletas se borran a 1 día.
  - S3 aplica el ciclo de vida de forma asíncrona: un objeto vencido puede tardar hasta un día
    más en borrarse. Por eso el plazo exacto lo cumple el cron, no S3.
  - Las reglas están en `platform/aws/s3-ciclo-de-vida.json`.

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
- **Puerto**: el inicio de sesión va detrás de `IdentidadFuncionarios`, con un adaptador
  para GCP y Docker (D-18).

### D-10. IA: el núcleo decide y el adaptador solo transporta

- **Decision**: El puerto `ProveedorIA` actual pasa a llamarse `LlmProvider`, y solo transporta
  un pedido y su respuesta:

  ```ts
  interface LlmProvider {
    completar(pedido: PedidoLlm): Promise<RespuestaLlm>;
  }
  // PedidoLlm: modelo, instrucciones, datos (los textos de los vecinos, aparte de las
  //   instrucciones), esquemaJson opcional, maxTokensSalida y limiteMs.
  // RespuestaLlm: texto, tokensEntrada, tokensSalida y modelo.
  // Errores: ErrorLlm con tipo 'tiempo' | 'cuota' | 'rechazo' | 'proveedor'.
  ```

  El adaptador no guarda ni registra el contenido del pedido ni de la respuesta.

  Lo demás vive en el núcleo, en `packages/domain/src/ia/`, sin SDK:
  - **Prompts**: versionados, uno por operación (`redactarBorrador`, `traducir`, `agrupar`). Los
    textos de los vecinos van como datos delimitados, nunca dentro de las instrucciones
    (principio IV).
  - **Validación**: cada operación declara el esquema de su respuesta, y el núcleo la valida. Si
    no cumple, reintenta una vez; si vuelve a fallar, no hay borrador y la persona escribe sola.
    Nada se publica sin aprobación humana (principio IV).
  - **Gasto por municipalidad**: una tabla de precios por modelo (USD por millón de tokens de
    entrada y de salida) en `packages/domain/src/ia/precios.ts`, que cambia por pull request.
    Antes de llamar, el núcleo estima el costo máximo y lo compara con lo que queda de
    `ia.tope_mensual_usd`; después registra el costo real con los tokens de la respuesta. Si no
    alcanza, no llama y la persona escribe sin borrador (principio VII). Un modelo sin precio en
    la tabla no se puede elegir.
  - **Tiempo**: `ia.tiempo_max_s` (se pasa como `limiteMs`).

  El núcleo de IA lo implementan las especificaciones que usan IA (004 y 006). La 001 deja el
  puerto, su batería de contrato y los adaptadores.

  Modelos, como parámetros de instalación del catálogo (inventario de la especificación 009):
  - `ia.modelo_bedrock`: `us.amazon.nova-2-lite-v1:0`. Solo perfiles `us.*` con precio en la
    tabla; el catálogo y el adaptador rechazan `global.*` (ADR 0010).
  - `ia.modelo_vertex`: `gemini-3.1-flash-lite`, que se confirma contra la lista de modelos
    vigentes de Vertex AI antes de usarlo.
  - xAI (Grok) es opcional y está apagado: su clave `ia.modelo_xai` y su precio entran con su
    adaptador, después del 20 de diciembre.

  Adaptadores, con el Vercel AI SDK (`ai`):
  - `bedrock` en `adapters-aws`: `@ai-sdk/amazon-bedrock`, con la integración `bedrock` fijada por
    `--arn` en `us-east-2`;
  - `vertex` en `adapters-gcp`: `@ai-sdk/google-vertex`. El proyecto y la ubicación vienen de
    `GOOGLE_VERTEX_PROJECT` y `GOOGLE_VERTEX_LOCATION`, y la credencial de la cuenta de servicio
    es un secreto del entorno;
  - `xai` en `packages/adapters-xai`: `@ai-sdk/xai`, con `XAI_API_KEY` como secreto del entorno
    (después del 20 de diciembre);
  - `fija` en `adapters-local`: respuestas fijas por operación, para las pruebas y el desarrollo
    sin nube.
- **Región (ADR 0010)**: en `us-east-2`, Nova 2 Lite solo se ofrece por inferencia entre
  regiones. Se permite el perfil geográfico de EE. UU. (la llamada sale de `us-east-2` y se
  procesa dentro de EE. UU.) y se prohíben los perfiles `global.*`. Antes de conectar se confirma
  que el perfil existe (`aws bedrock list-inference-profiles --region us-east-2`).
- **Rationale**: Con los prompts, la validación y el gasto en el núcleo, cambiar de proveedor no
  cambia lo que la IA puede hacer ni cuánto gasta, y los principios IV y VII se prueban una sola
  vez, con el adaptador `fija`.
- **Alternatives considered**: Prompts en cada adaptador (copias que se desalinean); validar con
  el esquema dentro del adaptador (la regla quedaría en cada nube); precios como parámetros del
  catálogo (cambian con el proveedor, no con la municipalidad).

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
  - **pgTAP**: RLS y grants. Corre en el PostgreSQL de Docker con las mismas migraciones y el
    esquema `auth` de `platform/docker/auth.sql`, cuyo `auth.uid()` lee `request.jwt.claims`
    como en Docker y GCP (D-18). El backend de Amplify no permite la extensión `pgtap`.
  - **Playwright**: flujos completos, con geolocalización emulada, orientación simulada y cámara
    falsa de Chromium.
  - **Contrato**: una batería por puerto en `tests/contrato/`, que recibe una fábrica de
    adaptador y corre igual contra cada uno:
    - en el CI: memoria, `fija` y Docker (PostgREST, SeaweedFS y Better Auth propio);
    - a mano: AWS en `preview` (`pnpm test:contrato:aws`) y Vertex (`pnpm test:contrato:vertex`).
      Se saltan solas si faltan sus variables de entorno, y nunca corren en el CI ni con
      credenciales del repositorio.

    La batería de `LlmProvider` verifica que devuelve texto y tokens, que respeta `limiteMs`, que
    los errores llegan como `ErrorLlm` con su tipo y que no registra el contenido. La de
    `IdentidadFuncionarios` (D-18) verifica que sin segundo factor no hay sesión de panel, que la
    baja cierra las sesiones y que el `auth.uid()` que ve la base es el del funcionario.
  - **Núcleo de IA**: prompts, esquemas y gasto se prueban con el adaptador `fija`, sin red.
  - **Contenedor**: las combinaciones por puerto válidas e inválidas (D-05).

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
  - la migración `migrations/20261215093700_parametros.sql` crea `parametros_defecto` (generada desde el
    catálogo; cada cambio del catálogo agrega una migración nueva, generada igual) y la función SQL `parametro_vigente(clave, municipalidad, obra, punto)`, de solo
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

### D-18. Puerto de identidad de funcionarios (para la 004)

- **Decision**: El inicio de sesión de los funcionarios (D-09) va detrás del puerto
  `IdentidadFuncionarios`. La 004 lo usa y su plan lo detalla:
  - `sesion(pedido)`: el funcionario, si completó el segundo factor y cuándo vence la sesión;
  - `invitar(correo, municipalidad, rol)`;
  - `reiniciarSegundoFactor(funcionario)` (004 FR-023 y 009 FR-004);
  - `darDeBaja(funcionario)`: sus sesiones se cierran en la siguiente acción.

  Los roles siguen en la tabla `roles_funcionario`, no en el token (004). Adaptadores:
  - `amplify` (`adapters-aws`): el Better Auth gestionado del backend de Amplify (`backend.auth`
    en `amplify.jsonc`, `@aws-amplifygen3/auth-js`). El backend emite el token y su Data API
    llena `auth.uid()`.
  - `better-auth` (`adapters-local`, y en GCP después del 20 de diciembre): Better Auth propio
    sobre el mismo PostgreSQL, con correo y contraseña sin registro abierto y los plugins
    `twoFactor`, `passkey` y `jwt`. Sus tablas van en el esquema `identidad`, que crea
    `platform/docker/identidad.sql`. PostgREST valida el JWT con las claves públicas (JWKS) del
    plugin `jwt` y deja los datos del token en `request.jwt.claims`; `auth.uid()` lee de ahí el
    `sub`. Ese `auth.uid()` lo crea `platform/docker/auth.sql`, el mismo que usan las pruebas
    pgTAP. Ninguno de los dos archivos va en `migrations/`, porque en Amplify los esquemas de
    identidad son de la plataforma.

  Los dos adaptadores llenan `auth.uid()` con el id del funcionario. Así, las mismas migraciones
  y las mismas políticas con `(select auth.uid())` sirven en todas las plataformas. Por eso la
  identidad y los datos van en pareja (D-05).
- **Rationale**: Principios II, III y VI. El servidor sigue exigiendo el segundo factor en cada
  sesión (D-09), sea cual sea el adaptador.
- **Alternatives considered**: Cognito (no es el inicio de sesión del backend de Amplify Gen 3);
  un servicio de identidad aparte, como Keycloak (otro servicio que operar); Better Auth propio
  también en AWS (dejaría de usar el gestionado de Amplify, contra el principio XI).

### D-19. Infraestructura como código por plataforma

- **Decision**: Según el ADR 0012:
  - **AWS**: `amplify.jsonc` y el CLI `aws amplifygen3` (principio XI). Sin Terraform por ahora.
  - **Google Cloud**: HCL compatible con Terraform y OpenTofu en `platform/gcp`, para Cloud Run,
    Cloud SQL, Cloud Storage, Vertex AI y Secret Manager. El HCL llega después del 20 de
    diciembre.
  - **Docker**: `docker compose` en `platform/docker` (T006).

  Ningún agente aplica ni destruye infraestructura: `terraform apply`, `terraform destroy`,
  `tofu apply` y `tofu destroy` están bloqueados en `.claude/settings.json` (principio XII).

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

- **Decision**: El texto del aviso vive en el catálogo es/en. Su versión es el SHA-256 del texto
  de todas las claves `privacidad` (título y puntos del aviso, y la página `/privacidad`) en es y
  en, que el teléfono calcula con `crypto.subtle` al abrir la app. La aceptación se guarda solo
  en el teléfono (IndexedDB) con esa versión; si la versión cambia, el aviso vuelve a mostrarse
  (FR-019). No se guarda nada en el servidor.
