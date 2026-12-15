# 0004. Primer despliegue en AWS Amplify Gen 3

- Estado: aceptada
- Fecha: 2026-12-15

## Contexto

La 001 necesita una base que corra igual en local y en Amplify Gen 3: `amplify.jsonc`, el
servidor Hono servido por `@aws-amplifygen3/adapter-nodejs` en `/api`, las primeras migraciones
y `/api/salud`. Antes de crear la app en AWS hay que probar todo en el stack local y saber qué
hace exactamente `aws amplifygen3 create`.

Este ADR anota lo que se encontró siguiendo el skill `aws-amplify` (Agent Toolkit for AWS) y
probando en local, en la rama `feat/001-base`. No se creó ningún recurso en AWS ni se desplegó
nada (principio XII).

## Decisión

### Crear la app (lo hace Marco)

Primero, comprobar las credenciales y que la app no exista:

```bash
aws amplifygen3 app list --region us-east-2 --profile obravecina
```

Después, crear la app sin conectar GitHub:

```bash
aws amplifygen3 create --name obravecina --region us-east-2 --profile obravecina
```

- **No hay opción de plan.** `create` no tiene `--plan`, y ningún comando muestra el plan.
  El plan Basic (gratis) depende de la cuenta y la facturación, no de la app.
- **No reescribe `amplify.jsonc`.** Si el archivo no existe, `create` lo escribe. Si existe, lo
  lee y lo deja como está, incluido su bloque `deploy`. Con el bloque `backend` presente, `create`
  también crea el backend en la nube (PostgreSQL y el inicio de sesión). Un `backend` sin
  `deploy` se rechaza (`FRONTEND_REQUIRED`).
  - Lo que sí reescribe el archivo es `aws amplifygen3 local init --force`, y volver a correr
    `local init` borra los comentarios. No se usa ninguno de los dos sobre este archivo.
- **Sin GitHub ni previews por PR.** Sin `--git` (ni `--git-owner` ni `--git-branch`), la app no
  queda conectada a ningún repositorio. Los despliegues solo salen de archivos locales con
  `aws amplifygen3 deploy`: no hay despliegues automáticos ni previews por PR.
  - Las previews por PR necesitan una conexión de git y, además,
    `--deploy-on-pull-request` en el entorno. `create --git` sí deja el entorno `preview` con los
    disparadores de push y de PR.
  - Si algún día se conecta el repositorio, las previews se apagan con
    `aws amplifygen3 env edit --env preview --deploy-on-pull-request disable`.
  - `aws amplifygen3 app edit --git ""` corta **todos** los despliegues desde git. Pide
    confirmación.

### `amplify.jsonc`

- Entornos `production` y `preview`.
- `deploy.install`: `corepack enable && pnpm install --frozen-lockfile`.
- `deploy.build`: `pnpm exec adapter-nodejs build` empaqueta `server/dist/main.js` en la ruta
  `/api` y sirve `apps/web/dist`. `spa_fallback` es `/index.html`.
  - El adaptador corre por su cuenta el script `build` del proyecto antes de empaquetar
    (`pnpm run build`, porque encuentra `pnpm-lock.yaml`). Hasta el 2026-12-15 el comando era
    `pnpm build && pnpm exec adapter-nodejs build`, y compilaba todo dos veces. Ahora compila
    una vez, y `tests/despliegue/desplegar-preview.test.ts` lo comprueba.
  - El adaptador es una devDependency de la raíz y se llama con `pnpm exec`, no con `npx`.
    Con `npx`, el build de Amplify descargaría la última versión de npm, fuera del lockfile y del
    override de `tar`.
  - Probado en local con el mismo comando: genera `.amplify/` con `static/` y
    `compute/default/`.
- `backend.auth`: correo y contraseña con `disableSignUp: true` y 12 caracteres como mínimo. Sin
  el bloque `auth`, los valores por defecto aceptan el registro abierto de cualquier persona; aquí
  solo inician sesión funcionarios que se crean desde el panel (principio II).
  - Estuvo comentado durante el diagnóstico (abajo). Se restauró cuando se vio que la causa era
    el build en la nube.
- **Sin comas finales.** El CLI rechaza `amplify.jsonc` con una coma final (`invalid_config`) y
  Prettier las agrega. Por eso el archivo está en `.prettierignore`.

### Servidor

