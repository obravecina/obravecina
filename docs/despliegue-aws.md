# Despliegue en AWS

Guía para montar ObraVecina en AWS Amplify Gen 3 desde cero: en `preview`, en `production` o en
otra cuenta. Sigue el orden de las secciones; cada paso dice cómo comprobar que salió bien y qué
hacer si falla.

- **Quién la sigue:** Marco. Los agentes no despliegan, no crean recursos y no corren los scripts
  de esta guía (principio XII; lista en el [ADR 0006](adr/0006-agentes-y-sus-limites.md)).
- **Región:** `us-east-2`, la única del proyecto. Bedrock es la única excepción, a través del
  perfil de inferencia de EE. UU. que fija el [ADR 0010](adr/0010-bedrock-perfil-de-ee-uu.md).
- **Perfil de AWS:** los ejemplos usan `obravecina`. En otra cuenta, cambia el perfil.
- **Más contexto:** el [ADR 0004](adr/0004-primer-despliegue-amplify.md) explica cada decisión y
  los fallos del primer despliegue.

## 0. Antes de empezar

| Necesitas                                        | Comprobación                                                                               |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------ |
| AWS CLI 2.44 o posterior, con `aws amplifygen3`  | `aws amplifygen3 help`                                                                     |
| Node 24 (con fnm) y pnpm                         | `node -v` empieza con `v24`; `pnpm -v`                                                     |
| Docker Desktop abierto                           | `docker info` responde                                                                     |
| Plan de la cuenta                                | AWS Settings > Billing; también `aws freetier get-account-plan-state --profile obravecina` |
| El repositorio en `main`, sin cambios sin commit | `git status`                                                                               |

Ningún comando de `aws amplifygen3` muestra el plan de Amplify. En el plan gratuito, el backend se
pausa después de 7 días sin uso.

## 1. Credenciales

```bash
aws login --profile obravecina
aws amplifygen3 app list --region us-east-2 --profile obravecina
```

- **Comprobación:** `app list` responde sin errores. En una cuenta nueva, la lista sale vacía.
- **Si falla:** con `ExpiredToken` o un error de credenciales, vuelve a correr `aws login`. Si
  algo que antes funcionaba ahora da `Access Denied`, revisa el límite de gasto en AWS Settings >
  Billing.

## 2. Probar en local

```bash
pnpm install --frozen-lockfile
pnpm lint && pnpm typecheck && pnpm test && pnpm test:db
aws amplifygen3 local run          # en otra terminal: déjalo corriendo
curl -s http://localhost:3000/api/salud
aws amplifygen3 local db lint --level warning
aws amplifygen3 local stop         # conserva los datos
```

- **Comprobación:** las pruebas pasan, `local run` aplica las migraciones, `/api/salud` responde
  `{"estado":"ok"}` y `local db lint` devuelve `[]`.
- **Si falla:**
  - `local run` necesita Docker abierto.
  - Si el CLI rechaza `amplify.jsonc` con `invalid_config`, busca una coma final: el CLI no las
    acepta.
  - Un `naming_error` es un archivo de `migrations/` sin marca de tiempo en el nombre.
  - No uses `local reset` ni `local destroy`: borran los datos locales.

## 3. Crear la app

Solo la primera vez en cada cuenta. Desde la raíz del repositorio, en `main`:

```bash
aws amplifygen3 create --name obravecina --region us-east-2 --profile obravecina
aws amplifygen3 app get --app obravecina --region us-east-2 --profile obravecina --output json
```

- **Qué hace `create`:**
  - lee `amplify.jsonc` y no lo reescribe;
  - crea la base PostgreSQL y el inicio de sesión, por el bloque `backend`;
  - no conecta GitHub ni activa previews por PR, porque no se le pasa `--git`.
- **Comprobación:** `app get` muestra `Backend.Status` en `READY`.
- **Si falla:**
  - `App 'obravecina' already exists`: la app ya existe. Salta este paso.
  - `App name 'obravecina' is not available`: otra cuenta o región tiene ese nombre. Elige otro y
    cámbialo en `amplify.jsonc` (`name`) con un PR antes de seguir.
  - `Backend` en `null`: la app se creó sin backend. El primer `deploy` lo crea a partir del
    bloque `backend`.
  - Si `create` avisa que esbuild necesita su script de instalación: ya está permitido en
    `pnpm-workspace.yaml` (`allowBuilds`). Es solo un aviso.

## 4. Primer despliegue a `preview` (con `--prebuilt`)

El build en la nube de Amplify falla con `INTERNAL_SERVICE_ERROR` (ADR 0004). Por eso se compila
en local y se sube el resultado:

```bash
scripts/desplegar-preview.sh
```

El script:

1. se niega a seguir si hay cambios sin commit o si Node no es la v24;
2. corre `pnpm install --frozen-lockfile`;
3. resuelve el origen del bucket de fotos para la CSP (`OBRAVECINA_CSP_ORIGENES`, ver
   [Política de seguridad del HTML](#política-de-seguridad-del-html)) y se detiene si no puede;
4. compila con el adaptador (el mismo `deploy.build` de `amplify.jsonc`);
5. corre `aws amplifygen3 deploy -e preview --prebuilt --profile obravecina`.

En el **primer** despliegue de un entorno nuevo todavía no hay bucket (su CORS necesita la URL del
entorno, paso 5). Solo esa vez, pide seguir sin él de forma explícita y vuelve a desplegar después
de conectar las integraciones:

```bash
OBRAVECINA_CSP_SIN_FOTOS=1 scripts/desplegar-preview.sh
```

`--prebuilt` sube `.amplify/`, `amplify.jsonc` (con `backend.auth`) y `migrations/`.

**Comprobaciones:**

```bash
aws amplifygen3 env get --env preview --profile obravecina      # Url y "Applied backend config"
curl -s <Url de preview>/api/salud                                # {"estado":"ok"}
aws amplifygen3 migration list --env preview --profile obravecina # las migraciones de migrations/
```

- En `Applied backend config` deben aparecer `disableSignUp` y `minPasswordLength` 12.
- La URL sale de `env get`; no la armes a mano.
- El aviso de `AMPLIFY_BACKEND_URL` que muestra `--prebuilt` se puede ignorar: la web solo llama
  a `/api` (ADR 0004).

**Si falla:** mira la tabla [Si algo falla](#si-algo-falla). Lee primero el registro del
despliegue:

```bash
aws amplifygen3 logs get --log-type deployment -d <id> -e preview --profile obravecina
```

## 5. Bucket de fotos

Después del primer despliegue del entorno, porque el CORS necesita su URL:

```bash
platform/aws/crear-bucket.sh preview obravecina
```

El script:

- crea el bucket `obravecina-fotos-preview-<sufijo al azar>` (sin el número de cuenta) y guarda
  el nombre en `.aws-local.env`, un archivo fuera de git;
- aplica, desde las plantillas de `platform/aws/politicas/`:
  - el bloqueo de acceso público;
  - las ACL desactivadas;
  - el cifrado AES256;
  - la política de solo TLS;
  - el CORS que permite GET (siluetas) y POST (subida de fotos) solo desde la URL del entorno;
- aplica el ciclo de vida desde `platform/aws/s3-ciclo-de-vida.json`, la única fuente de esas
  reglas (D-08). Reemplaza todas las reglas del bucket por las del archivo:
  - `cuarentena/` (subida sin revisar): respaldo de 1 día;
  - `revisadas/` (espera moderación): respaldo de 15 días;
  - subidas multiparte incompletas: 1 día;
  - `aprobadas/` y `reducidas/` no tienen regla. Las borra la app según el cierre de la obra;
- pide confirmación antes de crear o cambiar algo;
- si el bucket ya existe, no lo crea de nuevo: vuelve a aplicar y verifica cada ajuste. Por eso
  puedes correrlo otra vez cuando quieras.

- **Comprobación:** el script termina con una línea `✓` por ajuste: cifrado, bloqueo, no
  público con solo TLS, CORS, ciclo de vida igual al archivo y sin versionado.
- **Solo verificar, sin cambiar nada:**

  ```bash
  platform/aws/crear-bucket.sh preview obravecina --verificar
  ```

  - Lee el bucket y marca con `✗` cada ajuste que no coincide.
  - Si el ciclo de vida difiere de `s3-ciclo-de-vida.json`, dice qué regla falta, cuál sobra
    y cuál es distinta.
  - Termina con error si hubo alguna diferencia.
  - No pide confirmación, porque no escribe nada.

  Úsalo después de cambiar `s3-ciclo-de-vida.json` en un PR, o si alguien tocó el bucket desde
  la consola. Después corre el script sin `--verificar` para corregir.

- **Si cambia un plazo:** se cambia en `s3-ciclo-de-vida.json` por PR. La prueba
  `tests/despliegue/ciclo-de-vida.test.ts` comprueba que el respaldo de `revisadas/` siga siendo
  el máximo de `fotos.cuarentena_max_dias` más un día. Después de unir el PR, corre el script en
  cada entorno.
- **Los plazos exactos los cumple el cron.** S3 borra los objetos vencidos de forma asíncrona,
  hasta un día después.
- **Bucket creado a mano:** para adoptarlo, pon su nombre en `.aws-local.env`
  (`BUCKET_FOTOS__obravecina__preview=<nombre>`) antes de correr el script. Si su nombre lleva el
  número de cuenta, es mejor crear uno nuevo y desconectar el anterior.

## 6. Integraciones

```bash
platform/aws/conectar-integraciones.sh preview obravecina
```

Antes de conectar, el script comprueba dos cosas:

- que el bucket existe, es privado y está cifrado;
- que el perfil `us.amazon.nova-2-lite-v1:0` está `ACTIVE` en `us-east-2`.

Después conecta:

- **s3** `fotos_preview`, que le da al servidor `BUCKET_NAME` y `BUCKET_REGION`;
- **bedrock** `ia_nova`, fijada al ARN de ese perfil, que le da `BEDROCK_REGION=us-east-2` y
  `BEDROCK_MODEL_ID`.

Al final muestra los dos `integration get`.

- **Comprobación:** cada `integration get` muestra sus variables y `preview` entre sus entornos.
- **Las variables llegan con el siguiente despliegue.** Vuelve a correr
  `scripts/desplegar-preview.sh`.
- **`preview` es pública:** con Bedrock conectado, cualquiera con el enlace puede generar costo.
  Para protegerla: `aws amplifygen3 access-control enable --env preview --profile obravecina`.
- **Integraciones creadas a mano** con otro nombre: indícalo en `.aws-local.env`
  (`INTEGRACION_FOTOS__obravecina__preview=fotos`, `INTEGRACION_IA__obravecina__preview=ia`).
  Así el script las reutiliza en lugar de crear otras.

## Política de seguridad del HTML

La app manda una CSP estricta, COOP y una `Permissions-Policy` con
el HTML (spec 014). `amplify.jsonc` no tiene opción de cabeceras, y un sitio estático sin Next.js,
Nuxt, Astro ni SvelteKit no puede fijarlas. Por eso la política sale de una sola función
(`politicaSeguridad`, en `packages/domain`) y llega por tres caminos:

| Capa                                          | Dónde                                   | Qué cubre                                                                                                                                                        |
| --------------------------------------------- | --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Cabeceras de Hono                             | `conFallbackSpa` en `server/src/app.ts` | Primera visita a toda ruta de la SPA que llega al servidor: CSP completa con `frame-ancestors 'none'`, COOP, `Permissions-Policy`, `Referrer-Policy`             |
| `<meta http-equiv="Content-Security-Policy">` | `dist/index.html`, la pone el build     | Toda copia del HTML: el `index.html` estático de `/` y la caché del service worker. Una meta **no admite** `frame-ancestors`, COOP, COEP ni `Permissions-Policy` |
| Cabeceras del service worker                  | `apps/web/src/sw.ts`                    | Las visitas servidas desde la caché, también sin conexión: las mismas cabeceras que Hono                                                                         |

`/insertar/obras/{cui}` (el marco para otras webs) conserva sus propias cabeceras
(`frame-ancestors *`): Hono la registra antes que la SPA y el service worker no la toca.

**Sin COEP en producción (D-199).** Amplify sirve los scripts de los workers (MapLibre y
difuminado) como estáticos, sin cabeceras propias. Con `Cross-Origin-Embedder-Policy` en el
documento, Chrome no carga un worker cuyo script no trae COEP («Worker failed to load» en la
consola, sin violación CSP) y `/mapa` queda en blanco. Por eso COEP solo va en desarrollo; el
difuminado usa un hilo. El service worker tampoco intercepta pedidos a otros orígenes: solo guarda
en caché siluetas (`-silueta.webp`) del propio origen o de `OBRAVECINA_CSP_ORIGENES`.

**El parche del manifiesto (D-196).** Con `amplify.jsonc` tal cual, solo `/api` llega a Hono y las
rutas de la SPA reciben el `index.html` estático (`spa_fallback`). `scripts/desplegar-preview.sh`
copia `index.html` dentro del cómputo (paso «d») y cambia `routes[1].fallback` del manifiesto al
cómputo (paso «e»): así `/mapa`, `/panel/…` e `/insertar/obras/{cui}` pasan por Hono y reciben las
cabeceras desde la primera visita. La 014 se apoya en ese parche. Si algún día vuelve el build en la
nube sin él, las rutas de la SPA quedarían solo con la meta hasta que se instale el service worker;
para ese caso queda anotada la opción de agregar `--route /panel --route /operacion --route
/insertar` a `deploy.build`.

**Riesgo aceptado.** Si `/` sale del `index.html` estático, su primera visita (sin service worker)
solo tiene la meta: sin `frame-ancestors`, COOP ni `Permissions-Policy`. `/` no usa cámara
ni ubicación y no tiene acciones sensibles; desde la siguiente navegación rigen las cabeceras del
service worker.

**El origen del bucket.** Las siluetas son URL firmadas de S3 y la subida es un POST firmado, así
que el origen del bucket va en `img-src` y `connect-src`, y ningún otro:

- **Servidor (Hono):** lo arma en el arranque con `BUCKET_NAME` y `BUCKET_REGION`
  (`https://<bucket>.s3.<región>.amazonaws.com`) o con el origen de `OBRAVECINA_S3_ENDPOINT` en
  Docker.
- **Build (meta y service worker):** las variables de la integración son solo del servidor, así
  que el build lee `OBRAVECINA_CSP_ORIGENES` (orígenes separados por comas, sin `VITE_`).
  `https://host[:puerto]`, o `http://` solo hacia `localhost`, `127.0.0.1`, `[::1]` o un servicio
  sin puntos; con otro valor el build falla.

| Dónde        | `OBRAVECINA_CSP_ORIGENES`                                                                                                                                                |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `preview`    | La exporta `scripts/desplegar-preview.sh` a partir de `aws amplifygen3 var list --all` (variables de la integración s3). Si no la resuelve, se detiene antes de compilar |
| `production` | Se exporta a mano antes del build (paso 7.3), con los mismos valores de `var list --all -e production`                                                                   |
| CI y local   | Vacía: política solo con `'self'` y un aviso en el build                                                                                                                 |
| Docker       | Vacía, o el origen del almacenamiento compatible con S3 (`http://localhost:8333` para SeaweedFS)                                                                         |

**Verificar en `preview`** (con la URL que da `env get`):

```bash
curl -sI <Url>/mapa | grep -iE 'content-security|cross-origin|permissions-policy|referrer'
curl -sI <Url>/panel/entrar | grep -iE 'content-security|cross-origin|permissions-policy'
curl -sI <Url>/insertar/obras/<cui> | grep -iE 'content-security|cross-origin'  # frame-ancestors *, sin COOP ni COEP
curl -sI <Url>/mapa | grep -i embedder   # vacío: producción no manda COEP
curl -sI <Url>/ | grep -i content-security   # ¿cabecera de Hono, o solo la meta?
curl -s <Url>/ | grep -o '<meta http-equiv="Content-Security-Policy"[^>]*>'
```

En `/mapa` y `/panel/entrar`, la CSP debe terminar en `frame-ancestors 'none'` e incluir el origen
del bucket en `img-src` y `connect-src`. Anota en el build-log si `/` trae la CSP como cabecera
(pasa por Hono) o solo la meta (sale del estático).

En local: `pnpm --filter @obravecina/web build && pnpm --filter @obravecina/web preview` sirve la
política de producción, y `pnpm csp:verificar` revisa la meta de `dist/index.html`.

## 7. `production`

Solo después de comprobar `preview`. Las migraciones van a `production` solo después de un
`preview` comprobado (principio XI).

1. `platform/aws/crear-bucket.sh production obravecina`. Antes del primer despliegue de
   `production` queda sin CORS, y el script lo avisa.
2. `platform/aws/conectar-integraciones.sh production obravecina`.
3. Compila y despliega a mano, porque el script de despliegue solo va a `preview`:
   ```bash
   pnpm install --frozen-lockfile
   # BUCKET_NAME y BUCKET_REGION de: aws amplifygen3 var list --all -e production --profile obravecina
   export OBRAVECINA_CSP_ORIGENES="https://<BUCKET_NAME>.s3.<BUCKET_REGION>.amazonaws.com"
   pnpm exec adapter-nodejs build --entrypoint server/dist/main.js --route /api --static-dir apps/web/dist
   aws amplifygen3 deploy -e production --prebuilt --profile obravecina
   ```
4. `platform/aws/crear-bucket.sh production obravecina` otra vez: ahora agrega el CORS con la URL
   de `production`.
5. Haz las mismas comprobaciones del paso 4 con `--env production`.

Un rollback de la web no revierte la base de datos.

## 8. Otra cuenta

1. Configura un perfil nuevo y corre `aws login --profile <perfil>`.
2. Repite los pasos 1 a 7 con ese perfil.

- `.aws-local.env` guarda los nombres por perfil y entorno, así que no se mezclan entre cuentas.
- `scripts/desplegar-preview.sh` usa el perfil `obravecina`. Para otra cuenta, cambia `PERFIL`
  en el script con un PR o despliega a mano como en el paso 7.

## Si algo falla

| Síntoma                                                                                      | Qué significa                                                              | Qué hacer                                                                                                                                                                                                                |
| -------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `INTERNAL_SERVICE_ERROR` con el build en la nube (`aws amplifygen3 deploy` sin `--prebuilt`) | Falla del servicio, conocida (ADR 0004)                                    | Despliega con `scripts/desplegar-preview.sh`                                                                                                                                                                             |
| `INTERNAL_SERVICE_ERROR` también con `--prebuilt`                                            | Falla del servicio                                                         | Reintenta una vez. Si vuelve a fallar, no reintentes más: repórtalo y sigue en local. Sin un plan de soporte de pago no hay caso técnico en AWS Support; el reporte es un ejemplo nuevo que reproduzca el fallo, sin ids |
| `IAM role ... still propagating` o `ROLE_NOT_ASSUMABLE` justo después de `create`            | El rol nuevo todavía no llegó a STS                                        | Espera unos segundos y repite                                                                                                                                                                                            |
| `MIGRATION_FAILED`                                                                           | Una migración falló                                                        | `logs get --log-type database -d <id>`. Corrige ese archivo (no quedó aplicado), pruébalo con `aws amplifygen3 local migration apply` y despliega de nuevo                                                               |
| `already applied with a different checksum`                                                  | Se editó una migración ya aplicada                                         | Devuelve el archivo a su texto aplicado, byte por byte. El cambio va en una migración nueva                                                                                                                              |
| `migration ... is out of order`                                                              | Una migración nueva tiene una marca de tiempo anterior a una aplicada      | Renómbrala con una marca de tiempo posterior                                                                                                                                                                             |
| `backend.auth in amplify.jsonc is not valid` (salida 252)                                    | Una clave de `backend.auth` está mal                                       | Corrige las claves que nombra el mensaje                                                                                                                                                                                 |
| `CONFIG_RETRIEVAL_FAILED`                                                                    | Un miembro desconocido en `backend`, o un comodín en `trustedOrigins`      | Corrige lo que nombra el mensaje                                                                                                                                                                                         |
| `BINDING_RESOLUTION_FAILED`                                                                  | Una variable del entorno se llama igual que una de la plataforma           | `aws amplifygen3 var unset <NOMBRE> -e <entorno>` y despliega de nuevo                                                                                                                                                   |
| `/api/salud` no responde                                                                     | El servidor falló al arrancar                                              | `aws amplifygen3 logs get --log-type runtime -e <entorno>`                                                                                                                                                               |
| El backend no responde después de días sin uso                                               | El plan gratuito lo pausó                                                  | `aws amplifygen3 backend resume --profile obravecina`                                                                                                                                                                    |
| `crear-bucket.sh`: "existe pero no es de esta cuenta"                                        | Otro usa ese nombre                                                        | Borra la línea del bucket en `.aws-local.env` y corre el script de nuevo                                                                                                                                                 |
| `crear-bucket.sh --verificar`: "El ciclo de vida del bucket no coincide"                     | Alguien cambió las reglas en la consola, o cambió el archivo en un PR      | Corre `crear-bucket.sh <entorno> obravecina` sin `--verificar`. Vuelve a dejar las reglas del archivo                                                                                                                    |
| `conectar-integraciones.sh`: Nova no está `ACTIVE`                                           | El perfil no está disponible en `us-east-2`                                | Detente. No cambies a un perfil `global.*` ni a otra región (ADR 0010)                                                                                                                                                   |
| `Integration '...' already exists ... different resource`                                    | Ese nombre ya apunta a otro bucket o modelo                                | Usa otro nombre en `.aws-local.env`                                                                                                                                                                                      |
| `... defines the environment variable key 'BUCKET_NAME' ...`                                 | Hay dos integraciones s3 en el mismo entorno, por ejemplo una hecha a mano | Reutiliza la existente con `INTEGRACION_FOTOS__...` en `.aws-local.env`, o desconecta la vieja                                                                                                                           |
| `Environment variable undefined` en el servidor                                              | La integración no está conectada a ese entorno, o falta redesplegar        | Corre `conectar-integraciones.sh` y despliega de nuevo                                                                                                                                                                   |
| `Access Denied` en algo que antes funcionaba                                                 | Puede ser el límite de gasto                                               | Revisa AWS Settings > Billing                                                                                                                                                                                            |

## Pendiente

- **Caso con AWS Support** por el build en la nube (ADR 0004).
- **Dependencias nativas en el servidor (ONNX):** cuando entren, hay que compilar en GitHub
  Actions, en Linux arm64, y desplegar con `--prebuilt` desde ahí (ADR 0004).