- `server/src/main.ts` escucha en `HOST` y `PORT` (por defecto `127.0.0.1:8787`), como espera el
  adaptador, y pasa `AMPLIFY_BACKEND_URL` a la CSP (`connect-src`). El skill lo pide: Amplify no
  tiene opción de cabeceras en `amplify.jsonc`, así que las pone Hono.
- `server/package.json` compila con esbuild a un solo archivo ESM para Node 24
  (`server/dist/main.js`), con un `require` creado por `createRequire` en el encabezado (ver
  "El bundle ESM y los `require` dinámicos").
- `/.amplify/` (la salida del adaptador) va en `.gitignore`.
- **`tar` forzado a la 8.x.** El adaptador 1.0.0 trae `@vercel/nft`, que trae
  `@mapbox/node-pre-gyp` 2.0.3. Este pide `tar@^7.4.0`, y la línea 7 tiene vulnerabilidades altas
  que solo se corrigen en la 8. La revisión de dependencias del CI lo bloqueaba.
  - `pnpm-workspace.yaml` fuerza `@mapbox/node-pre-gyp>tar` a `^8.0.2`. node-pre-gyp solo usa
    `tar` en sus comandos `install` y `package`, que el adaptador no llama.
  - El override se quita cuando node-pre-gyp acepte `tar` 8.

### Migraciones

- El nombre debe ser `<marca de tiempo UTC de 14 dígitos>_<descripción>.sql`. Cualquier otro
  `*.sql` en `migrations/` hace fallar `local run`, `apply` y `deploy` (`naming_error`).
- Los nombres `0000_parametros.sql`, `0001_...` de los `tasks.md` no sirven tal cual. Se crean
  con `aws amplifygen3 local migration create --description "<qué hace>"` y los `NNNN` solo marcan
  el orden (ver `migrations/README.md`).
- Las dos primeras son `20261215093700_parametros.sql` (T069, generada por
  `tools/parametros/generar-migracion.ts`) y `20261215093704_base_municipalidades_obras.sql`
  (T020).

### Stack local

- `aws amplifygen3 local run` necesita Docker. Levanta:
  - el backend local: gateway en 3001, PostgreSQL en 5432, consola en 54323 y Mailpit en 8025;
  - después, el script `dev` de la raíz, en primer plano. Un agente debe correrlo en segundo
    plano.
- `local run` aplica las migraciones pendientes al arrancar ("Applied 2 pending migrations").
- **`local run` pasa `PORT=3000` por variable de entorno, no `--port`.** El backend local solo
  confía en los orígenes `localhost:3000` y `127.0.0.1:3000`.
  - Vite no lee `PORT` por su cuenta y se quedaba en 5173. Ahora `apps/web/vite.config.ts` usa
    `PORT` si viene (con `strictPort`), y 5173 si no.
  - El servidor de la API usa `OBRAVECINA_API_PORT` (8787) para no chocar con ese `PORT`.
- `local stop` conserva los datos. `local reset` y `local destroy` los borran y necesitan el sí
  de Marco.
- `local init --type fullstack` agregó `.secrets/` y `/amplify.local.json` a `.gitignore`. Esos
  archivos no se versionan.

### Lint de la base

- `aws amplifygen3 db lint` revisa la base de un entorno **desplegado** (`--env`, `preview` por
  defecto) con credenciales de AWS. Sin app ni despliegue no se puede correr.
- En local se usa `aws amplifygen3 local db lint --level warning`.

### Pruebas sin nube

- `platform/docker/compose.yaml` trae PostgreSQL 17 con pgTAP y PostgREST v13.
- `tests/db/ejecutar.sh` (`pnpm test:db`) levanta un PostgreSQL aparte, aplica
  `platform/docker/auth.sql` y las migraciones, y corre pgTAP. El CI lo corre después de
  `pnpm test`.
- **MinIO ya no publica imágenes de Docker.** No se encontró ninguna etiqueta en Docker Hub ni en
  Quay. El compose queda sin almacén compatible con S3. La alternativa se decide con T029 (el
  adaptador de fotos de Docker).
  - **Resuelto el 2026-12-15:** SeaweedFS reemplaza a MinIO (001/research.md D-05).

## Resultados de la prueba en local (2026-12-15)

| Comprobación                                     | Resultado                                    |
| ------------------------------------------------ | -------------------------------------------- |
| `aws amplifygen3 local run`                      | Backend arriba, 2 migraciones aplicadas      |
| `GET /api/salud` en el servidor (8787)           | 200 `{"estado":"ok"}` con las cabeceras      |
| `GET /api/salud` por Vite en el origen de `PORT` | 200 `{"estado":"ok"}`                        |
| CSP                                              | `connect-src 'self' http://localhost:3001`   |
| `aws amplifygen3 local db lint --level warning`  | `[]` (sin hallazgos)                         |
| `pnpm test:db` (pgTAP)                           | 47 pruebas, todas pasan                      |
| `pnpm lint`, `pnpm typecheck`, `pnpm test`       | Pasan (153 pruebas en 12 archivos de Vitest) |

## Primer despliegue a `preview` (2026-12-15)

Marco creó la app con el comando de arriba y desplegó a `preview`. El despliegue falló con
`INTERNAL_SERVICE_ERROR`.

- **El fallo no viene de esbuild.**
  - El log de despliegue sigue este orden (`debugging-build-runtime.md`): una línea `[auth]`,
    las líneas `[migrate]` y después la salida de la instalación y del build. Este log termina
    después de las migraciones: no tiene ni una línea de `pnpm install`.
  - Un script de esbuild bloqueado se vería en la instalación (`ERR_PNPM_IGNORED_BUILDS`), y el
    código de error sería `BUILD_FAILED`, no `INTERNAL_SERVICE_ERROR`.
  - Además, `allowBuilds: esbuild: true` ya estaba en `pnpm-workspace.yaml`, en esta rama y en
    `main`. `create` lista los paquetes con script de instalación que necesita el build, aunque ya
    estén permitidos.
  - esbuild es la única dependencia con script de instalación (0.28.2 y la 0.25.4 del adaptador),
    y la regla va por nombre, así que cubre las dos. En un clon limpio,
    `pnpm install --frozen-lockfile` compila las dos sin ignorar nada.
- **Qué pasó, según el skill.** `INTERNAL_SERVICE_ERROR` es una falla del servicio, no del
  build ni del SQL (`backend-troubleshooting-deploy-failures.md`).
  - Se reintenta una vez. Si vuelve a fallar igual, no se reintenta más: se abre un caso en AWS
    Support con los ids de los despliegues (con el sí de Marco) y se sigue trabajando en local.
  - El plan Basic no permite abrir casos técnicos en AWS Support. Sin un plan de pago, el reporte
    se hace con un ejemplo nuevo que reproduzca el fallo, sin ids (`troubleshooting.md`).
- **Las 2 migraciones quedaron aplicadas.** Las migraciones aplicadas se quedan aunque el
  despliegue falle, y el siguiente las salta. No se tocan:
  - si se edita un archivo aplicado, la plataforma lo detecta por su checksum y rechaza todo el
    despliegue (`checksum_mismatch`);
  - si se renombra uno, falla con `missing from the submitted stack`.
- **Antes de reintentar, comprobar que lo aplicado es igual al repositorio.** En el log pegado,
  el SQL dice `ifnot exists` y `'entero','4'`, mientras el archivo dice `if not exists` y
  `'entero', '4'`. Probablemente son espacios que se perdieron al copiar del terminal. Si la
  plataforma guardó otro texto, el siguiente despliegue fallaría por checksum. Se comprueba con
  una consulta que solo lee:

  ```bash
  aws amplifygen3 db query --env preview --profile obravecina \
    "select migration_id, md5(ddl) from amplify.migrations order by 1"
  ```

  Los MD5 en el repositorio son:
  - `20261215093700_parametros`: `f912c5e567b4d1a3e9557032609ca200`
  - `20261215093704_base_municipalidades_obras`: `422f2b7e6322e0020111f19ff08e83b4`

- **En el repositorio no hay nada que corregir.** El reintento lo hace Marco, con el mismo
  `aws amplifygen3 deploy` a `preview`.

## Segundo intento y diagnóstico de `backend.auth` (2026-12-15)

El reintento a `preview` falló igual, con `INTERNAL_SERVICE_ERROR`, a los 10 segundos. El log
solo trae la línea `[auth]`:

```text
[auth] LOG: validated: providers=none; trusted origins=default (the branch's own origin);
OAuth callbacks: none; email=on
```

No hay líneas `[migrate]`, porque las 2 migraciones ya estaban aplicadas y se saltan. Tampoco hay
líneas de instalación ni de build.

### ¿Es válido `email=on` sin proveedor de correo ni proveedores? Sí

Según el skill (`backend-auth-config.md` y `backend-auth-signup-email.md`):

- **`providers=none`** quiere decir que no hay proveedores sociales (Google, Cognito, OIDC).
  Son opcionales. Un `backend.auth` con solo `emailAndPassword` es la configuración de ejemplo del
  skill.
- **`email=on`** es correo y contraseña activo (`emailAndPassword.enabled: true`). No necesita un
  proveedor de correo: el backend envía sus correos de autenticación desde una dirección no-reply
  compartida, con un máximo de 100 al día por cuenta y región. Un servidor SMTP propio
  (`platform.customEmail.smtp`) es opcional.
- **`trusted origins=default`** es lo correcto: el origen propio de la app es de confianza sin
  lista.
- **Nuestras claves cumplen las reglas del skill:**
  - `appName` "ObraVecina": entre 3 y 64 caracteres ASCII, sin `:` y sin una marca conocida;
  - `disableSignUp` es una clave documentada;
  - `minPasswordLength` 12 está dentro de 6 a 20.
- **Una configuración inválida no da este error.** `deploy` la habría rechazado antes de subir
  nada, con `backend.auth in amplify.jsonc is not valid` (salida 252), o el despliegue habría
  fallado con `CONFIG_RETRIEVAL_FAILED`. La línea dice `validated`.

Conclusión: la configuración de auth es válida y nada en el log la señala.

### Prueba sin `backend.auth`

Para descartar el inicio de sesión de todos modos, `amplify.jsonc` queda con `"backend": {}` y el
bloque `auth` comentado. La 001 no tiene inicio de sesión: los vecinos no tienen cuenta.

- **Sin `backend.auth`, `deploy` no envía ajustes de inicio de sesión.** Rige la configuración
  guardada con `env edit --auth-config` si existe. Si no existe, el backend se queda con los
  ajustes que ya tiene (`backend-auth-config.md`).
- **Riesgo:** si los fallos impidieron aplicar el bloque, el backend de `preview` sigue con los
  valores por defecto, que permiten el registro abierto con correo y contraseña. Quitar el bloque
  no lo empeora, pero tampoco lo corrige.
  - Se comprueba con una consulta que solo lee: `aws amplifygen3 env get --env preview`, sección
    `Applied backend config`.
  - `preview` no tiene datos ni usuarios, y `authenticated` solo lee lo mismo que `anon`.
- **Restaurar antes de unir a `main`.** El bloque vuelve antes de unir a `main` y antes de
  cualquier despliegue a `production` (principio II).
- **Comprobado en local:** `local run` acepta `"backend": {}`, levanta el backend y
  `/api/salud` responde 200.
- **No se quita el bloque `backend` entero.** Un `deploy` con `--allow-destroy` y sin ese bloque
  borra el backend de todos los entornos, con sus datos (`backend-remove.md`). Sin
  `--allow-destroy` solo avisa, pero se evita el riesgo.

### Qué esperar

- **El skill pide no seguir reintentando.** Después de dos `INTERNAL_SERVICE_ERROR` iguales, dice
  no reintentar más y reportar el fallo (`backend-troubleshooting-deploy-failures.md`). Este
  tercer despliegue no es un reintento igual: es un diagnóstico con otra configuración.
- **Si falla igual sin `backend.auth`,** el inicio de sesión queda descartado y la falla es del
  servicio. Se reporta con un ejemplo nuevo que reproduzca el fallo, sin ids, porque el plan
  Basic no abre casos técnicos en AWS Support. Mientras tanto se sigue en local.
- **Si funciona,** el siguiente paso es volver a poner el bloque `auth` y desplegar una vez más
  para confirmar si es la causa.

## Causa aislada: el build en la nube (2026-12-15)

- **El build en la nube es lo que falla.** Hubo tres despliegues con build en la nube, uno de
  ellos sin `backend.auth`, y los tres fallaron con `INTERNAL_SERVICE_ERROR` antes de la
  instalación.
- **`--prebuilt` funcionó.** Se compiló en local y se desplegó con `--prebuilt`. Tardó 25
  segundos, y en `preview` `/api/salud` responde `{"estado":"ok"}`.
  - Un despliegue `--prebuilt` no compila nada en la nube.
  - Sube `.amplify/` junto con `amplify.jsonc` (con su `backend.auth`) y `migrations/`
    (`deployment-ci-cd.md`).
  - Las variables del entorno solo llegan al código del servidor, en tiempo de ejecución.
- **El inicio de sesión no era la causa.** El build en la nube falló también sin
  `backend.auth`, y ese despliegue no llegó a compilar nada. Por eso `backend.auth` vuelve a
  `amplify.jsonc`.
  - El siguiente `--prebuilt` lo envía y confirma que el inicio de sesión se aplica.
  - Para ver lo que aplica el entorno, con una consulta que solo lee:
    `aws amplifygen3 env get --env preview`, sección `Applied backend config`.

### Arreglo: compilar en local y desplegar con `--prebuilt`

- **`scripts/desplegar-preview.sh`** (lo corre Marco):
  1. se niega a seguir si hay cambios sin commit o si Node no es la versión 24;
  2. corre `pnpm install --frozen-lockfile`;
  3. corre el mismo comando que `deploy.build`;
  4. despliega con `aws amplifygen3 deploy -e preview --prebuilt --profile obravecina`.
  - Solo despliega a `preview`. `production` sigue siendo una acción aparte, con el sí de Marco.
  - `tests/despliegue/desplegar-preview.test.ts` comprueba que el script compila igual que
    `amplify.jsonc` y que no despliega a otro entorno.
- **`deploy.install` y `deploy.build` se quedan en `amplify.jsonc`.** Documentan el build y
  sirven si el build en la nube vuelve a funcionar.

### Aviso de `AMPLIFY_BACKEND_URL` con `--prebuilt`

`--prebuilt` avisa porque el build local no recibe `AMPLIFY_BACKEND_URL`. Para esta app se
puede ignorar:

- **La web nunca llama directo al backend de Amplify.**
  - `apps/web` no lee `AMPLIFY_*` ni `VITE_*`;
  - no usa un cliente de Amplify;
  - solo llama a `/api`;
  - su build no contiene la URL del backend ni la clave pública.
- **El servidor lee `AMPLIFY_BACKEND_URL` en tiempo de ejecución**, para el `connect-src` de la
  CSP (`server/src/main.ts`). Amplify le da esa variable al desplegar, con o sin `--prebuilt`.
- **Esto cambia si la web llama al backend desde el navegador**, por ejemplo con el inicio de
  sesión del panel en la 004. Entonces el build local necesita la URL y la clave pública del
  entorno, y el script tendría que leerlas antes de compilar.

### Caso con AWS Support

- Se abrirá un caso por el `INTERNAL_SERVICE_ERROR` del build en la nube, con los ids de los
  despliegues fallidos.
- **Límite del plan Basic:** según el skill (`troubleshooting.md`), el plan de soporte gratuito
  no puede abrir casos técnicos.
  - Si la cuenta no tiene un plan de soporte de pago, el reporte es un issue público con un
    ejemplo nuevo que reproduzca el fallo, la región y la hora, sin ids ni código del proyecto.
  - Ese reporte se publica a nombre de Marco y espera su sí.

## Cierre del primer despliegue (2026-12-15)

Marco desplegó a `preview` lo que entró con el PR #10, con `scripts/desplegar-preview.sh`
(despliegue `5hudnb5g1r`). Con esto se cierra el primer despliegue.

| Comprobación                                            | Resultado                                            |
| ------------------------------------------------------- | ---------------------------------------------------- |
| Migración `20261215162221_parametros_fotos_solo_codigo` | Aplicada                                             |
| `backend.auth` con `twoFactor` y `passkey`              | Aceptado                                             |
| Contratos de S3 contra el bucket de `preview`           | 6 de 6 pasan                                         |
| Contratos de Bedrock (`us.amazon.nova-2-lite-v1:0`)     | 4 de 4 pasan                                         |
| Inicio de sesión con la contraseña sola                 | `twoFactorRedirect`, sin sesión                      |
| Código equivocado                                       | `INVALID_CODE`                                       |
| Código correcto                                         | Sesión con `twoFactorEnabled: true`, vence en 7 días |

- **Los contratos firman con las credenciales de Marco**, no con el rol del entorno. Prueban los
  adaptadores, el bucket y Bedrock, no los permisos de la app desplegada.
- **El doble factor se recorrió con `curl` contra el backend**, porque el panel todavía no existe
  (004). El usuario de prueba se borró al terminar.
- **`backend.auth`, que se comentó durante el diagnóstico, está restaurado** y aplicado en
  `preview`, como pedía la sección "Prueba sin `backend.auth`".

### Hallazgo para la 004: lo que guarda la sesión

- **Cada sesión guarda la IP y el navegador del funcionario.** El backend de inicio de sesión
  (Better Auth) guarda `ipAddress` y `userAgent` en cada sesión. Son datos personales del
  funcionario (Ley 29733), y el skill no lo menciona.
- **La sesión dura 7 días.** Es el valor por defecto del backend, y el uso la extiende como máximo
  una vez al día (`backend.auth.session.expiresIn` y `session.updateAge`, en segundos;
  `backend-auth-signin.md`). La 004 pide cerrarla tras `panel.sesion_inactividad_min` sin
  actividad y a más tardar a las `panel.sesion_max_horas` (FR-004). El backend no conoce ninguno
  de los dos valores.
- **Lo que queda en la especificación 004** (FR-033 a FR-035 y SC-010):
  - la política de privacidad del panel informa qué guarda la sesión, para qué y por cuánto
    tiempo;
  - ninguna sesión guardada dura más que el máximo del rango de `panel.sesion_max_horas`, y el
    servidor aplica además el valor de cada municipalidad y la inactividad;
  - la IP y el navegador de una sesión cerrada o vencida se borran, a más tardar, en la siguiente
    ejecución de la tarea programada.
- **Para el plan de la 004:**
  - fijar `backend.auth.session.expiresIn` en el máximo del rango de `panel.sesion_max_horas`;
  - comprobar si el backend borra por su cuenta las sesiones vencidas. Las tablas de `auth` son
    de la plataforma, así que el plan decide cómo se cumple FR-035.
- **Mientras tanto, `amplify.jsonc` sigue con los 7 días.** No hay panel ni funcionarios, y el
  único usuario de `preview`, el de prueba, ya se borró.

## El bundle ESM y los `require` dinámicos (2026-12-15)

- **Síntoma:** después del PR #13, `preview` respondía 502 en todas las rutas, también en la
  PWA. El registro de runtime decía `Failed to load server entry "./app/server/dist/main.js"
(esm): Dynamic require of "node:https" is not supported`.
- **Causa:** el PR #13 conectó el contenedor en `main.ts`, y con él entraron al bundle los SDK de
  AWS, que se publican en CommonJS y llaman a `require("node:https")`. En un bundle ESM, esbuild
  reemplaza `require` por un envoltorio que falla si no existe un `require` global, y en un
  módulo ESM no existe. El servidor se cae al cargar, antes de escuchar.
- **Decisión:** el build agrega con `--banner:js` un `require` creado con
  `createRequire(import.meta.url)`. Seguimos con ESM, que pide el adaptador de Node.js.
- **Prueba:** `tests/despliegue/humo-servidor.sh` arranca `server/dist/main.js` y exige que
  `/api/salud` responda 200. Corre en el CI después del build: falla con el build anterior y pasa
  con este. Las pruebas de Vitest no lo detectaban porque no usan el bundle.

## Consecuencias

- El primer despliegue está cerrado: `preview` corre la base de la 001, sus migraciones, el
  inicio de sesión con doble factor y las integraciones de S3 y Bedrock.
- La app de AWS se crea con un solo comando, sin GitHub y sin previews por PR. Desplegar sigue
  siendo una acción manual de Marco.
- El plan gratuito pausa un backend que no se usa en 7 días. La demostración necesita uso o un
  aviso antes de mostrarla.
- `amplify.jsonc` no pasa por Prettier. Un cambio en él se revisa a mano.
- Hasta decidir T029, las pruebas de Docker no cubren el almacén de fotos.
- En la terminal del agente, la shell no carga fnm y Node es la v22 (pnpm avisa que el proyecto
  pide ≥24). El CI y Amplify usan Node 24.
- Mientras el build en la nube falle, `preview` se despliega desde la máquina de Marco con
  `scripts/desplegar-preview.sh`.
- **Pendiente: dependencias nativas.** Cuando entren dependencias nativas en el servidor (ONNX
  Runtime para el difuminado del servidor), la compilación local en macOS x86_64 ya no sirve.
  - Amplify ejecuta el servidor en Linux arm64 y no tiene compilador. Un módulo nativo necesita el
    binario de esa plataforma.
  - Entonces hay que compilar en GitHub Actions, en un runner Linux arm64 (`ubuntu-24.04-arm`), y
    desplegar con `--prebuilt` desde ahí.
  - Eso necesita un rol de IAM con OIDC, que crea Marco (`deployment-ci-cd.md`).
