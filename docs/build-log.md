# Build log

Registro de lo que se hizo en el repositorio y de lo que falta. Este archivo es público: usa
rutas relativas al repositorio o a `~/`, y no incluye datos personales, números de cuenta ni
configuración privada de la máquina.

## Uso del skill aws-amplify

El skill `aws-amplify` del Agent Toolkit for AWS (plugin `aws-core` 1.4.0) es la fuente para
todo lo de Amplify (principio XI). Se leyó de la copia local del plugin, porque el servidor MCP de
AWS no conectaba.

**Cómo se mantiene:** cada PR que use el skill agrega una fila por cada uso, con:

- la fecha;
- la tarea;
- la referencia que se consultó (archivo de `references/`);
- qué cambió gracias a eso.

| Fecha      | Tarea                                                               | Referencia                                                                                             | Qué cambió                                                                                                                                                                                                                                                                                                                                                                                                       |
| ---------- | ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-12-14 | Plan de la 001: inicio de sesión (D-09)                             | `backend-auth-signin.md`, `backend-auth-config.md`                                                     | El backend deja el doble factor como opción de cada usuario. La obligación para los funcionarios la pone la app: el servidor rechaza una sesión sin el segundo paso                                                                                                                                                                                                                                              |
| 2026-12-14 | Plan de la 001: geometría (D-06)                                    | `backend-available.md`, `backend-postgres-best-practices.md`                                           | El stack local no tiene `postgis`, y una migración que lo cree impide levantarlo. La geometría (haversine, radio, rumbo) va en el dominio, sin PostGIS                                                                                                                                                                                                                                                           |
| 2026-12-14 | Plan de la 002: revisión en el servidor (D-38)                      | `troubleshooting-runtime.md`                                                                           | El cómputo corta cada pedido a los 60 s. La revisión cabe en un pedido, y lo que no termina lo reintenta el cron en lotes de 50 s                                                                                                                                                                                                                                                                                |
| 2026-12-14 | Plan de la 001: tareas programadas (D-11)                           | `backend-available.md`                                                                                 | Amplify no tiene cron. GitHub Actions llama a `/api/cron` cada 6 horas (ADR 0009)                                                                                                                                                                                                                                                                                                                                |
| 2026-12-14 | Plan de la 001: correo (D-12)                                       | `backend-auth-signup-email.md`                                                                         | El backend solo envía los correos de inicio de sesión. Los correos de la app van por el puerto `Notificador`, con Amazon SES configurado aparte                                                                                                                                                                                                                                                                  |
| 2026-12-14 | Plan de la 001: fotos (D-08)                                        | `integration-aws.md`                                                                                   | Subida directa a S3 con un POST firmado, sin pasar por el cómputo y su límite de 6 MB por pedido                                                                                                                                                                                                                                                                                                                 |
| 2026-12-15 | Base de la 001: migraciones                                         | `backend-migrations-create.md`, `backend-local-run.md`                                                 | Los nombres de los archivos llevan una marca de tiempo de 14 dígitos (si no, `naming_error`). Se crean con `local migration create`, no con los `0000_` de `tasks.md`                                                                                                                                                                                                                                            |
| 2026-12-15 | Base de la 001: `amplify.jsonc`                                     | `backend-auth-config.md`, `backend-local-run.md`                                                       | Sin comas finales (`invalid_config`), así que el archivo quedó fuera de Prettier. `disableSignUp`: sin registro abierto                                                                                                                                                                                                                                                                                          |
| 2026-12-15 | Base de la 001: cabeceras                                           | `core-routes.md`                                                                                       | `amplify.jsonc` no tiene opción de cabeceras. La CSP, HSTS y X-Frame-Options las pone Hono, con el backend en `connect-src`                                                                                                                                                                                                                                                                                      |
| 2026-12-15 | Base de la 001: adaptador de Node                                   | `getting-started.md`                                                                                   | El servidor escucha en `HOST` y `PORT`, y `--route /api` conserva el prefijo. El adaptador corre el `build` del proyecto por su cuenta, así que se quitó el `pnpm build` previo de `deploy.build`                                                                                                                                                                                                                |
| 2026-12-15 | Prueba local                                                        | `backend-local-run.md`, `backend-local-dev-server.md`                                                  | `local run` necesita Docker y solo confía en el origen del dev server que arranca (3000). Vite lee `PORT`                                                                                                                                                                                                                                                                                                        |
| 2026-12-15 | Lint de la base                                                     | `backend-database-local.md`, `SKILL.md`                                                                | `db lint` revisa un entorno desplegado. En local se usa `local db lint`                                                                                                                                                                                                                                                                                                                                          |
| 2026-12-15 | Comando de `create`                                                 | `getting-started.md`, `core-git.md`, `pull-request-deployments.md`                                     | Sin `--git` no hay conexión con GitHub ni previews por PR. `create` no reescribe un `amplify.jsonc` que ya existe                                                                                                                                                                                                                                                                                                |
| 2026-12-15 | Plan de la cuenta                                                   | `backend-deploy.md`, `troubleshooting.md`                                                              | Ningún comando muestra el plan. El soporte del plan gratuito no abre casos técnicos                                                                                                                                                                                                                                                                                                                              |
| 2026-12-15 | Aviso de esbuild en `create`                                        | `troubleshooting-build.md`                                                                             | `allowBuilds` ya permitía esbuild: el aviso no exigía cambios                                                                                                                                                                                                                                                                                                                                                    |
| 2026-12-15 | Primer despliegue: `INTERNAL_SERVICE_ERROR`                         | `backend-troubleshooting-deploy-failures.md`, `debugging-build-runtime.md`, `troubleshooting-build.md` | El orden del log (`[auth]`, `[migrate]`, instalación) mostró que falló antes de instalar: no era esbuild. Es una falla del servicio: reintentar una vez y, si se repite, reportar                                                                                                                                                                                                                                |
| 2026-12-15 | Diagnóstico de `backend.auth`                                       | `backend-auth-config.md`, `backend-auth-signup-email.md`, `backend-remove.md`                          | `email=on` sin proveedores es válido. Se comentó solo `auth` y se dejó el bloque `backend`: un `deploy --allow-destroy` sin él borra el backend                                                                                                                                                                                                                                                                  |
| 2026-12-15 | Despliegue con `--prebuilt`                                         | `deployment-ci-cd.md`                                                                                  | `--prebuilt` sube `.amplify/`, `amplify.jsonc` y `migrations/` sin compilar en la nube. Resolvió el `INTERNAL_SERVICE_ERROR` y dio origen a `scripts/desplegar-preview.sh`                                                                                                                                                                                                                                       |
| 2026-12-15 | Aviso de `AMPLIFY_BACKEND_URL` con `--prebuilt`                     | `deployment-ci-cd.md`                                                                                  | Las variables del navegador se fijan al compilar. Como la web solo llama a `/api`, el aviso se puede ignorar                                                                                                                                                                                                                                                                                                     |
| 2026-12-15 | Comandos del bucket                                                 | `integration-aws.md`                                                                                   | Antes de conectar se comprueban el cifrado y la política de solo TLS. Amplify no crea buckets: lo hace `platform/aws/crear-bucket.sh`                                                                                                                                                                                                                                                                            |
| 2026-12-15 | CORS del bucket                                                     | `integration-aws.md`                                                                                   | La integración no configura CORS. Sin una regla, el navegador bloquea la subida directa. Se agrega POST solo desde el origen del entorno                                                                                                                                                                                                                                                                         |
| 2026-12-15 | Origen del entorno                                                  | `cli-json-output.md`                                                                                   | El origen sale de `env get --output json` (`Url`, `"-"` antes del primer despliegue), no de una plantilla                                                                                                                                                                                                                                                                                                        |
| 2026-12-15 | Integraciones                                                       | `integration-aws.md`, `integration-overview.md`                                                        | `--arn` fija Bedrock a un perfil de inferencia (ADR 0010). El `connect` sin tipo es idempotente y conecta a otro entorno. `preview` es pública, así que Bedrock genera costo                                                                                                                                                                                                                                     |
| 2026-12-15 | Plazos del bucket                                                   | `backend-environments.md`                                                                              | En el plan gratuito, un backend sin uso se pausa a los 7 días. Está en la guía de despliegue                                                                                                                                                                                                                                                                                                                     |
| 2026-12-15 | Adaptadores de AWS: datos (T028)                                    | `backend-sdk-admin.md`, `backend-auth-keys.md`, `backend-auth-data-api.md`                             | Los repositorios escriben como `service_role` con `createClient(url, { awsCredentialsProvider })`, sin clave. Contra el stack local firman con credenciales de relleno, así que las pruebas corren sin AWS. `service_role` recibe el código de PostgreSQL (`23505`), que marca la segunda captura del día                                                                                                        |
| 2026-12-15 | Adaptadores de AWS: fotos (T028)                                    | `integration-aws.md`                                                                                   | El bucket llega por `BUCKET_NAME` y `BUCKET_REGION`. La subida es un POST firmado que limita tamaño y tipo, sin pasar por el cómputo                                                                                                                                                                                                                                                                             |
| 2026-12-15 | Adaptador de Bedrock (T074)                                         | `integration-aws.md`                                                                                   | `createAmazonBedrock` con `BEDROCK_REGION` y `fromNodeProviderChain()`. `BEDROCK_MODEL_ID` solo existe con `--arn`; el adaptador lo compara con `ia.modelo_bedrock` al arrancar. AI SDK 7 usa `maxOutputTokens` e `instructions`                                                                                                                                                                                 |
| 2026-12-15 | Doble factor en `amplify.jsonc`                                     | `backend-sdk-auth.md`, `backend-auth-config.md`, `backend-auth-signin.md`                              | `plugins.twoFactor` y `plugins.passkey` con `"enabled": true`; sin ellos, las llamadas del SDK fallan. Un dispositivo de confianza (`trustDevice`) salta el paso, por eso el servidor revisa cada sesión                                                                                                                                                                                                         |
| 2026-12-15 | Validar el doble factor en local                                    | `backend-local-run.md`, `backend-sdk-auth.md`                                                          | `local run` valida `backend.auth` antes de arrancar (`invalid_auth_config` si no sirve). Arrancó, y `/auth/methods` confirmó `twoFactor` con TOTP, sin código por correo, y `passkey`. El ADR 0004 no cambia                                                                                                                                                                                                     |
| 2026-12-15 | Parámetro de fotos por día                                          | `backend-migrations-create.md`                                                                         | La migración de parámetros ya aplicada no se edita (`checksum_mismatch`): el cambio va en una migración nueva, creada con `local migration create` y generada desde el catálogo                                                                                                                                                                                                                                  |
| 2026-12-15 | Cierre del primer despliegue                                        | `backend-migrations-applied.md`, `backend-auth-config.md`                                              | La migración nueva se aplicó con `--prebuilt`, y el entorno aceptó `backend.auth` con `twoFactor` y `passkey`. Lo aplicado se relee con `migration list --env preview` y con la sección `Applied backend config` de `env get`                                                                                                                                                                                    |
| 2026-12-15 | Doble factor en `preview`                                           | `backend-auth-users.md`, `backend-auth-signin.md`                                                      | El funcionario de prueba se creó con `backend user create --email-verified` y se borró con `user delete --yes`. `sign-out` necesita un `Origin` de confianza. Con la contraseña sola no hubo sesión                                                                                                                                                                                                              |
| 2026-12-15 | Sesiones del panel (hallazgo para la 004)                           | `backend-auth-signin.md`                                                                               | La sesión dura 7 días por defecto (`backend.auth.session.expiresIn`, `session.updateAge`), y la 004 pide 12 h como máximo. El plan de la 004 fija el vencimiento en el backend, y el servidor aplica el valor de cada municipalidad y la inactividad                                                                                                                                                             |
| 2026-12-15 | Fase 2 de la 001: migraciones (T021 a T023)                         | `backend-migrations-create.md`, `backend-auth-grants-rls.md`                                           | Cada migración se creó con `local migration create` y trae sus grants, RLS y políticas. El rango del radio lo lee un trigger de `parametros_defecto`, sin literales. `local run` aplicó las 3 pendientes                                                                                                                                                                                                         |
| 2026-12-15 | Fase 2 de la 001: lint local                                        | `backend-database-local.md`                                                                            | `local db lint --level warning` solo avisa `no_api_grant` en `claves_rotativas`, `cron_llamadas` y `cron_tareas`. Es lo buscado: solo `service_role` las usa                                                                                                                                                                                                                                                     |
| 2026-12-15 | Fase 2 de la 001: baterías contra el stack local                    | `backend-sdk-admin.md`, `backend-local-run.md`                                                         | Puntos, claves y registro del cron (10 pruebas) pasaron contra `localhost:3001` con credenciales de relleno, sin AWS. La de capturas espera T043                                                                                                                                                                                                                                                                 |
| 2026-12-15 | Registro del cron (T027)                                            | `backend-auth-grants-rls.md`, `backend-available.md`                                                   | Sin `SECURITY DEFINER` ni funciones: la reserva de una tarea es un `upsert` con `ignoreDuplicates` y `select`, que solo devuelve la fila si este pedido la insertó                                                                                                                                                                                                                                               |
| 2026-12-15 | Parámetros del cron                                                 | `backend-migrations-create.md`                                                                         | `cron.intervalo_horas` y `cron.llamadas_max_ventana` van en una migración nueva generada desde el catálogo; la de parámetros ya aplicada no se toca                                                                                                                                                                                                                                                              |
| 2026-12-15 | Revisión del PR #12: secuencias                                     | `backend-auth-grants-rls.md`, `backend-migrations-create.md`                                           | En el stack local, la secuencia de `cron_llamadas` ya no daba nada a `anon` ni a `authenticated` (`local db query` sobre `pg_class.relacl`). Igual se revoca en una migración nueva, para no depender de los privilegios por defecto, y pgTAP lo verifica                                                                                                                                                        |
| 2026-12-15 | Historia 1 de la 001: tabla `capturas` (T043)                       | `backend-migrations-create.md`, `backend-auth-grants-rls.md`                                           | Migración creada con `local migration create`, con RLS y sin ningún permiso para `anon` ni `authenticated`; `service_role` solo cambia `estado` y `objeto`. `local run` la aplicó                                                                                                                                                                                                                                |
| 2026-12-15 | Historia 1 de la 001: lint de la base                               | `backend-database-local.md`, `backend-migrations-applied.md`                                           | `local db lint` pidió un índice para la clave foránea nueva de `puntos_foto`. Como la migración de capturas ya estaba aplicada en local, el índice va en una migración nueva (`indice_foto_referencia`) y no se editó la aplicada                                                                                                                                                                                |
| 2026-12-15 | Historia 1 de la 001: baterías contra el stack local                | `backend-sdk-admin.md`, `backend-local-run.md`                                                         | Las 18 pruebas de puntos, capturas, claves y cron pasaron contra `localhost:3001`, ya con la ficha pública, `enviada_desde_cola` y el vencimiento de reservas                                                                                                                                                                                                                                                    |
| 2026-12-15 | Silueta con URL firmada (T045)                                      | `integration-aws.md`                                                                                   | La lectura usa `BUCKET_NAME` y `BUCKET_REGION` con `getSignedUrl` de `@aws-sdk/s3-request-presigner`, sin pasar la foto por el cómputo                                                                                                                                                                                                                                                                           |
| 2026-12-15 | Nube y secreto del cron en `preview` (T078)                         | `core-var.md`                                                                                          | El secreto se pasa por stdin con `var set CRON_SECRET --secret -e preview`, nunca como argumento. Los valores toman efecto en el próximo despliegue. Los comandos quedaron en `platform/aws/README.md` para Marco                                                                                                                                                                                                |
| 2026-12-15 | 502 en `preview`: bundle ESM del servidor                           | `debugging.md`, `getting-started.md`                                                                   | El registro de runtime mostró `Dynamic require of "node:https" is not supported` al cargar `server/dist/main.js`. El build agrega un `require` con `createRequire` en el encabezado, y el CI arranca el bundle y pide `/api/salud` (ADR 0004)                                                                                                                                                                    |
| 2026-12-18 | Fallback SPA y `--prebuilt` `linux/arm64` en `preview`              | `core-routes.md`, `backend-endpoint.md`, `deployment-deploy.md`, `deployment-ci-cd.md`                 | Se confirmó la forma JSON de `aws amplifygen3 backend info --output json` (`BackendUrl`, `PublishableKey`) y la regla de fallback SPA (sin afectar rutas `/api`, `/health` ni archivos con extensión). El script exporta esas variables antes de compilar y copia `index.html` a `.amplify/compute/default/static/index.html`                                                                                    |
| 2026-12-18 | 005 Fase 8: reinicio de la demostración (migración nueva)           | `backend-migrations-create.md`                                                                         | La migración `20261219003000_propuestas_reinicio_demo.sql` sigue la marca de tiempo de 14 dígitos que ya exigió la 001 (D-09 de migraciones). No se abrió ninguna otra referencia del skill en este lote: el resto del trabajo fue de dominio, rutas y pruebas                                                                                                                                                   |
| 2026-12-19 | 006 Fase 9: reinicio de la demostración con casos (migración nueva) | `backend-migrations-create.md`                                                                         | La migración `20261219004800_casos_reinicio_demo.sql` lleva marca de 14 dígitos fija (D-91) y no edita la anterior (regla 3). Por la regla 11, `create or replace function` pierde lo que no repita: se conservó `set search_path = ''` de la versión de la 005 y se volvió a dar `execute` solo a `service_role`. Los cupos diarios no se tocan: no tienen municipalidad, y los borra el cron                   |
| 2026-12-19 | 007 Fase 7: marco insertable y vista previa en redes (D-101, D-103) | `core-routes.md`                                                                                       | `amplify.jsonc` no tiene opción de cabeceras: la CSP del marco (`frame-ancestors *`) y los `og:*` los pone Hono en `conFallbackSpa`, no el hosting. `insertar.js` e `insertar.css` salen como archivos estáticos con las cabeceras por defecto; al ser un script clásico no necesitan CORS ni CSP propia. Queda por comprobar en el preview que `/insertar/obras/{cui}` llegue al servidor y no a `spa_fallback` |
| 2026-12-19 | 008 V-1: rol de la API sin `SECURITY DEFINER` (D-113)               | `backend-auth-keys.md`, `backend-database-cloud.md`, `backend-database-orm.md`                         | La Data API solo tiene `anon`, `authenticated` y `service_role`, y `amplify_admin` no puede crear roles ni hacer `set local role`. La API entra como `anon` y llama a funciones `SECURITY INVOKER` que reciben la clave en claro y fijan `obravecina.clave_hash`; se quitó `db-js` y `pg` de `adapters-aws`                                                                                                      |
| 2026-12-19 | 008 Polish: tareas programadas y prueba de humo (D-111, T105)       | `backend-available.md`                                                                                 | Sin cron propio: los reintentos y `resumen.semanal` salen por la corrida de `/api/cron` del workflow. El humo del servidor compilado ahora pide también `/api/v1/openapi.json` y el resumen por CUI                                                                                                                                                                                                              |
| 2026-12-19 | 009 V-2: claims del JWT y segundo factor (D-133)                    | `backend-auth-keys.md`, `backend-auth-signin.md`                                                       | El `access_token` del backend no lleva `aal`, `amr` ni `sid`, ni siquiera tras el TOTP. `IdentidadAmplify.sesion()` usa `user.twoFactorEnabled` de la sesión válida; activar el factor revoca las demás sesiones, y las llamadas mandan solo la cookie (sin `x-amplifygen3-session`) y `Origin`. La base no ve el factor: comprueba `factor_confirmado_en`                                                       |
| 2026-12-19 | 009 V-3: permisos por columna de `valores_parametro` (D-138)        | `backend-database-cloud.md`, `backend-postgres-best-practices.md`                                      | `anon` lee solo las columnas de valor con `grant select (…)`; un `select=*` como `anon` se rechaza entero (`42501`), no se filtra. El `upsert` de 005 pedía `update` sobre las columnas de la clave, y la migración `…7400` lo da. No hizo falta la vista pública (plan B)                                                                                                                                       |
| 2026-12-19 | 009 `db lint` de las migraciones 7000 a 7600                        | `backend-database-local.md`                                                                            | `local db lint`: 39 avisos contra una línea base de 41, ninguno nuevo de la 009. Un aviso propio (`valores_pais_clave_fkey`) se quitó con un índice en la migración generada                                                                                                                                                                                                                                     |
| 2026-12-20 | 009 migraciones aditivas (`…7500` a `…7700`)                        | `backend-migrations-create.md`                                                                         | Una migración aplicada no se edita: `create or replace function` pierde lo que no repita, y el borrado de capturas por plazo (`…7700`) se agregó como migración nueva (`delete` para `service_role`, FK `on delete set null`, `validar_respuesta`) en vez de tocar `…6600`                                                                                                                                       |
| 2026-12-20 | 010 T038: `listar` de la página pública en `adapters-aws`           | `backend-auth-data-api.md`, `backend-auth-grants-rls.md`                                               | El Data API devuelve como máximo 1 000 filas y filtra con sintaxis PostgREST, así que `listar` pagina con `order=cui.asc` + cursor `cui=gt.<último>` + `limit`, con el mismo cliente `service_role` que `leer` y el filtro `obras!inner(estado)` en `activa`/`terminada`. No pide `sucia` ni `sucia_desde` y no hace falta ninguna migración, grant, política ni `SECURITY DEFINER`                              |
| 2026-12-21 | 014: cabeceras del HTML de la SPA (D-194, D-196)                    | `core-routes.md`                                                                                       | Un sitio estático sin Next.js, Nuxt, Astro ni SvelteKit no puede fijar cabeceras y `amplify.jsonc` no tiene opción para ellas. La política va en tres capas: cabeceras de Hono en `conFallbackSpa` (rutas de la SPA que llegan al cómputo por el parche del manifiesto), meta CSP en `dist/index.html` y cabeceras del service worker                                                                            |
| 2026-12-21 | 014: origen del bucket para la CSP en el despliegue (D-195)         | `integration-overview.md`, `integration-aws.md`, `core-var.md`, `cli-json-output.md`                   | `BUCKET_NAME` y `BUCKET_REGION` son solo del servidor, así que el build recibe `OBRAVECINA_CSP_ORIGENES`. `var list --all` lista las variables que aporta la integración como líneas `KEY=VALUE`; la forma JSON de `integration get` no está documentada, así que `scripts/desplegar-preview.sh` lee `var list --all -e preview` y se detiene si no hay bucket                                                   |
| 2026-12-21 | 014: sin COEP en producción (D-199)                                 | `core-routes.md`                                                                                       | Como `amplify.jsonc` no fija cabeceras, los scripts de los workers salen del CDN sin COEP; con COEP en el documento Chrome no los carga. Producción deja COEP fuera y el service worker deja de interceptar otros orígenes                                                                                                                                                                                       |
| 2026-12-23 | 015-a Orden de migraciones                                          | `backend-migrations-applied.md`                                                                        | La migración nueva se ordena después de casos (016-B) para evitar que la rechace un entorno que ya aplicó esa versión.                                                                                                                                                                                                                                                                                           |
| 2026-12-23 | 015-a Lectura y actualización de mapas                              | `backend-auth-data-api.md`                                                                             | Se paginan las áreas por id y se verifica la fila devuelta por cada cambio de versión.                                                                                                                                                                                                                                                                                                                           |

### Diferencias entre el skill y el CLI

Lo que el CLI hizo distinto de lo que dice el skill, en la versión que usamos (AWS CLI 2.44.0):

- **`integration get` no acepta `--app`**, aunque `integration connect` sí. Las integraciones son
  de la cuenta y la región, no de la app.
- **`local run` no le pasó `--port` a Vite.** El skill dice que Vite recibe `--port` y
  `--strictPort`, también detrás de un envoltorio. Con nuestro `dev` (`pnpm --parallel` sobre los
  paquetes), el CLI solo pasó `PORT=3000` por variable de entorno ("Passing PORT=3000 to your dev
  script"). Por eso `vite.config.ts` lee `PORT`.
- **`create` avisó de esbuild aunque ya estaba permitido** en `allowBuilds`. El skill dice que
  `create` nombra los paquetes que el build necesita, pero no aclara que avisa aunque ya estén
  permitidos.
- **El skill recomienda `npx @aws-amplifygen3/adapter-nodejs` en `deploy.build`.** En un
  monorepo con pnpm, `npx` descarga la última versión, fuera del lockfile y del override de
  `tar`. Usamos `pnpm exec adapter-nodejs` con el adaptador como dependencia de la raíz.
- **El build en la nube falló tres veces seguidas con `INTERNAL_SERVICE_ERROR`**, antes de la
  instalación. El skill lo describe como una falla puntual del servicio; con `--prebuilt` no se
  repitió.
- **La sesión guarda la IP y el navegador del usuario** (`ipAddress` y `userAgent`), y el skill no
  lo dice. En una app con datos personales importa: hay que informarlo en la política de
  privacidad y decidir cuándo se borran (004 FR-033 a FR-035).
- **El skill no avisa de los `require` dinámicos en un bundle ESM.** Para el adaptador de
  Node.js solo pide un servidor que escuche en `HOST` y `PORT` al cargar. Un bundle ESM de
  esbuild con dependencias CommonJS (los SDK de AWS) se cae al cargar, y el sitio entero responde 502. Se arregla con un `require` creado por `createRequire` (ADR 0004).
- **`local migration apply` avisa `no_api_grant` en las tablas solo de `service_role`** y sugiere
  dar permisos a `authenticated`. El skill dice que cada tabla lleva sus grants, pero no menciona
  tablas que la Data API no debe ver: aquí el aviso es esperado y seguirlo sería un error.

## 2026-12-14: Node 24 con fnm

- **fnm 1.39.0**, instalado sin sudo con su script oficial (`https://fnm.vercel.app/install`) y
  las opciones `--skip-shell --force-no-brew`. El binario quedó en
  `~/Library/Application Support/fnm/`.
- **Node v24.24.0** (x64), con `fnm install 24` y `fnm default 24`. Viene con npm 11.21.3.
- En `~/.bash_profile` se agregó el bloque de fnm al final, después de nvm, para que gane fnm.
  Antes se guardó una copia en `~/.bash_profile.bak-fnm`. nvm (Node 22) sigue instalado.
- **Incidente con Homebrew.** Sin opciones, en macOS el script de fnm instala fnm con Homebrew,
  y Homebrew empezó a compilar LLVM desde el código fuente (macOS 12 no tiene binarios
  precompilados). Se detuvo a los 5 minutos, antes de instalar fnm, pero alcanzó a dejar en el
  Cellar de Homebrew `libssh2`, `llhttp`, `libgit2` y `ninja` (ver "Pendiente").

## 2026-12-14: preparación del repositorio en local

Todo se hizo en local: sin cuentas, sin credenciales de AWS, sin sudo ni Homebrew y sin push.

### Herramientas

| Herramienta | Versión                  | Notas                                            |
| ----------- | ------------------------ | ------------------------------------------------ |
| node        | v24.24.0                 | Con fnm 1.39.0, sin Homebrew (`--force-no-brew`) |
| pnpm        | 12.29.0                  | Con `corepack enable` sobre Node 24              |
| aws         | aws-cli/2.44.0           | Ya estaba instalada                              |
| gh          | 2.107.0                  |                                                  |
| claude      | 2.1.347 (Claude Code)    |                                                  |
| specify     | 1.5.1.dev0               | `uv tool install specify-cli` (uv 0.10.12)       |
| git         | 2.37.1 (Apple Git-137.1) | Ver "Problemas del entorno"                      |
| TypeScript  | 6.0.3                    | Fijado con el catálogo de pnpm; ver "Decisiones" |

Dependencias principales: React 19.3, Vite 8.4, vite-plugin-pwa 2.0, Hono 5.0, Vitest 5.1,
ESLint 10.17, typescript-eslint 8.75, Prettier 3.10, i18next 27, react-i18next 18.

### Hecho

1. **Spec Kit.** `specify init . --integration claude` crea los skills en `.claude/skills/` y las
   plantillas en `.specify/`. `specify check` termina con "Specify CLI is ready to use!".
2. **Constitución** v1.0.0 en `.specify/memory/constitution.md`, escrita siguiendo el skill
   `speckit-constitution`: plantilla resuelta con `resolve-template.sh`, sin hooks de extensión,
   12 principios más restricciones técnicas, flujo y gobierno. El reporte de impacto (comentario
   HTML) no se dejó en el archivo porque el skill pide quitarlo antes del commit.
3. **Esqueleto** con pnpm workspaces, TypeScript estricto (`strict`, `noUncheckedIndexedAccess`,
   `exactOptionalPropertyTypes`), ESLint (flat config), Prettier y Vitest:
   - `packages/domain`: regla de 10 opiniones mínimas y clave de una opinión por persona, punto
     y semana (principio V), con pruebas.
   - `packages/ports`: `AlmacenFotos`, `ProveedorIA`, `RepositorioOpiniones`.
   - `packages/edge-blur`: `puedeSubirse()` bloquea la subida si el difuminado falla
     (principio I), con pruebas.
   - `packages/adapters-local`: adaptadores en memoria, con pruebas. `adapters-aws` y
     `adapters-gcp` están vacíos.
   - `server`: Hono con `/salud` y cabeceras de seguridad, con pruebas.
   - `apps/web`: PWA con React y Vite (`vite build` genera el service worker).
   - ESLint bloquea los SDK de nube fuera de `packages/adapters-*` (principio VI).
   - LICENSE (texto oficial de Apache-2.0), SECURITY.md, `.github/CODEOWNERS` (`@mbejar`),
     plantilla de PR, README y READMEs de carpetas.
4. **CI**: un solo workflow, `.github/workflows/ci.yml`, con tres jobs: lint, tipos y pruebas;
   gitleaks; y revisión de dependencias (solo en PRs). Las acciones van fijadas por SHA.
5. **`.claude/settings.json`**: habilita `aws-core` y define qué comandos se permiten y cuáles
   se niegan (despliegues, promociones, `aws iam`, push a `main`, `rm -rf`, `sudo`, `brew`).
6. **Plugin aws-core** instalado con alcance de proyecto.
7. **`scripts/agentes.sh`**: toma una tarea de un `tasks.md`, crea la rama `agente/<id>-<tema>`,
   corre `claude -p --max-turns 40` con herramientas limitadas y pruebas primero, verifica, sube
   solo esa rama y abre el PR (como borrador si fallan las verificaciones). Se verificó la
   sintaxis con `bash -n` y se probó cómo lee las tareas. Todavía no se corrió de punta a punta.
8. **ADRs** 0001, 0002, 0003 y 0006 en `docs/adr/`.
9. `pnpm install`, `pnpm lint`, `pnpm typecheck` y `pnpm test` pasan. Primer commit en `main`.

### Decisiones

- **TypeScript 6.0 en lugar de 7.0.** La 7.0.2 es la última, pero typescript-eslint 8.75 exige
  `typescript >=4.8.4 <6.1.0`. Se fijó `~6.0.3` en el `catalog` de `pnpm-workspace.yaml`.
  Hay que subir cuando typescript-eslint soporte la 7.
- **gitleaks con el binario y no con `gitleaks/gitleaks-action`.** La acción tiene una licencia
  propietaria y pide una clave (`GITLEAKS_LICENSE`) si el repositorio pertenece a una
  organización. El binario es MIT y se verifica con su checksum SHA-256.
- **Revisión de dependencias**: rechaza vulnerabilidades moderadas o peores y licencias GPL-3.0
  y AGPL-3.0.
- `allowBuilds: esbuild: true` en `pnpm-workspace.yaml`: Vite necesita el binario de esbuild.

### Problemas del entorno

- El primer git del PATH es la versión 2.8.1 (de 2016); el de Apple, que es la 2.37.1, queda
  detrás. La 2.8.1 no soporta `git init -b` y hace fallar `claude plugin install` sin un error
  claro. En la sesión de trabajo se usó el git de Apple con un PATH temporal.
- `pnpm` también existe en el Node 22 de nvm. En una terminal nueva gana el de Node 24 porque
  fnm se carga después de nvm en `~/.bash_profile`.
- `--max-turns` no aparece en `claude --help` (es una opción oculta del modo `-p`), aunque el
  CLI la acepta.

## 2026-12-14: app bilingüe, primera versión

- Constitución 2.0.0: el principio IX pasó de "solo español" a "español por defecto e inglés
  completo". La sección del 2026-12-14 "un solo repositorio" lo reemplaza por la regla actual.
- i18next y react-i18next en `apps/web`, catálogos `es.ts` y `en.ts` tipados, selector ES/EN
  visible, `<html lang>` y título sincronizados, y la elección guardada en `localStorage`.
- Regla local de ESLint `obravecina/sin-textos-fijos` (`tools/eslint/sin-textos-fijos.js`),
  con pruebas. `eslint-plugin-i18next` 6.1.5 se probó y se descartó: con ESLint 10 no reporta
  nada.
- README en inglés con el subtítulo "ObraVecina — neighbors keep public works on track, one
  photo at a time". El resto de la documentación sigue en español.
- ADR 0007 (`docs/adr/0007-idiomas.md`).

## 2026-12-14: identidad de git y organización

- `user.name` y `user.email` configurados solo en este repositorio (`git config --local`), con
  la dirección noreply de GitHub de `@mbejar`. Los commits anteriores se reescribieron con esa
  identidad antes del primer push.
- La organización de GitHub es `obravecina`.

## 2026-12-14: Agent Toolkit for AWS

Se siguió `setup-instructions/setup.md` del repositorio `aws/agent-toolkit-for-aws`. No se
crearon recursos en AWS ni se desplegó nada.

- Datos usados: **nueva experiencia de AWS** (registro con correo), así que se usaron las reglas
  `aws-starter-rules.md`. Región del proyecto: **us-east-2**. Perfil: **obravecina**.
- La AWS CLI 2.44.0 ya estaba instalada y no se reinstaló. No se tocó ningún archivo rc del
  shell.

### Pasos

1. `aws configure set region us-east-2 --profile obravecina`.
2. `aws login --region us-east-2 --profile obravecina`. El mantenedor completó el inicio de
   sesión en el navegador. No se usaron claves de acceso.
3. `aws sts get-caller-identity --profile obravecina` confirmó la sesión, con el rol
   `AccountFullAccessRole`.
4. `aws configure agent-toolkit --yes --region us-east-1 --profile obravecina`. El Toolkit solo
   existe en us-east-1. Esto hizo lo siguiente:
   - Instaló 28 skills globales en `~/.claude/skills` (Claude Code) y 28 en `~/.agents/skills/`
     (Codex, Gemini CLI y otros).
   - Configuró el servidor MCP `aws-mcp` en `~/.claude.json` y en `~/.gemini/settings.json`.
     En Codex no lo configuró porque `codex` no está en el PATH.
   - Activó la actualización automática de skills con hooks `SessionStart` en
     `~/.claude/settings.json`, `~/.gemini/settings.json` y `~/.codex/hooks.json`. Para el de
     Codex hay que abrir Codex y aceptarlo con `/hooks`.
5. Se agregó `"env": { "AWS_MCP_PROXY_PROFILES": "obravecina" }` a la entrada `aws-mcp` de
   `~/.claude.json` y de `~/.gemini/settings.json`. No había ninguna entrada `aws-mcp` previa.
6. `aws agent-toolkit list-available-skills --region us-east-1 --profile obravecina` devolvió
   137 skills disponibles.
7. Las reglas de `rules/aws-starter-rules.md` se guardaron en `CLAUDE.md`, entre los marcadores
   `<!-- BEGIN AWS Agent Toolkit rules -->` y `<!-- END AWS Agent Toolkit rules -->`.

### Salida de `aws agent-toolkit list-installed-skills --region us-east-1 --profile obravecina`

28 skills para Claude Code y las mismas 28 para el grupo Universal (Codex, Devin, Gemini CLI,
OpenCode, Windsurf). Las rutas se muestran relativas a `~/`.

<details>
<summary>Salida completa (JSON)</summary>

```json
{
  "skills": [
    {
      "agent": "Universal (Codex, Devin, Gemini CLI, OpenCode, Windsurf)",
      "name": "amazon-bedrock",
      "path": "~/.agents/skills/amazon-bedrock/SKILL.md"
    },
    {
      "agent": "Universal (Codex, Devin, Gemini CLI, OpenCode, Windsurf)",
      "name": "aws-ai-ml",
      "path": "~/.agents/skills/aws-ai-ml/SKILL.md"
    },
    {
      "agent": "Universal (Codex, Devin, Gemini CLI, OpenCode, Windsurf)",
      "name": "aws-amplify",
      "path": "~/.agents/skills/aws-amplify/SKILL.md"
    },
    {
      "agent": "Universal (Codex, Devin, Gemini CLI, OpenCode, Windsurf)",
      "name": "aws-app-monetization",
      "path": "~/.agents/skills/aws-app-monetization/SKILL.md"
    },
    {
      "agent": "Universal (Codex, Devin, Gemini CLI, OpenCode, Windsurf)",
      "name": "aws-auth",
      "path": "~/.agents/skills/aws-auth/SKILL.md"
    },
    {
      "agent": "Universal (Codex, Devin, Gemini CLI, OpenCode, Windsurf)",
      "name": "aws-billing-and-cost-management",
      "path": "~/.agents/skills/aws-billing-and-cost-management/SKILL.md"
    },
    {
      "agent": "Universal (Codex, Devin, Gemini CLI, OpenCode, Windsurf)",
      "name": "aws-cdk-blocks",
      "path": "~/.agents/skills/aws-cdk-blocks/SKILL.md"
    },
    {
      "agent": "Universal (Codex, Devin, Gemini CLI, OpenCode, Windsurf)",
      "name": "aws-cdk",
      "path": "~/.agents/skills/aws-cdk/SKILL.md"
    },
    {
      "agent": "Universal (Codex, Devin, Gemini CLI, OpenCode, Windsurf)",
      "name": "aws-cloudformation",
      "path": "~/.agents/skills/aws-cloudformation/SKILL.md"
    },
    {
      "agent": "Universal (Codex, Devin, Gemini CLI, OpenCode, Windsurf)",
      "name": "aws-compute",
      "path": "~/.agents/skills/aws-compute/SKILL.md"
    },
    {
      "agent": "Universal (Codex, Devin, Gemini CLI, OpenCode, Windsurf)",
      "name": "aws-containers",
      "path": "~/.agents/skills/aws-containers/SKILL.md"
    },
    {
      "agent": "Universal (Codex, Devin, Gemini CLI, OpenCode, Windsurf)",
      "name": "aws-database",
      "path": "~/.agents/skills/aws-database/SKILL.md"
    },
    {
      "agent": "Universal (Codex, Devin, Gemini CLI, OpenCode, Windsurf)",
      "name": "aws-deployment",
      "path": "~/.agents/skills/aws-deployment/SKILL.md"
    },
    {
      "agent": "Universal (Codex, Devin, Gemini CLI, OpenCode, Windsurf)",
      "name": "aws-iam",
      "path": "~/.agents/skills/aws-iam/SKILL.md"
    },
    {
      "agent": "Universal (Codex, Devin, Gemini CLI, OpenCode, Windsurf)",
      "name": "aws-investigation",
      "path": "~/.agents/skills/aws-investigation/SKILL.md"
    },
    {
      "agent": "Universal (Codex, Devin, Gemini CLI, OpenCode, Windsurf)",
      "name": "aws-messaging-and-streaming",
      "path": "~/.agents/skills/aws-messaging-and-streaming/SKILL.md"
    },
    {
      "agent": "Universal (Codex, Devin, Gemini CLI, OpenCode, Windsurf)",
      "name": "aws-networking",
      "path": "~/.agents/skills/aws-networking/SKILL.md"
    },
    {
      "agent": "Universal (Codex, Devin, Gemini CLI, OpenCode, Windsurf)",
      "name": "aws-observability",
      "path": "~/.agents/skills/aws-observability/SKILL.md"
    },
    {
      "agent": "Universal (Codex, Devin, Gemini CLI, OpenCode, Windsurf)",
      "name": "aws-sdk-js-v3-usage",
      "path": "~/.agents/skills/aws-sdk-js-v3-usage/SKILL.md"
    },
    {
      "agent": "Universal (Codex, Devin, Gemini CLI, OpenCode, Windsurf)",
      "name": "aws-sdk-python-usage",
      "path": "~/.agents/skills/aws-sdk-python-usage/SKILL.md"
    },
    {
      "agent": "Universal (Codex, Devin, Gemini CLI, OpenCode, Windsurf)",
      "name": "aws-sdk-swift-usage",
      "path": "~/.agents/skills/aws-sdk-swift-usage/SKILL.md"
    },
    {
      "agent": "Universal (Codex, Devin, Gemini CLI, OpenCode, Windsurf)",
      "name": "aws-security",
      "path": "~/.agents/skills/aws-security/SKILL.md"
    },
    {
      "agent": "Universal (Codex, Devin, Gemini CLI, OpenCode, Windsurf)",
      "name": "aws-serverless",
      "path": "~/.agents/skills/aws-serverless/SKILL.md"
    },
    {
      "agent": "Universal (Codex, Devin, Gemini CLI, OpenCode, Windsurf)",
      "name": "aws-storage",
      "path": "~/.agents/skills/aws-storage/SKILL.md"
    },
    {
      "agent": "Universal (Codex, Devin, Gemini CLI, OpenCode, Windsurf)",
      "name": "aws-well-architected-review",
      "path": "~/.agents/skills/aws-well-architected-review/SKILL.md"
    },
    {
      "agent": "Universal (Codex, Devin, Gemini CLI, OpenCode, Windsurf)",
      "name": "launch-with-aws",
      "path": "~/.agents/skills/launch-with-aws/SKILL.md"
    },
    {
      "agent": "Universal (Codex, Devin, Gemini CLI, OpenCode, Windsurf)",
      "name": "ocr-document-processing-skill",
      "path": "~/.agents/skills/ocr-document-processing-skill/SKILL.md"
    },
    {
      "agent": "Universal (Codex, Devin, Gemini CLI, OpenCode, Windsurf)",
      "name": "signing-in-to-aws",
      "path": "~/.agents/skills/signing-in-to-aws/SKILL.md"
    },
    {
      "agent": "Claude Code",
      "name": "amazon-bedrock",
      "path": "~/.claude/skills/amazon-bedrock/SKILL.md"
    },
    { "agent": "Claude Code", "name": "aws-ai-ml", "path": "~/.claude/skills/aws-ai-ml/SKILL.md" },
    {
      "agent": "Claude Code",
      "name": "aws-amplify",
      "path": "~/.claude/skills/aws-amplify/SKILL.md"
    },
    {
      "agent": "Claude Code",
      "name": "aws-app-monetization",
      "path": "~/.claude/skills/aws-app-monetization/SKILL.md"
    },
    { "agent": "Claude Code", "name": "aws-auth", "path": "~/.claude/skills/aws-auth/SKILL.md" },
    {
      "agent": "Claude Code",
      "name": "aws-billing-and-cost-management",
      "path": "~/.claude/skills/aws-billing-and-cost-management/SKILL.md"
    },
    {
      "agent": "Claude Code",
      "name": "aws-cdk-blocks",
      "path": "~/.claude/skills/aws-cdk-blocks/SKILL.md"
    },
    { "agent": "Claude Code", "name": "aws-cdk", "path": "~/.claude/skills/aws-cdk/SKILL.md" },
    {
      "agent": "Claude Code",
      "name": "aws-cloudformation",
      "path": "~/.claude/skills/aws-cloudformation/SKILL.md"
    },
    {
      "agent": "Claude Code",
      "name": "aws-compute",
      "path": "~/.claude/skills/aws-compute/SKILL.md"
    },
    {
      "agent": "Claude Code",
      "name": "aws-containers",
      "path": "~/.claude/skills/aws-containers/SKILL.md"
    },
    {
      "agent": "Claude Code",
      "name": "aws-database",
      "path": "~/.claude/skills/aws-database/SKILL.md"
    },
    {
      "agent": "Claude Code",
      "name": "aws-deployment",
      "path": "~/.claude/skills/aws-deployment/SKILL.md"
    },
    { "agent": "Claude Code", "name": "aws-iam", "path": "~/.claude/skills/aws-iam/SKILL.md" },
    {
      "agent": "Claude Code",
      "name": "aws-investigation",
      "path": "~/.claude/skills/aws-investigation/SKILL.md"
    },
    {
      "agent": "Claude Code",
      "name": "aws-messaging-and-streaming",
      "path": "~/.claude/skills/aws-messaging-and-streaming/SKILL.md"
    },
    {
      "agent": "Claude Code",
      "name": "aws-networking",
      "path": "~/.claude/skills/aws-networking/SKILL.md"
    },
    {
      "agent": "Claude Code",
      "name": "aws-observability",
      "path": "~/.claude/skills/aws-observability/SKILL.md"
    },
    {
      "agent": "Claude Code",
      "name": "aws-sdk-js-v3-usage",
      "path": "~/.claude/skills/aws-sdk-js-v3-usage/SKILL.md"
    },
    {
      "agent": "Claude Code",
      "name": "aws-sdk-python-usage",
      "path": "~/.claude/skills/aws-sdk-python-usage/SKILL.md"
    },
    {
      "agent": "Claude Code",
      "name": "aws-sdk-swift-usage",
      "path": "~/.claude/skills/aws-sdk-swift-usage/SKILL.md"
    },
    {
      "agent": "Claude Code",
      "name": "aws-security",
      "path": "~/.claude/skills/aws-security/SKILL.md"
    },
    {
      "agent": "Claude Code",
      "name": "aws-serverless",
      "path": "~/.claude/skills/aws-serverless/SKILL.md"
    },
    {
      "agent": "Claude Code",
      "name": "aws-storage",
      "path": "~/.claude/skills/aws-storage/SKILL.md"
    },
    {
      "agent": "Claude Code",
      "name": "aws-well-architected-review",
      "path": "~/.claude/skills/aws-well-architected-review/SKILL.md"
    },
    {
      "agent": "Claude Code",
      "name": "launch-with-aws",
      "path": "~/.claude/skills/launch-with-aws/SKILL.md"
    },
    {
      "agent": "Claude Code",
      "name": "ocr-document-processing-skill",
      "path": "~/.claude/skills/ocr-document-processing-skill/SKILL.md"
    },
    {
      "agent": "Claude Code",
      "name": "signing-in-to-aws",
      "path": "~/.claude/skills/signing-in-to-aws/SKILL.md"
    }
  ]
}
```

</details>

## 2026-12-14: repositorio público

- **El repositorio es público desde hoy:** <https://github.com/obravecina/obravecina>, en la
  organización `obravecina`. La rama por defecto es `main`.
- Revisión antes del primer push:
  - La búsqueda de términos prohibidos con `git grep` (nombres de terceros que no deben
    aparecer, rutas locales y correos personales) no encontró nada, ni en el árbol actual ni en
    ningún commit del historial.
  - `git log --format='%an <%ae>'`: todos los commits usan la dirección noreply de GitHub de
    `@mbejar`, tanto en el autor como en el committer.
  - Una búsqueda manual de patrones de secretos (claves de AWS, GitHub, Slack y Google, llaves
    privadas, contraseñas) y de archivos sensibles (`.env`, `.pem`, credenciales) en todo el
    historial no encontró nada.
- Primer CI en `main`: pasó. Gitleaks revisó todo el historial sin hallazgos.
- **Ruleset "Proteger main"** (activo, sobre la rama por defecto):
  - exige pull request, con 0 aprobaciones (hay un solo desarrollador);
  - exige que pasen los checks `Lint, tipos y pruebas`, `Gitleaks` y
    `Revisión de dependencias`;
  - bloquea el force push y el borrado de la rama;
  - no tiene excepciones: el admin también entra por PR, y como admin puede editar el ruleset.
- `@mbejar` es admin de la organización y del repositorio.
- Se subieron `main` (3 commits) y la rama `docs/repo-publico` (PR #1).
- En el PR #1, la revisión de dependencias falla con `Forbidden`: la organización tiene apagado
  el grafo de dependencias para los repositorios nuevos (ver "Pendiente").

## 2026-12-14: un solo repositorio, idioma según el navegador y limpieza del build log

### Un solo repositorio

- Todo el repositorio, incluida la carpeta `.git`, se movió a la carpeta de trabajo que ya
  tenía `CLAUDE.md` y el build log del Agent Toolkit, y se borró la ubicación anterior.
- `CLAUDE.md` combina las reglas del proyecto, la preferencia `help_level` y el bloque de
  reglas de AWS, que quedó sin cambios entre sus marcadores. `CLAUDE.md` está en
  `.prettierignore` para que Prettier no reformatee ese bloque.
- Los dos build logs quedaron en este archivo, en orden cronológico. Se quitaron las rutas
  absolutas, la salida de plugins sincronizados y los datos personales.
- El plugin `aws-core` estaba registrado con la ruta anterior y no cargaba ("failed to load").
  Se reinstaló con `claude plugin install aws-core@claude-plugins-official --scope project`.

Salida de `claude plugin list` dentro del repositorio (solo los plugins del proyecto):

```text
Installed plugins:

  ❯ aws-core@claude-plugins-official
    Version: 1.4.0
    Scope: project
    Status: ✔ enabled
```

### help_level

- **MEDIUM**, guardado en `CLAUDE.md`, fuera del bloque de reglas de AWS para que una
  actualización del Toolkit no lo borre.

### Idioma según el navegador

- **Constitución 3.0.0.** El principio IX ahora dice: "Bilingüe, claro y accesible. Español e
  inglés completos; el idioma sigue al navegador (español si está en español, inglés en
  cualquier otro caso), con selector ES/EN visible. Ningún texto fijo en el código: todo pasa
  por el catálogo de mensajes es/en. Textos sencillos, meta WCAG 2.2 AA, y funciona en un
  Android de gama media con datos móviles." Es MAJOR porque redefine un principio.
- `detectarIdioma()` sigue este orden: `?lang=es|en` en la URL, después la elección guardada con
  el selector, y por último el idioma principal del navegador (español si es `es-*`, inglés en
  cualquier otro caso). Al cambiar de idioma, `?lang=` se actualiza en la URL con
  `history.replaceState`.
- ADR 0007 y README actualizados.
- `pnpm lint`, `pnpm typecheck` y `pnpm test` pasan: 8 archivos, 31 pruebas.

### Hooks del Agent Toolkit

- Los hooks de actualización automática de skills se quedan como están, por decisión del
  mantenedor.

## 2026-12-15: base de la 001 y prueba local de Amplify Gen 3

Rama `feat/001-base`. Todo en local: no se creó ningún recurso en AWS ni se desplegó nada.
Los detalles y el comando de `create` están en el
[ADR 0004](adr/0004-primer-despliegue-amplify.md).

- **Fase 1 de la 001** (T001 a T009):
  - `amplify.jsonc`, con registro abierto apagado;
  - build del servidor con esbuild y el adaptador de Node;
  - `migrations/README.md`;
  - Playwright con cámara y ubicación falsas;
  - `platform/docker/compose.yaml` y `pnpm test:db` con pgTAP, también en el CI;
  - el cron de GitHub Actions.
  - T006 queda a medias: MinIO ya no publica imágenes de Docker.
- **Fase 2, lo mínimo:**
  - T068 y T069: catálogo de parámetros, su generador de SQL y la migración `parametros`;
  - T020: `municipalidades` y `obras`, con RLS;
  - T024: `/api/salud`, cabeceras de seguridad y errores RFC 9457.
  - Las pruebas se escribieron primero y fallaron antes de implementar.
- **Prueba local:**
  - `aws amplifygen3 local run` aplicó las 2 migraciones;
  - `/api/salud` responde 200;
  - `aws amplifygen3 local db lint` no encontró nada.
  - El `db lint` de la nube necesita un entorno desplegado.
- **Hallazgos:**
  - las migraciones deben llamarse `<marca de tiempo>_<descripción>.sql`;
  - `create` no tiene opción de plan y no reescribe un `amplify.jsonc` que ya existe;
  - sin `--git` no hay previews por PR;
  - `local run` pasa `PORT=3000` y Vite ahora lo respeta;
  - el CLI rechaza las comas finales que agrega Prettier.
- `pnpm lint`, `pnpm typecheck` y `pnpm test` pasan (153 pruebas). `pnpm test:db` pasa
  (47 pruebas).

## 2026-12-15: primer despliegue a `preview`

- La app se creó sin GitHub. El primer despliegue a `preview` aplicó las 2 migraciones y falló
  con `INTERNAL_SERVICE_ERROR`, antes de la instalación.
- No viene de esbuild: `allowBuilds` ya lo permitía y el log no llega a `pnpm install`. Según el
  skill, es una falla del servicio: se reintenta una vez. El detalle está en el ADR 0004.

## 2026-12-15: segundo intento y prueba sin `backend.auth`

- El reintento a `preview` falló igual, con `INTERNAL_SERVICE_ERROR`, a los 10 s y sin
  build.
- Según el skill, la configuración de auth es válida: `email=on` usa el remitente compartido de
  la plataforma y no necesita proveedores. Aun así, el bloque `auth` queda comentado para aislar
  el fallo. Hay que restaurarlo antes de unir a `main` (ADR 0004).

## 2026-12-15: causa aislada y despliegue con `--prebuilt`

- El build en la nube de Amplify falla con `INTERNAL_SERVICE_ERROR`: 3 intentos, uno de ellos sin
  `backend.auth`. Compilando en local y desplegando con `--prebuilt` funcionó en 25 s, y
  `/api/salud` responde en `preview`.
- `scripts/desplegar-preview.sh`: instala con el lockfile, compila con el adaptador y despliega a
  `preview` con `--prebuilt`. Lo corre Marco.
- `deploy.build` ya no corre `pnpm build` antes del adaptador, porque el adaptador lo corre.
- `backend.auth` vuelve a `amplify.jsonc`.
- La web no llama directo al backend, así que el aviso de `AMPLIFY_BACKEND_URL` con
  `--prebuilt` se puede ignorar por ahora.
- Se abrirá un caso con AWS Support (ADR 0004).

## 2026-12-15: infraestructura de AWS como scripts

Rama `chore/infra-aws`. Automatiza lo que se hizo a mano en AWS, para repetirlo en `production`
o en otra cuenta. Ningún agente corre estos scripts.

- `platform/aws/crear-bucket.sh`: crea o corrige el bucket de fotos de un entorno.
  - El nombre lleva un sufijo al azar, nunca el número de cuenta, y se guarda en
    `.aws-local.env`, fuera de git.
  - Aplica bloqueo de acceso público, cifrado AES256, política de solo TLS y CORS con la URL del
    entorno, desde las plantillas de `platform/aws/politicas/`.
  - Es idempotente.
  - Aplica el ciclo de vida desde `platform/aws/s3-ciclo-de-vida.json`, la única fuente de esas
    reglas (D-08). Ni el script ni las plantillas copian prefijos ni plazos, y una prueba lo
    comprueba.
  - Con `--verificar` solo lee. Avisa de cada ajuste que no cumple, incluido un ciclo de vida
    distinto del archivo, con la regla que falta, sobra o cambió, y termina con error.
- `platform/aws/conectar-integraciones.sh`: comprueba que Nova está `ACTIVE`, conecta s3 y
  bedrock (ADR 0010) y muestra los `integration get`.
- `docs/despliegue-aws.md`: la guía en orden, con las comprobaciones de cada paso y qué hacer si
  algo falla.
- El ADR 0006 tiene ahora la lista de scripts que solo corre Marco, y `.claude/settings.json` los
  niega por nombre, junto con los comandos de AWS que envuelven.

## 2026-12-15: puertos de la 001, adaptadores de AWS y doble factor

Rama `feat/001-adaptadores-aws`. Nada se conectó a una cuenta ni se desplegó.

- **Puertos (T017):** `RepositorioPuntos`, `RepositorioCapturas`, `AlmacenFotos` (POST firmado y
  lectura), `ProveedorClaves`, `Reloj`, `Notificador`, `IdentidadFuncionarios` y `LlmProvider`,
  que reemplaza a `ProveedorIA` y solo transporta (D-10). Los límites, como el tamaño de la
  subida, llegan como argumentos: el puerto no fija ningún número (principio XIII).
- **Baterías de contrato (T018 y T071):** `tests/contrato/puertos.ts` y `tests/contrato/llm.ts`.
  Corren en el CI contra memoria y contra Bedrock con un transporte falso. A mano corren contra
  `preview` con `pnpm test:contrato:aws` (docs/adaptadores.md).
- **Memoria (T019):** los adaptadores en memoria siguen las mismas reglas que la base y el bucket.
- **AWS (T028 y T074):**
  - repositorios sobre la Data API como `service_role`;
  - `AlmacenFotos` sobre S3 con POST firmado;
  - `LlmProvider` con Bedrock, que al arrancar rechaza los perfiles `global.*`, cualquier perfil
    que no sea `us.*` y cualquier región que no sea `us-east-2` (ADR 0010). No reintenta: eso lo
    decide el núcleo.
- **ESLint (T072):** `ai`, `@ai-sdk/*`, `better-auth` y `@aws-amplifygen3/*` solo se importan
  desde `packages/adapters-*`.
- **Doble factor:**
  - `amplify.jsonc` activa `twoFactor` y `passkey`, con una prueba;
  - el middleware `exigirSegundoFactor` responde 401 sin sesión y 403 sin el segundo paso;
  - la única excepción es la cuenta de demostración, y la confirma la base, no la sesión (004
    FR-001 y FR-024; ADR 0008).
- La prueba de la regla `sin-textos-fijos` carga ESLint una vez antes de empezar. Con la suite más
  grande, la carga en frío pasaba el plazo por defecto de 5 s.
- **Decisiones de Marco:**
  - `captura.fotos_por_telefono_punto_dia` pasa a solo código, con valor 1 (001 FR-017). Sale de
    lo configurable en el inventario de la 009 y se mantiene la unicidad de `capturas` por punto,
    teléfono y día. Va en la migración nueva `20261215162221_parametros_fotos_solo_codigo.sql`;
    la que ya estaba aplicada no se toca. Si el piloto pide más, se revisa entonces.
  - El `amplify.jsonc` nuevo se validó con `aws amplifygen3 local run` antes de desplegar. El
    backend local arrancó sin errores, y `/auth/methods` informa `twoFactor` (TOTP sí, código por
    correo no), `passkey` activo, sin enlace mágico y sin registro abierto. No hubo que cambiar
    nada.
  - La batería de la base contra `preview` espera a T021, T022 y T043.
- **Decisión de seguridad: no se aprueban los skills que traen las dependencias.** pnpm deja
  pendientes de aprobación los "skills" del paquete `ai` (`pnpm approve`). Son instrucciones para
  agentes que escribió un tercero y que llegan con una actualización de la dependencia, sin
  revisión. No se aprueban ni estos ni los de ninguna otra dependencia. Los skills de este
  repositorio son solo los de `.claude/skills/`, que entran por PR.

## 2026-12-15: cierre del primer despliegue

Rama `docs/cierre-primer-despliegue`. Marco desplegó a `preview` lo del PR #10 (despliegue
`5hudnb5g1r`). El detalle está en el ADR 0004.

- La migración `20261215162221_parametros_fotos_solo_codigo` quedó aplicada, y el entorno aceptó
  `backend.auth` con `twoFactor` y `passkey`.
- Contratos contra AWS: 10 de 10 (6 de S3 y 4 de Bedrock).
- Doble factor recorrido con `curl`:
  - con la contraseña sola, `twoFactorRedirect` y sin sesión;
  - con un código equivocado, `INVALID_CODE`;
  - con el correcto, una sesión con `twoFactorEnabled: true` que vence en 7 días.
  - El usuario de prueba se borró.
- **Hallazgo:** cada sesión guarda la IP y el navegador del funcionario, y dura 7 días. Pasó a la
  especificación 004: política de privacidad del panel (Ley 29733), vencimiento de la sesión
  también en el backend y borrado de esos datos (FR-033 a FR-035, SC-010).

## 2026-12-15: fase 2 de la 001

Rama `feat/001-fase-2`.

- **Modelo:** Opus 5.5 con esfuerzo alto para la fase 2. La historia 1 la hará Sonnet 5.5 con
  esfuerzo medio, y Opus revisará el PR.
- **Reemplazo de MinIO (T006 y T029).** Se evaluaron tres almacenes en Docker con la batería de
  `AlmacenFotos`, más dos casos nuevos: un POST con los campos firmados alterados y uno después de
  su vigencia. Los tres tienen licencia Apache-2.0 e imagen oficial.
  - SeaweedFS 4.58: 8 de 8.
  - RustFS 1.0.7: 8 de 8, con la región `us-east-1`.
  - Adobe S3Mock: falló 4, porque no hace cumplir la política del POST (tamaño, tipo, firma ni
    vigencia).
  - Se eligió **SeaweedFS** por su madurez; RustFS acaba de llegar a la 1.0. La constitución pasó
    a 3.3.1 (principio VI, solo el nombre). `pnpm test:docker` corre la batería en el CI.
- **Base:** `puntos_foto` con su vista pública, `claves_rotativas`, semillas de demostración y el
  registro del cron, con sus pruebas pgTAP.
- **Dominio:** geometría (FR-003) e identificador rotativo (FR-017).
- **Servidor:**
  - el contenedor de adaptadores, que todavía no está conectado a `main`;
  - el registro de pedidos sin el cuerpo de las rutas marcadas (FR-004);
  - `/api/cron`, con el secreto comparado en tiempo constante, una tarea por ventana y un límite
    de llamadas.
- **Web:** el token del dispositivo en IndexedDB, y las cachés de la PWA con el registro del
  service worker.
- **Dependencias nuevas de desarrollo en la web:** `fake-indexeddb` (Apache-2.0), para probar
  IndexedDB, y `workbox-window` (MIT), que `virtual:pwa-register` necesita.
- **Revisión del PR #12 (Opus):**
  - se revoca la secuencia de `cron_llamadas` y hay aserciones de privilegios vacíos para `anon`
    y `authenticated`;
  - el registro de pedidos ya no anota mensajes de error por defecto, y una prueba recorre las
    rutas `/v1/capturas*`;
  - otra prueba compara el horario de `cron.yml` con `cron.intervalo_horas`;
  - T078 monta `/api/cron` antes de definir `OBRAVECINA_URL`;
  - el ADR 0009 anota los dos casos de las reservas.

## 2026-12-15: historia 1 de la 001, servidor y cola

Rama `feat/001-historia-1`. Pruebas primero en cada tarea.

- **CI:** `test:db` espera a PostgreSQL con `pg_isready` y un `select 1` por TCP, con reintentos,
  porque durante el arranque la imagen corre un servidor temporal solo por socket.
- **ADR 0002 y 0012:** una nota con la fecha y el enlace a D-05 dice que SeaweedFS reemplazó a
  MinIO.
- **Privacidad (constitución 3.3.2, principio I):** la ubicación de una foto que no se pudo enviar
  espera solo en `cola_envio` del teléfono, hasta `captura.envio_pendiente_max_horas`, y se borra
  al enviarse, al vencer o si el vecino la borra. El aviso de FR-019 lo dice en es y en, y una
  prueba revisa la base del teléfono después de cada caso. La captura que llega desde la cola
  queda marcada (`enviada_desde_cola`, con `capturada_en` y `enviada_en`) para la moderación.
- **Base:** `capturas` (T043) con su unicidad por día en Lima y sus transiciones. Sin ningún
  permiso para `anon` ni `authenticated`, la opción más restrictiva; la moderación (004) sumará
  las suyas. El alfabeto del código de punto ya no tiene la `U`, igual que el contrato.
- **Servidor:** `GET /v1/puntos/{codigo}` (T045), las tres rutas de capturas (T046), todas con
  `sinRegistroDeCuerpo()` y sin `conMensajeDeError()`, la tarea `reservas_vencidas` (T047) y el
  arranque con el contenedor (T078). Si falta una variable de la nube, el servidor avisa con su
  nombre y sigue sirviendo la PWA y `/api/salud`.
- **Contrato:** respuestas 400, 404 y 409 nuevas, y los códigos `captura_no_encontrada` y
  `archivo_no_recibido`. Una prueba valida pedidos y respuestas contra el YAML (T032).
- **Web:** la cola de envío y su envío a la API (T037 y parte de T053), y el aviso de privacidad.
  Las pantallas, los sensores, el Worker de alineación y los e2e quedan para el próximo PR.
- **Dependencias nuevas:** `@aws-sdk/s3-request-presigner` (Apache-2.0) en `adapters-aws`, y
  `ajv` (MIT), `ajv-formats` (MIT) y `yaml` (ISC) para la prueba de contrato.
- **Prueba de humo:** el servidor con `OBRAVECINA_NUBE=aws` contra el stack local entregó la
  ficha, la disponibilidad y la reserva. En `confirmar`, `existe()` del almacén S3 hizo una consulta
  HEAD real a un bucket de relleno con credenciales falsas: falló por autenticación y no tuvo
  efecto. Las pruebas de humo futuras deben usar SeaweedFS para las fotos.

## 2026-12-15: historia 1 de la 001, pantallas y e2e

Rama `feat/001-historia-1-pantallas`. Pruebas primero en cada tarea.

- **Pantallas (T051, T052):** `/p/:codigo`, `/p/:codigo/llegada`, `/p/:codigo/captura` y
  `/privacidad`, con un enrutado mínimo sobre `history` (sin dependencia nueva). La llegada
  habilita la cámara dentro del radio y, con GPS impreciso, espera `esperaGpsS` antes de seguir
  con la marca "ubicación imprecisa". La captura muestra el aviso de privacidad, consulta la
  disponibilidad del día antes de la cámara, explica los permisos y deja fijo el aviso "No
  ingreses a la obra".
- **Sensores (T048) y Worker (T049):** un estado único con ubicación, rumbo (absoluto o
  `webkitCompassHeading`) e inclinación, y el modo de guía de `domain`. El Worker calcula bordes
  Sobel a 160 px y la distancia de chaflán contra la silueta.
- **Privacidad (T050):** la versión del aviso es el SHA-256 del texto es y en del catálogo,
  calculada en el teléfono. La aceptación se guarda en el almacén `dispositivo` que ya existía,
  así que la base del teléfono no cambia de versión.
- **Difuminado (T054):** la foto pasa por `@obravecina/edge-blur`. Hasta que exista 002, el
  difuminado falso solo funciona en desarrollo con `VITE_DIFUMINADO_FALSO=1`. Sin él, la foto no
  se envía ni se encola.
- **Cola:** el envío directo al terminar la captura manda `desdeCola: false`. Al abrir la app se
  envía lo pendiente y se avisa de lo vencido. Faltan `/pendientes` y Background Sync (T053).
- **E2E (T038 a T042):** usan una API falsa con `page.route`, según el contrato. La cámara
  falsa muestra un cuadro gris sin bordes, así que el disparo automático se prueba en el modo
  `sin_silueta`, con la orientación emulada. Playwright 1.66 no corre en macOS 12: los e2e se
  corrieron en la imagen `mcr.microsoft.com/playwright:v1.66.0-noble`. El CI todavía no los corre.

## 2026-12-15: pendientes de la revisión del PR #15, `/pendientes` y Background Sync

Rama `feat/001-pendientes-revision-pr15`. Pruebas primero.

- **Difuminado falso fuera del build:** el CI construye la web con `VITE_DIFUMINADO_FALSO=1` (el
  peor caso) y `tests/despliegue/sin-difuminado-falso.sh` falla si la variable o el resultado fijo
  del difuminado falso aparecen en `apps/web/dist`.
- **Ubicación:** una prueba revisa toda la base del teléfono, Web Storage y la consola después de
  `encolar` y de un reintento: la ubicación solo está en `ubicacion` de su entrada de `cola_envio`.
- **Aviso de privacidad (D-26):** la versión cubre todas las claves `privacidad` (título y puntos
  del aviso, y la página) en es y en. Una prueba cambia cada texto en inglés y ve cambiar la versión.
- **Reenvío desde la cola:** `tests/contrato/cola-reenvio.test.ts` une la cola de la web con el
  servidor en memoria. Si el teléfono se cae después de confirmar, el reenvío recibe 409 y la cola
  la borra; si se cae antes de confirmar, retoma la misma reserva. El servidor queda con una sola
  captura en los dos casos.
- **CORS del bucket:** `cors.json` permite GET (siluetas) y POST (subida) solo desde el origen del
  entorno; `crear-bucket.sh` verifica los dos métodos. Marco lo aplica a `preview`.
- **E2E en el CI:** un job `e2e` en Ubuntu instala Chromium y corre `pnpm test:e2e` en cada PR.
- **T053:** pantalla `/pendientes` (lista sin la ubicación, con su vencimiento, y botón para
  borrar). El service worker pasa a `injectManifest` (`apps/web/src/sw.ts`) con la misma caché de
  D-24 y un manejador de Background Sync que envía la cola con la app cerrada. Si algo venció, no
  hace nada: la app lo borra al abrirse y avisa (FR-018), cosa que el service worker no puede.

## 2026-12-16: catálogo de la captura guiada (T055)

Rama `feat/001-t055-i18n-captura`. Ejecutado por Grok Build.

- **Claves:** se completó el catálogo es/en de la captura. Ya estaban el aviso "No ingreses a la
  obra", la privacidad, los permisos, los estados de la guía que la pantalla usaba y los textos de
  pendientes. Faltaban el estado `ubicacion_imprecisa` y los códigos del contrato
  `punto_no_encontrado`, `fuera_del_radio`, `captura_vencida`, `pedido_invalido`,
  `captura_no_encontrada` y `archivo_no_recibido` (`ya_capturado_hoy` y `punto_inactivo` ya
  estaban).
- **Pantallas:** un punto que no existe usa `errores.captura.punto_no_encontrado`. Si el envío
  recibe un `codigo` del contrato, la captura muestra su texto. Con ubicación imprecisa, la guía
  anuncia también ese estado.
- **Pruebas:** `catalogos.test.ts` exige esas claves (FR-014). El comando pedido
  `pnpm test --grep "catalogos|sin-textos-fijos"` no corre en Vitest 5, que no tiene `--grep`.
  Las mismas pruebas pasan con `pnpm test catalogos sin-textos-fijos`.

## 2026-12-16: historia 2 de la 001, solo silueta y sin silueta (T056 a T058)

Rama `feat/001-us2-modos-guia`. Ejecutado por Grok Build. Pruebas primero.

- **T056 y T057:** `tests/e2e/solo-silueta.spec.ts` (FR-008) y `tests/e2e/sin-silueta.spec.ts`
  (FR-010). El video falso `punto-demo.y4m` pasó de un gris uniforme a un recuadro con bordes, y
  `silueta-punto-demo.png` es el mapa de esos bordes. Sin bordes, la coincidencia con la silueta
  no puede superar el umbral.
- **T058:** si el permiso de orientación se deniega, la captura lo explica, no vuelve a pedirlo
  en esa visita y no usa la brújula. Con silueta, el modo es `solo_silueta` y el disparo sigue
  siendo automático. Sin foto de referencia, la guía usa el rumbo y la inclinación del punto
  (`sin_silueta`). Sin brújula y sin silueta, ofrece el disparo manual al abrir la cámara y
  mantiene el aviso «No ingreses a la obra». Los textos nuevos están en `es.ts` y `en.ts`.
- **Permiso en Chromium:** `requestPermission` puede responder `prompt` y la brújula sigue
  disponible; solo `denied` apaga la brújula. En Playwright, conceder cámara y ubicación hace
  que Chromium niegue la orientación: las e2e conceden el permiso salvo cuando la prueba lo
  niega.
- **Verificación:** `pnpm lint`, `pnpm typecheck`, `pnpm test` (461 pasan, 40 omitidas),
  build del servidor, build de la web con `VITE_DIFUMINADO_FALSO=1` y
  `tests/despliegue/sin-difuminado-falso.sh`, y `pnpm test:e2e` (14 pasan).

## 2026-12-16: historia 3 de la 001, llegar al punto desde el mapa (T059 a T062)

Rama `feat/001-us3-cola-sin-senal`. Ejecutado por Grok Build. Pruebas primero.

- **T059 y T060:** `tests/contrato/mapa.api.test.ts` cubre bbox válido e inválido y el tope de 500.
  `tests/e2e/mapa.spec.ts` (FR-001) abre `/mapa`, elige el punto, ve la distancia en la llegada y,
  dentro del radio, el botón de la cámara. El contrato declara 400 `pedido_invalido` para un bbox
  ausente o inválido.
- **T061:** `GET /api/v1/mapa/puntos` devuelve solo puntos activos del rectángulo, como mucho 500,
  con la misma ficha pública que el QR. El rectángulo es el del mapa, no la ubicación del vecino.
  El dominio lee el bbox (`packages/domain/src/mapa.ts`). Memoria y el adaptador de Amplify listan
  por ese rectángulo.
- **T062:** `/mapa` usa MapLibre GL y `apps/web/public/mapas/demostracion.pmtiles`, generado por
  `tools/mapas/generar-pmtiles-demo.ts`, sin teselas de terceros (D-23). El worker de MapLibre se
  sirve con la URL que Vite emite. La lista del punto muestra la obra y, si hay ubicación, la
  distancia y el rumbo, y abre la llegada. Los textos están en `es.ts` y `en.ts`.
- **Verificación:** `pnpm lint`, `pnpm typecheck`, `pnpm test` (476 pasan, 40 omitidas), build del
  servidor, build de la web con `VITE_DIFUMINADO_FALSO=1` y
  `tests/despliegue/sin-difuminado-falso.sh`, y `pnpm test:e2e` (15 pasan).

## 2026-12-16: fase 6 de la 001, puerto de IA y sus adaptadores (T073, T075, T076)

Rama `feat/001-fase-6`. Ejecutado por Grok Build. Pruebas primero. T071 y T074 ya estaban hechas.

- **T073:** `packages/adapters-local/src/ia-fija.ts` responde con un texto fijo según las
  instrucciones de la operación. Acepta los modelos del catálogo (`ia.modelo_bedrock` e
  `ia.modelo_vertex`) y falla con `rechazo` ante otro id. La batería de T071 corre en el CI
  desde `ia-fija.test.ts`.
- **T075:** `packages/adapters-gcp/src/ia-vertex.ts` usa `ai` y `@ai-sdk/google-vertex`. El
  proyecto y la ubicación salen de `GOOGLE_VERTEX_PROJECT` y `GOOGLE_VERTEX_LOCATION`; el modelo
  llega en el pedido. La credencial la toma el SDK del entorno. La batería contra Vertex corre
  a mano con `pnpm test:contrato:vertex` y se salta sin `GOOGLE_VERTEX_PROJECT`. En el CI, la
  misma batería y el mapeo de errores corren con un transporte falso, sin llamar a GCP. No se
  creó ningún proyecto ni credencial.
- **T076:** el contenedor crea `fija`, `bedrock` y `vertex`. `xai` sigue sin adaptador.
  `OBRAVECINA_IA=vertex` sin `GOOGLE_VERTEX_PROJECT` no arranca, y el error nombra la variable
  sin mostrar valores.
- **Verificación:** `pnpm lint`, `pnpm typecheck`, `pnpm test` (498 pasan, 44 omitidas),
  build del servidor, build de la web con `VITE_DIFUMINADO_FALSO=1` y
  `tests/despliegue/sin-difuminado-falso.sh`, y `pnpm test:e2e` (15 pasan).
  `pnpm test:contrato:vertex` se omitió porque no hay proyecto de GCP en esta máquina.

## 2026-12-16: cierre de la 001, auditoría final (T077, T063 a T067)

Rama `feat/001-cierre-auditoria-final`. Ejecutado por Grok Build. No se desplegó nada y no se
creó ningún recurso de AWS.

- **T077:** `packages/adapters-local/src/postgrest.ts` implementa los repositorios de puntos y
  capturas, `ProveedorClaves` y el registro del cron contra el PostgREST del compose. La llamada
  usa un JWT HS256 de `service_role` firmado con `PGRST_JWT_SECRET`. Las variables son
  `OBRAVECINA_POSTGREST_URL` y `PGRST_JWT_SECRET`; si falta una, el error nombra la variable y no
  muestra valores. `server/src/contenedor.ts` usa esos adaptadores cuando los datos locales son
  PostgREST. `platform/docker/auth.sql` concede `anon`, `authenticated` y `service_role` a
  `postgres`, para que PostgREST pueda cambiar de rol. `pnpm test:docker` levanta la base,
  PostgREST y SeaweedFS, y las baterías de T018 pasaron: 27 pruebas.
- **T063:** `tests/e2e/a11y-captura.spec.ts` corre axe en `es` y en `en` sobre `/p/:codigo`,
  `/p/:codigo/llegada`, `/p/:codigo/captura` (aviso, permisos y cámara), `/mapa`, `/pendientes` y
  `/privacidad`, sin errores críticos (FR-014). Los estados de la llegada y de la guía se ven y
  se anuncian con `role="status"` o `aria-live` (FR-015). Las tres pruebas pasaron.
- **T064:** `tests/e2e/rendimiento-punto.spec.ts` mide SC-005 contra la vista previa de la web
  construida, con 4G (150 ms, 1,6 Mbps de bajada y 750 kbps de subida) y CPU a un cuarto. La
  ficha `/p/K7MPQ2RX` muestra el nombre y la silueta decodificada en menos de 5 s. En la suite
  completa esa prueba terminó en 4,1 s. El grafo de módulos de Vite en desarrollo no llega a
  `domcontentloaded` con esa red, por eso la medición usa el paquete de producción. La ficha
  muestra la silueta cuando el punto trae `siluetaUrl`, con el texto `captura.silueta`.
- **T065:** `tests/db/auditoria-ubicacion.test.sql` revisa las columnas del esquema de
  aplicación. Las únicas coordenadas permitidas son `puntos_foto.lat` y `puntos_foto.lng`.
  `pnpm test:db` pasó: 8 archivos y 144 pruebas, incluida esta auditoría.
- **T067:** `git grep -n "FR-0"` en `tests/` y `packages/` cubre FR-001 a FR-019. A las pruebas
  que ya existían se les agregó el ID cuando faltaba: FR-006 y FR-016 en
  `packages/domain/src/captura.test.ts`, y FR-012 en `tests/e2e/captura-qr.spec.ts`. FR-014 y
  FR-015 quedaron en la prueba de T063. No hizo falta crear una tarea nueva.
- **T066, recorrido de `specs/001-captura-guiada/quickstart.md`:**
  - Requisitos: Node v24.24.0, pnpm 12.29.0, Docker y AWS CLI 2.44.2. `pnpm install
--frozen-lockfile` ya estaba hecho al empezar.
  - `aws amplifygen3 local run` aplicó las 11 migraciones. El backend quedó en
    `http://localhost:3001`, la consola en 54323, Mailpit en 8025 y PostgreSQL en 5432. El
    comando arrancó `pnpm dev` con `PORT=3000`: Vite en `http://localhost:3000` y la API en 8787. No se volvieron a lanzar `pnpm --filter @obravecina/server dev` ni
    `pnpm --filter @obravecina/web dev`, porque esos puertos ya estaban ocupados por `local run`.
  - `GET /api/salud` en 8787 y a través de Vite respondió 200 `{"estado":"ok"}`.
    `http://localhost:3000/` respondió 200. Sin `OBRAVECINA_NUBE`, el servidor solo sirve salud:
    `GET /api/v1/puntos/K7MPQ2RX` por Vite respondió 404. Las semillas de demostración sí
    quedaron aplicadas en la base local.
  - `aws amplifygen3 local db lint --level warning` avisó `no_api_grant` en `capturas`,
    `claves_rotativas`, `cron_llamadas` y `cron_tareas`. Es lo esperado: esas tablas no se
    exponen a `anon` ni a `authenticated`.
  - Escenario 1, `pnpm test:e2e --grep "FR-001|FR-005|FR-007"`: 3 pasan.
  - Escenario 2, `pnpm test:e2e --grep FR-019`: 1 pasa.
  - Escenario 3, `pnpm test:e2e --grep FR-003`: 2 pasan.
  - Escenario 4, `pnpm test:e2e --grep FR-008`: 1 pasa.
  - Escenario 5, `pnpm test:e2e --grep FR-009`: 1 pasa.
  - Escenario 6: `pnpm test --grep FR-017` no corre, porque Vitest 5 no tiene `--grep`.
    `pnpm exec vitest run -t FR-017` pasó 22 pruebas. `pnpm test:e2e --grep FR-017` pasó 1.
  - Escenario 7, `pnpm test:e2e --grep FR-018`: 3 pasan.
  - Escenario 8: `pnpm test:db` pasó, y `pnpm exec vitest run -t FR-004` pasó 14 pruebas. Los
    registros del servidor no guardan el cuerpo del pedido de captura.
  - Escenario 9: `pnpm test --grep "catalogos|sin-textos-fijos"` tampoco corre por `--grep`.
    `pnpm test catalogos sin-textos-fijos` pasó 11 pruebas. `pnpm test:e2e --grep a11y` pasó 3.
  - Gitleaks marcó el valor falso `PGRST_JWT_SECRET` de `server/src/contenedor.test.ts`
    (`generic-api-key`, commit `abbd003`). No es una credencial. La prueba pasó a un texto de
    menor entropía y la huella de ese commit quedó en `.gitleaksignore`, porque el escaneo
    recorre todo el historial.
  - Comprobación final: `pnpm lint`, `pnpm typecheck`, `pnpm test` (506 pasan, 62 omitidas),
    `pnpm test:db`, `pnpm test:e2e` (19 pasan). También pasaron el build del servidor y el build
    de la web con `VITE_DIFUMINADO_FALSO=1`; `tests/despliegue/sin-difuminado-falso.sh` confirmó
    que el dist no lleva ese difuminado. `aws amplifygen3 local stop` detuvo el stack y conservó
    los datos. No se usó `local reset` ni `local destroy`.

## Pendiente

- **Grafo de dependencias:** está apagado en la organización, y por eso la revisión de
  dependencias, que el ruleset exige, no puede pasar. Hay que activarlo (por ejemplo, con las
  alertas de Dependabot) antes de poder unir cualquier PR.
- **Push de la rama `chore/un-solo-repo`:** espera la confirmación del mantenedor.
- **git 2.8.1 primero en el PATH:** hay que decidir si se quita o se pone el git de Apple antes.
  Hasta entonces, `scripts/agentes.sh` y `claude plugin install` pueden fallar.
- **Paquetes de Homebrew** que dejó el intento de instalar fnm (`libgit2`, `libssh2`, `llhttp`,
  `ninja`): falta decidir si se desinstalan.
- Activar el reporte privado de vulnerabilidades en GitHub, al que remite SECURITY.md.
- Agregar `aws amplifygen3 local db lint` al CI (ya hay migraciones; principio XI).
- Caso con AWS Support por el `INTERNAL_SERVICE_ERROR` del build en la nube. El plan de soporte
  gratuito no abre casos técnicos (ADR 0004).
- Cuando entren dependencias nativas en el servidor (ONNX), compilar en GitHub Actions en Linux
  arm64 y desplegar con `--prebuilt` desde ahí (ADR 0004).
- Plan de la 004: fijar `backend.auth.session.expiresIn` en el máximo de `panel.sesion_max_horas`
  y decidir cómo se borran las sesiones vencidas (ADR 0004; 004 FR-034 y FR-035).
- Batería de contrato de la base contra `preview`: ya pasa entera en local; falta desplegar las
  migraciones nuevas.
- Si la web llama al backend desde el navegador (004), el script de despliegue tiene que pasarle
  la URL y la clave pública del entorno al build.
- Primera spec con `/speckit-specify`, después `/speckit-plan` y `/speckit-tasks`.
- Iconos de la PWA (el manifiesto tiene `icons: []`). El manifiesto y el `<title>` inicial de
  `index.html` están solo en español.
- Los mensajes de la API para personas deberán pasar por el catálogo cuando existan.
- El `LlmProvider` de Vertex quedó en la fase 6 de la 001.- Probar `scripts/agentes.sh` con una tarea real.
- Reiniciar las sesiones de Claude Code y Gemini para que carguen el MCP `aws-mcp`. Las
  credenciales de AWS duran 12 horas y se renuevan sin navegador durante 90 días; después hay
  que volver a correr `aws login --profile obravecina`.
- Para `preview`, Marco define `OBRAVECINA_NUBE=aws` y el secreto `CRON_SECRET` en el entorno y en
  GitHub Secrets (pasos en `platform/aws/README.md`), despliega y recién después define
  `OBRAVECINA_URL`.
- Historia 1 de la 001, parte web: T036, T038 a T042, T048 a T052 y T054. T055 quedó hecha el
  2026-12-16.
- Aplicar el CORS nuevo (GET y POST) al bucket de `preview` con `crear-bucket.sh`.
- Una reserva `vencida` bloquea ese punto el resto del día para ese teléfono. Si en el campo
  molesta, habría que permitir `vencida → reservada` (cambio de data-model.md).

## 2026-12-17: fases 1 y 2 de la 002, base del difuminado

Rama `feat/002-base-difuminado`. Ejecutado por Grok Build. Pruebas primero (T005 a T007). No se
desplegó nada.

- **T001:** `onnxruntime-web` en la web, `onnxruntime-node` y `sharp` en el servidor, y
  `fast-check` en `edge-blur`. `pnpm-workspace.yaml` permite los builds nativos de
  `onnxruntime-node`, `protobufjs` y `sharp`. El script de la muestra también usa esas dos
  dependencias desde la raíz.
- **T002 y T013:** plantilla en `docs/modelos/README.md` y tarjetas de YuNet (MIT) y LPD-YuNet
  (Apache-2.0, atribución a WATRIX). `open-image-models` queda documentado sin publicar pesos:
  el código es MIT y los pesos no declaran licencia. Los ONNX vigentes están en
  `apps/web/public/modelos/`.
- **T003:** `pnpm modelos:obtener` descarga y verifica el SHA-256 del manifiesto. Si el archivo
  ya coincide, no vuelve a bajarlo.
- **T004:** COOP `same-origin` y COEP `credentialless` en la API y en Vite. La CSP deja
  `script-src` y `connect-src` en el propio origen. En desarrollo, Vite necesita
  `'unsafe-inline'` por el preámbulo de React Refresh y `ws:`/`wss:` por su cliente; no abre
  orígenes externos para modelos ni WASM.
- **T005 a T011:** `edge-blur` tiene puertos, margen, NMS, mosaicos, tratamiento y
  `procesarFoto`. Las pruebas de propiedades y de contrato usan los valores por defecto del
  catálogo. El resultado `ok` ahora lleva `archivo`, `tipoMime`, `zonasAuto`, `zonasVecino` y
  `versionDetectores`. El difuminado falso de la 001 usa esa forma y sigue fuera del build.
- **T012:** manifiesto con las huellas de `caras-2023mar` y `placas-2023mar`. La migración
  `migrations/20261217014500_detectores.sql` crea `detectores` con lectura pública y un solo
  vigente por nombre. `tests/db/detectores.test.sql` lo comprueba. `pnpm test:db` pasó: 9
  archivos y 153 pruebas.
- **T043:** no se midió. Falta la muestra privada de evaluación (D-39). Quedó la nota de relevo
  en `tasks.md`.
- **Verificación:** `pnpm lint`, `pnpm typecheck`, `pnpm test` (519 pasan, 62 omitidas), build
  del servidor, build de la web con `VITE_DIFUMINADO_FALSO=1` y
  `tests/despliegue/sin-difuminado-falso.sh`, y `pnpm test:e2e` (19 pasan).

## 2026-12-17 — Historia 1 de la 002

Rama `feat/002-us1-difuminado`. Ejecutado por Grok Build. Pruebas primero (T014 a T017 y T041).
No se desplegó nada. T043 sigue sin marcar: falta la muestra privada de evaluación.

- **T014 y T015:** con los ONNX reales, las escenas sintéticas salen con las zonas cubiertas,
  incluida una cara de 25 px en una foto de 4000 px. El archivo de salida no conserva EXIF,
  XMP ni IPTC, y el lado mayor no pasa el máximo del catálogo.
- **T016 y T017:** la revisión anuncia el progreso y la foto original no sale del teléfono.
  Con la CPU limitada 4x, el 90% de 20 fotos sintéticas termina en menos de 4 s.
- **T018:** el Worker carga YuNet y LPD-YuNet una vez, verifica la huella del manifiesto y
  usa WASM. WebGPU se intenta si el navegador lo ofrece.
- **T019:** después de la captura, el vecino ve la foto protegida y pulsa Enviar. El
  difuminado falso sigue solo en desarrollo con `VITE_DIFUMINADO_FALSO=1`.
- **T020:** la cola y la reserva guardan `zonas_auto`, `zonas_vecino`,
  `version_detectores_tel` y `placas_bajo_meta`.
- **T021:** progreso, revisión, botón Enviar y errores `errores.difuminado.*` están en es y en.
- **T041 y T042:** el aviso sale de `GET /api/v1/detectores`. Hasta medir la cobertura, placas
  queda bajo la meta. Las columnas nuevas van en migraciones con marca de tiempo, porque las
  anteriores ya estaban aplicadas.
- **Verificación:** `pnpm lint`, `pnpm typecheck`, `pnpm test` (529 pasan, 62 omitidas), build
  del servidor, build de la web con `VITE_DIFUMINADO_FALSO=1` y
  `tests/despliegue/sin-difuminado-falso.sh`, y `pnpm test:e2e` (23 pasan). `pnpm test:db` no
  corrió aquí: esta máquina no tiene Docker. El CI del PR lo ejecuta.

## 2026-12-17 — Historias 3 y 2 de la 002

Rama `feat/002-us3-us2-difuminado`. Ejecutado por Grok Build. Pruebas primero (T022 a T024 y
T027 a T028). No se desplegó nada. T043 sigue sin marcar: falta la muestra privada de
evaluación.

- **T022:** un modelo con otra huella se rechaza antes de cargarse, y uno de otro origen no se
  pide. Los bytes verificados quedan en Cache Storage `modelos-v1`.
- **T023 y T024:** si el difuminado falla, el original va a OPFS y no entra en `cola_envio`.
  Con el modelo alterado o la red de modelos cortada no sale ningún pedido de subida y aparece
  el aviso de foto pendiente. A las horas de `difuminado.pendiente_max_horas` la foto se borra
  y se avisa.
- **T025:** el Worker descarga desde `/modelos/`, verifica el SHA-256 con `crypto.subtle`
  contra el manifiesto y reutiliza la caché solo si la huella sigue coincidiendo.
- **T026:** `pendientes-difuminar.ts` guarda `id`, `punto_codigo`, `capturada_en` e `intentos`,
  reintenta al abrir la app y al volver la conexión, y borra lo vencido.
- **T027 y T028:** las zonas del vecino reciben el mismo margen y tratamiento; deshacer quita
  solo las suyas. Tocar, deshacer y el teclado quedaron cubiertos en la prueba e2e.
- **T029:** la revisión permite tocar, arrastrar para cambiar el tamaño, deshacer y usar el
  teclado, y pasa las zonas como `zonasVecino` a `procesarFoto`.
- **Verificación:** `pnpm lint`, `pnpm typecheck`, `pnpm test` (538 pasan, 62 omitidas), build
  del servidor, build de la web con `VITE_DIFUMINADO_FALSO=1` y
  `tests/despliegue/sin-difuminado-falso.sh`, y `pnpm test:e2e` (27 pasan). `pnpm test:db` no
  corrió aquí: esta máquina no tiene Docker. El CI del PR lo ejecuta.

## 2026-12-17 — Historia 4 de la 002

Rama `feat/002-us4-revision-servidor`. Ejecutado por Grok Build. Pruebas primero (T030 a
T032). No se desplegó nada. T043 y T037 siguen sin marcar: falta la muestra privada de
evaluación.

- **T030:** una captura sin `revisada_en` no entra a `cola_moderacion`. `anon` no lee
  capturas en cuarentena ni la cola.
- **T031:** una foto con una cara sin cubrir sale corregida y marcada; el objeto de
  `cuarentena/` se borra; el EXIF no queda en el archivo guardado; se registran las
  versiones de los detectores y los conteos.
- **T032:** el cron reintenta las capturas en cuarentena sin revisar y corta el lote a los
  50 s.
- **T033:** la migración `migrations/20261217033000_capturas_revision.sql` agrega las
  columnas de revisión, el estado `revisada` y la vista de la cola. Conserva las
  transiciones del código anterior. RLS con `(select auth.uid())`, sin `SECURITY DEFINER`.
- **T034:** `detector-node.ts` carga los mismos ONNX y verifica el manifiesto.
  `lienzo-sharp.ts` decodifica y vuelve a codificar sin metadatos.
- **T035:** `POST /v1/capturas/{id}/confirmar` revisa la foto, guarda solo la versión de
  `revisadas/`, borra el objeto recibido y marca "corregida en servidor" si hizo falta.
- **T036:** `/api/cron` reintenta las revisiones pendientes en lotes de 50 s.
- **Verificación:** `pnpm lint`, `pnpm typecheck`, `pnpm test` (543 pasan, 62 omitidas),
  `pnpm test:db` (10 archivos, 162 pruebas), build del servidor, build de la web con
  `VITE_DIFUMINADO_FALSO=1` y `tests/despliegue/sin-difuminado-falso.sh`, y `pnpm test:e2e`
  (27 pasan).

## 2026-12-17 — Cierre y pulido de la 002 (T038 a T040)

Rama `feat/002-cierre-pulido`. Ejecutado por Grok Build. No se desplegó nada. T037 y T043
siguen sin marcar: falta la muestra privada de evaluación (D-39).

- **T038:** `packages/edge-blur/src/tamano.test.ts` procesa 20 imágenes sintéticas grandes
  (lado mayor por encima de `difuminado.lado_max_px`) y exige que al menos el 95% salga con
  700 KB o menos (SC-007). La prueba pasó.
- **T039:** `tests/e2e/a11y-difuminado.spec.ts` corre axe en la pantalla de revisión, en
  `es` y en `en`, y no admite errores críticos (FR-013). Las dos pruebas pasaron.
- **T040, guía de `specs/002-difuminado-telefono/quickstart.md`:**
  - Requisitos: Node v24.24.0, pnpm 12.29.0 y Docker 29.1.3. No hay AWS CLI ni
    `aws amplifygen3` en esta máquina, así que no se levantó `local run`. No hay teléfono
    físico de referencia: los tiempos de SC-003 se midieron en el entorno emulado de CI
    (Chromium, perfil Pixel 7, CPU limitada 4x).
  - `pnpm modelos:obtener`: los dos ONNX ya coincidían con el manifiesto.
  - Vitest 5 no tiene `--grep`. Los filtros de la guía se corrieron con
    `pnpm exec vitest run -t`.
  - Escenario 1, `FR-001|FR-002`: 18 pruebas, 8,3 s.
  - Escenario 2, `FR-003|FR-017`: 42 pruebas, 8,4 s.
  - Escenario 3, `FR-006`: 17 pruebas, 6,4 s.
  - Escenario 4, `pnpm test:e2e --grep FR-007`: 3 pasan, 5,9 s.
  - Escenario 5, `FR-008`: 18 pruebas, 5,2 s.
  - Escenario 6, `pnpm test:e2e --grep FR-005`: 3 pasan, 6,6 s.
  - Escenario 7, `FR-009|FR-010|FR-011`: 15 pruebas, 15,2 s.
  - Escenario 8, `pnpm test:e2e --grep SC-003`: 1 pasa, 57 s. Las 20 fotos sintéticas
    terminaron en menos de 4 s (mínimo 2488 ms, p50 2605 ms, p90 2748 ms, máximo 2808 ms).
  - Escenario 9: `pnpm evaluacion` no existe todavía (T037). Las 200 fotos privadas no
    están en esta máquina.
  - Escenario 10, `FR-018`: 23 pruebas unitarias (5,3 s) y 5 e2e (12,7 s).
  - Escenario 11: `pnpm evaluacion:muestra` falla porque no hay carpeta
    `OBRAVECINA_EVALUACION_MUESTRA`. Queda para T043.
  - Comprobación de la guía: lint, tipos, pruebas y e2e, más `pnpm test:db`.
- **T040, cobertura FR-001 a FR-018:** `git grep -n "FR-0"` en pruebas. FR-001 a FR-013 y
  FR-016 a FR-018 ya tenían prueba con su ID. Faltaban FR-014 y FR-015 de la 002 (los
  IDs de la 001 no cuentan). Se agregaron `tests/evaluacion/fr-014.test.ts` (la medición
  falla cerrada sin la carpeta privada, no hay fotos en `tools/evaluacion` y el resultado
  se ata a la versión de los detectores) y `packages/edge-blur/src/pruebas-antes.test.ts`
  (las pruebas críticas de `edge-blur` existen y citan su ID).
- **FR-004 e2e:** `tests/e2e/difuminado.spec.ts` observaba la barra de progreso después de
  copiar el JPEG original. Con los modelos ya cargados, el difuminado terminaba antes y la
  barra ya no estaba. Ahora un `MutationObserver` registra que la barra apareció.
- **Verificación:** `pnpm lint`, `pnpm typecheck`, `pnpm test` (548 pasan, 62 omitidas),
  `pnpm test:db` (10 archivos, 162 pruebas), build del servidor, build de la web con
  `VITE_DIFUMINADO_FALSO=1` y `tests/despliegue/sin-difuminado-falso.sh`, y `pnpm test:e2e`
  (29 pasan).

## 2026-12-17 — Base de la 003 (T001 a T004)

Rama `feat/003-base-opinion`. Ejecutado por Grok Build. No se desplegó nada. Las historias
US1 a US5 siguen sin empezar.

- **Pruebas primero:** se escribieron y se subieron las pruebas de la semana de Lima, del
  conjunto de comentarios, de los puertos y de las reglas de privacidad (anon sin escritura,
  RLS, `(select auth.uid())`, sin `SECURITY DEFINER`, hash semanal y mínimo de 10) antes del
  código de implementación.
- **T001:** `packages/domain/src/semana-lima.ts` devuelve el lunes de la semana en
  `America/Lima`. El cambio de semana es a las 00:00 de Lima (05:00 UTC), no a medianoche UTC.
- **T002:** `tools/evaluacion/comentarios.json` tiene 200 comentarios de demostración con DNI,
  teléfonos y nombres inventados, y `pnpm evaluacion:comentarios` valida el conjunto. La
  medición de SC-004 espera el filtro de T021.
- **T003:** migración `migrations/20261217123622_temas.sql` (el nombre `0008_temas.sql` de
  tasks.md solo marca el orden). Crea `temas` y una `roles_funcionario` mínima, con grants,
  RLS, disparador del máximo de activos sin `SECURITY DEFINER` y los 8 temas base de
  demostración. La prueba de municipalidades borra esas filas antes de quitar las semillas.
- **T004:** los puertos `Opinion`, `RepositorioOpiniones`, `RepositorioTemas`,
  `RepositorioHuellas` y `RepositorioGrupos`, la batería de contrato y los adaptadores en
  memoria. La opinión guardada no lleva captura, token ni dirección de red.
- **Verificación:** `pnpm lint`, `pnpm typecheck`, `pnpm test` (571 pasan, 62 omitidas),
  `pnpm test:db` (12 archivos, 192 pruebas), build del servidor, build de la web con
  `VITE_DIFUMINADO_FALSO=1` y `tests/despliegue/sin-difuminado-falso.sh`, y `pnpm test:e2e`
  (29 pasan). La primera corrida e2e falló una vez en axe por una navegación en curso; la
  repetición de la suite pasó las 29.

## 2026-12-17 — US1 y US2 de la 003 (T005 a T018)

Rama `feat/003-us1-us2-opinion`. Ejecutado por Grok Build. Pruebas primero. No se desplegó nada.
El filtro de datos personales (T021) y las historias US3 a US5 siguen sin empezar.

- **Pruebas primero:** contrato de temas y opiniones, rutas FR-001, FR-002 y FR-007, e2e de la
  pantalla y de accesibilidad, identificador semanal, pgTAP de unicidad y e2e de la semana.
- **T009:** migración `migrations/20261217153000_opiniones.sql` (el nombre `0009_opiniones.sql`
  de tasks.md solo marca el orden). Tabla `opiniones` sin `captura_id`, grants, RLS con
  `(select auth.uid())` y lectura del comentario solo para funcionarios de la municipalidad de
  la obra. Sin `SECURITY DEFINER`. `v_puntos_publicos` gana `municipalidad_id` al final.
- **T010 y T018:** `GET /v1/municipalidades/{id}/temas` y `POST /v1/opiniones`. La opinión exige
  una captura enviada del mismo teléfono, dentro de `captura.envio_pendiente_max_horas`. La
  segunda de la semana responde 409 `ya_opino_esta_semana`. `POST /v1/capturas/disponibilidad`
  incluye `yaOpino`. El comentario se guarda sin el filtro de T021.
- **T011 a T013:** después de enviar la foto, la pantalla pide la calificación, hasta 3 temas y
  un comentario plegado. "Ahora no" no cambia la foto. Si `yaOpino`, se agradece y se salta el
  paso. Los textos salen de `es.ts` y `en.ts`.
- **T012:** `cola_envio` guarda la opinión opcional y, si la foto ya se confirmó, el `capturaId`
  para no volver a reservar cuando solo falta la opinión.
- **T017:** `semanaDeCaptura` e `idAnonimoOpinion` usan la semana de Lima de la captura y la
  clave `opinion_semana`.
- **Verificación:** `pnpm lint`, `pnpm typecheck`, `pnpm test` (586 pasan, 62 omitidas),
  `pnpm test:db` (13 archivos, 209 pruebas), build del servidor, build de la web con
  `VITE_DIFUMINADO_FALSO=1` y `tests/despliegue/sin-difuminado-falso.sh`, y `pnpm test:e2e`
  (36 pasan). Unas corridas e2e fallaron solo en SC-003 del difuminado con la máquina cargada;
  la repetición de la suite pasó las 36.

## 2026-12-17 — US3 y US4 de la 003 (T019 a T026)

Rama `feat/003-us3-us4-filtro-resultados`. Ejecutado por Grok Build. Pruebas primero. No se
desplegó nada. US5 sigue sin empezar.

- **Pruebas primero:** `filtro-datos-personales.test.ts` (FR-008, fast-check), pgTAP de
  comentarios (FR-009), pgTAP de resultados (FR-010, FR-022, FR-023, SC-005) y contrato de
  `GET /v1/puntos/{codigo}/resultado` y `GET /v1/obras/{cui}/resultado`.
- **T021:** `packages/domain/src/filtro-datos-personales.ts` oculta DNI, celulares, fijos y
  nombres, sin IA. La lista está en `packages/domain/src/datos/nombres-frecuentes.json`, con
  fuente Wikidata y licencia CC0. `pnpm evaluacion:comentarios` cumplió SC-004: DNI 60/60,
  teléfonos 91/91 y nombres 70/70.
- **T022:** `POST /v1/opiniones` guarda el comentario ya filtrado, con
  `estado_comentario = 'pendiente'` y `comentario_tuvo_ocultamiento`, y responde
  `comentarioTuvoOcultamiento`. El original no se guarda.
- **T025:** migración `migrations/20261217160000_vistas_resultados.sql` (el nombre
  `0010_vistas_resultados.sql` de tasks.md solo marca el orden). Crea `v_resultado_punto`,
  `v_resultado_obra` y `v_tendencia_semanal`, con lectura para `anon` y sin `SECURITY DEFINER`.
  Los mínimos salen de `parametro_vigente`. Las vistas no exponen el comentario.
- **T026:** `GET /v1/puntos/{codigo}/resultado` y `GET /v1/obras/{cui}/resultado`.
  `packages/domain/src/resultados.ts` concentra `puedePublicarResultado` y la misma regla de
  ventana y mínimo que las vistas.
- **Verificación:** `pnpm lint`, `pnpm typecheck`, `pnpm test` (597 pasan, 62 omitidas),
  `pnpm test:db` (15 archivos, 245 pruebas), build del servidor, build de la web con
  `VITE_DIFUMINADO_FALSO=1` y `tests/despliegue/sin-difuminado-falso.sh`, y `pnpm test:e2e`
  (36 pasan). La primera corrida e2e falló en axe de la captura por una navegación en curso;
  la repetición de la suite pasó las 36.

## 2026-12-17 — US5 de la 003 (T027 a T038)

Rama `feat/003-us5-grupos-cierre`. Ejecutado por Grok Build. Pruebas primero. No se desplegó
nada.

- **Vistas:** `migrations/20261217161000_huellas_y_grupos.sql` (el nombre
  `0011_huellas_y_grupos.sql` de tasks.md solo marca el orden) pone `security_invoker = true`
  en `v_resultado_punto`, `v_resultado_obra` y `v_tendencia_semanal`. `anon` y `authenticated`
  dejan de leer esas vistas; `anon` sigue sin leer `opiniones`. El servidor las consulta como
  `service_role`.
- **Pruebas primero:** `grupos-coordinados.test.ts` (FR-011, FR-020, SC-006, SC-007),
  `tests/db/huellas.test.sql` (FR-019, SC-008), `sin-ip-en-registros.test.ts` (FR-019),
  `tests/db/grupos.test.sql` (FR-012) y `tests/carga/opiniones.test.ts`.
- **T031:** tablas `huellas_opinion` y `grupos_sospechosos`, RLS, grants y sin
  `SECURITY DEFINER`. Reintegrar o mantener fuera cambia el estado de las opiniones y no
  borra ninguna. El funcionario solo actualiza `estado` y `grupo_id`.
- **T032:** `detectarGruposCoordinados` y `huellaRedDia`. Los umbrales por defecto de D-44
  quedan como constantes leídas del catálogo; la detección usa el valor vigente.
- **T033:** la opinión guarda la huella HMAC del día y detecta grupos después de guardarla.
  La respuesta al vecino sigue siendo solo `comentarioTuvoOcultamiento`. Ningún registro
  deja la IP en claro.
- **T034:** la tarea de cron `huellas_vencidas` borra huellas y claves más viejas que
  `opinion.huella_red_horas`.
- **T035:** `OrigenPedido` en los adaptadores de AWS y local, elegido solo por
  `OBRAVECINA_NUBE`. El de GCP queda para después.
- **T036:** el aviso y la política de privacidad explican la huella temporal de red en
  español y en inglés. La versión del aviso cambia con ese texto.
- **T038 / quickstart:** `pnpm test` filtrado con `-t` (Vitest 5 ya no acepta `--grep`)
  cubrió FR-006, FR-008, FR-011, FR-020, FR-004 y FR-017. `pnpm evaluacion:comentarios`
  dio SC-004: DNI 60/60, teléfonos 91/91, nombres 70/70. La suite e2e completa pasó los
  escenarios 1, 2, 7 y 8. `pnpm test:db` incluye FR-009, FR-010, FR-019, FR-022 y FR-023.
  FR-015 a FR-017 siguen fuera del MVP: no hay `adopciones` ni rutas. FR-018 queda
  cubierto porque las pruebas de FR-006 y FR-008 existían antes de esta implementación.
  FR-024 se cubre en la 004. FR-001 a FR-023 y FR-025 tienen prueba con su ID.
- **Verificación:** `pnpm lint`, `pnpm typecheck`, `pnpm test` (619 pasan, 62 omitidas),
  `pnpm test:db` (17 archivos, 283 pruebas), build del servidor, build de la web con
  `VITE_DIFUMINADO_FALSO=1` y `tests/despliegue/sin-difuminado-falso.sh`, y `pnpm test:e2e`
  (36 pasan). `aws amplifygen3` no está instalado en esta máquina, así que la preparación
  del stack local de Amplify no se corrió; las e2e usan la API falsa de siempre.

## 2026-12-17 — Lote A de la 004 (T001 a T009 y T049)

Rama `feat/004-lote-a-base`. Ejecutado por Grok Build. Pruebas primero. No se desplegó nada.
No se avanzó a T010.

- **Pruebas primero:** `catalogo.test.ts` (T001, D-58), `tests/db/panel_grupos_roles.test.sql`
  (FR-018, FR-021, FR-037, SC-011), `tests/db/panel_auditoria.test.sql` (FR-015, FR-021) y
  `panel-roles.test.ts` (FR-018). Fallaron antes de la implementación.
- **T001 y T049:** `panel.nota_rechazo_max_caracteres` (280, 0–500, municipalidad, solo bajar) y
  `panel.respuesta_max_caracteres` (1000, 280–2000, municipalidad, solo bajar) en el catálogo y
  en el inventario de la 009. La migración nueva
  `migrations/20261217170000_parametros_panel.sql` sale del generador. No se editó la migración
  de parámetros ya aplicada. Los textos de esos parámetros quedaron en `es.ts` y `en.ts`.
- **T005:** `migrations/20261217171000_panel_base.sql`. El nombre `0012_panel_base.sql` de
  tasks.md solo marca el orden (ADR 0004). Crea `funcionarios`, `actividad_panel` y `auditoria`,
  y agrega `asignado_por` y `asignado_en` a `roles_funcionario`. Lectura ve los grupos y no los
  decide (D-55). La auditoría no tiene política de `UPDATE` ni de `DELETE` para `anon` ni
  `authenticated`. No se editó `migrations/20261217161000_huellas_y_grupos.sql`.
- **T006:** tres roles, sin `aprobador`.
- **T007 a T009:** `IdentidadFuncionarios` gana `inicio`, inicio de sesión, cierre, purga,
  demostración, invitación, reinicio del segundo factor y baja. La purga borra la fila de sesión
  en el adaptador. Better Auth propio queda en `packages/adapters-local`; el gestionado, en
  `packages/adapters-aws`. Las tablas de Docker están en `platform/docker/identidad.sql`, fuera
  de `migrations/`. La prueba de contrato de Amplify se salta si faltan las variables.
  `amplify.jsonc` no cambió: el tope de 12 horas del servicio es T014.
- **Verificación:** `pnpm lint`, `pnpm typecheck`, `pnpm test` (655 pasan, 69 omitidas),
  `pnpm test:db` (19 archivos, 315 pruebas), build del servidor, build de la web con
  `VITE_DIFUMINADO_FALSO=1` y `tests/despliegue/sin-difuminado-falso.sh`, y `pnpm test:e2e`
  (36 pasan). Una corrida anterior de e2e falló una prueba de axe porque el contexto de la
  página se destruyó al navegar; la repetición pasó.
- **Gitleaks:** el CI del PR #35 marcó tres literales de prueba en
  `packages/adapters-aws/src/identidad.test.ts` (`generic-api-key`, commit `c4db59b`). No son
  credenciales. La prueba ya no escribe ese literal junto a `password`, y las huellas de ese
  commit quedaron en `.gitleaksignore` porque el escaneo recorre el historial.

## 2026-12-17 — Lote B de la 004 (T010 a T017, US1)

Codex ejecutó el lote en `feat/004-lote-b-auth-mfa` para el [PR #36](https://github.com/obravecina/obravecina/pull/36).
Las pruebas de rutas, middleware, purga, configuración y navegador se subieron antes de
implementar. El PR se abrió en borrador. La siguiente historia queda pendiente.

- El panel exige contraseña y TOTP de seis dígitos. El alta muestra los códigos de recuperación
  una vez. Solo otra persona administradora de la misma municipalidad puede reiniciar el factor.
  El servidor registra el reinicio en la auditoría.
- Amplify Gen 3 y Better Auth local usan 43200 segundos para el vencimiento y la actualización.
  El panel consulta el rol y los límites vigentes en cada petición. La fila de actividad por
  funcionario vincula el inicio y el último uso a la sesión más reciente. El cron purga las
  sesiones vencidas o inactivas por el puerto de identidad, incluida la IP y el navegador.
- Tres migraciones nuevas incorporan parámetros, la vista de perfil con `security_invoker`
  y los hashes de recuperación de Amplify. El servicio gestionado cifra su parte del código.
  El adaptador añade una parte aleatoria y solo persiste el hash del código completo.
- La pantalla `/panel/entrar` incluye el aviso de privacidad en español e inglés, alta,
  recuperación y cierre. En macOS 12 la verificación local de Playwright usa el Chrome
  instalado con una configuración temporal.
- El [CI del código de US1](https://github.com/obravecina/obravecina/actions/runs/50119319215)
  pasó lint, tipos, Vitest (679 pruebas pasaron y 69 se omitieron), pgTAP (325),
  contratos Docker (27), build y arranque del servidor, build web con
  `VITE_DIFUMINADO_FALSO=1`, control de ausencia de difuminado falso, Gitleaks y dependencias.
  En Playwright pasaron 37 pruebas al primer intento y dos al repetirlas (accesibilidad de
  captura en español y rendimiento del difuminado). Se probó Better Auth local y se simuló
  Amplify. No se usaron credenciales de la nube ni se desplegó.

## 2026-12-17 — Lote C de la 004 (T018 a T025, US2 y US3)

Antigravity ejecutó el lote en `feat/004-lote-c-demo-obra` para el [PR #37](https://github.com/obravecina/obravecina/pull/37).
Las pruebas previas (`T018`, `T019`, `T022`, `T023` y `tests/db/panel_demo_obra.test.sql`) se
subieron primero y el PR se abrió en borrador antes de implementar. No se avanzó a `T026`, no se
unió a `main` ni se desplegó.

- **US2 (demostración y reinicio):** `POST /api/v1/panel/sesion/demostracion` valida que la cuenta
  sea la de demostración de una municipalidad marcada y no un funcionario de prueba; si no, cierra
  la sesión y responde 404 sin entregar cookie. El cron añade `reinicio_demostracion` (registrada
  en `server/src/arranque.ts`), que ejecuta `public.reiniciar_demostracion()` para restaurar los
  datos iniciales y la auditoría solo de la municipalidad de demostración, conservando la cuenta del
  botón y al funcionario de prueba (y sus roles). Un disparador en `public.municipalidades` impide
  cambiar `es_demostracion` después de crearla (`FR-027`). `Entrar.tsx` muestra el botón de
  demostración y la nota de reinicio; `Panel.tsx` muestra el aviso persistente mientras la sesión es
  de demostración y oculta/restringe `/panel/funcionarios` (demo) y `/panel/auditoria` (funcionario de
  prueba).
- **US3 (vista de obra):** `GET /api/v1/panel/obras` y `GET /api/v1/panel/obras/:obraId` filtran por
  la municipalidad de la sesión, leen las vistas de la 003 (`RepositorioResultados`), reaplican el
  mínimo de `opinion.minimo_publicar`, calculan los puntos activos sin foto aprobada en
  `panel.punto_sin_fotos_dias` y devuelven los cuatro contadores y la advertencia de grupo separado.
  Se agregaron `Panel.tsx`, `Obra.tsx`, `Preguntas.tsx`, `Propuestas.tsx` y `tipos.ts`, todos con
  claves en `apps/web/src/i18n/es.ts` y `en.ts`.
- **Catálogo y migraciones:** se añadieron `panel.punto_sin_fotos_dias` y `demo.reinicio_horas` al
  catálogo (con unidad `'dias'` en `Unidad`), al inventario de `tests/parametros/inventario.test.ts`
  y a los catálogos i18n, generando `migrations/20261217180000_parametros_panel_demo_obra.sql` y
  `tests/db/parametros_defecto.test.sql` sin editar migraciones previas. La migración
  `migrations/20261217180100_panel_demo_obra.sql` crea el disparador, `reiniciar_demostracion()` y
  las vistas `v_panel_obras`, `v_panel_puntos_obra` y `v_panel_grupos_obra`, todas con
  `WITH (security_invoker = true)`, sin `SECURITY DEFINER` y legibles solo por `service_role`.
  `RepositorioPanelPostgrest` y `RepositorioPanelAmplify` implementan los métodos nuevos sin sacar
  SDKs de `packages/adapters-*`.
- **Verificación local (Mac Intel / x64):**
  - `pnpm lint`: pasó (ESLint + Prettier).
  - `pnpm typecheck`: pasó en los 8 paquetes.
  - `pnpm --filter @obravecina/server build`: pasó (`dist/main.js`).
  - `VITE_DIFUMINADO_FALSO=1 pnpm --filter @obravecina/web build && bash tests/despliegue/sin-difuminado-falso.sh apps/web/dist`: pasó.
  - `pnpm test:db`: pasó (21 archivos, 339 pruebas pgTAP, incluida `panel_demo_obra.test.sql`).
  - `pnpm test`: 77 archivos aprobados (681 pruebas) y 6 omitidos; todas las pruebas del panel,
    contrato, cron y parámetros pasaron. Los 7 archivos fallidos son ajenos al panel: 5 por falta
    del binario `onnxruntime-node` `darwin/x64` (`metadatos`, `modelos-reales`, `tamano`,
    `capturas.revision`, `fr-014`) y 2 por timeout bajo carga paralela (`identidad.test.ts`, que al
    repetirse con `--testTimeout=20000` pasó 7/7, y `tests/carga/opiniones.test.ts`).
  - Playwright E2E: en macOS x64 sin `chrome-headless-shell` en caché, se corrieron las 3 suites del
    panel (`panel-entrar`, `panel-demostracion`, `panel-obra`) usando el Google Chrome instalado con
    una configuración temporal y `--workers=1`: **6/6 pasaron** (49,3 s). La suite completa E2E
    (incluidas pruebas con ONNX) y el resto de Vitest quedan respaldados por CI en el PR #37.

## 2026-12-18: Fallback SPA en compute y `--prebuilt` reproducible (`linux/arm64`)

- **Fallback SPA (`server/src/app.ts`, `server/src/main.ts`):** `crearApp()` conserva
  `basePath('/api')`. Se agregaron `leerIndiceSpa` (prioriza `path.resolve(process.cwd(), 'static/index.html')`
  en Lambda y cae a rutas relativas a `import.meta.url` en local) y `conFallbackSpa`, que sirve
  `index.html` (`200`, `text/html`, `Cache-Control: no-cache`) en pedidos `GET`/`HEAD` fuera de
  `/api` y `/health` cuyo último segmento no tenga extensión. Las rutas `/api/*` (incluido
  `/api/v1/detectores`), `/health/*`, archivos faltantes con extensión y métodos distintos de
  `GET`/`HEAD` siguen delegándose a la API.
- **Empaquetado `preview` (`scripts/desplegar-preview.sh`):** antes del build exporta
  `AMPLIFY_BACKEND_URL` y `AMPLIFY_BACKEND_PUBLISHABLE_KEY` desde
  `aws amplifygen3 backend info --app obravecina --env preview --profile obravecina --output json`.
  Después de `adapter-nodejs build` y antes de `deploy --prebuilt`:
  1. materializa `detect-libc`, `semver`, `onnxruntime-common` y `@img/colour` en
     `.amplify/compute/default/app/server/node_modules/` con `cp -rL`;
  2. copia los binarios `linux/arm64` de `onnxruntime-node` y elimina `linux/x64`;
  3. descarga `@img/sharp-linux-arm64` según la versión instalada de `sharp`, lee dinámicamente
     `optionalDependencies['@img/sharp-libvips-linux-arm64']` (sin versión fija) y copia ambos en
     `.pnpm/sharp@.../node_modules/@img/` y `.amplify/compute/default/app/server/node_modules/@img/`;
  4. copia `.amplify/static/index.html` a `.amplify/compute/default/static/index.html`;
  5. fija de forma idempotente `routes[1].fallback` (`^/.*$`) en `.amplify/deployment-manifest.json`
     a `{ "kind": "compute", "computeName": "default" }`;
  6. verifica `onnxruntime_binding.node`, `libvips-cpp.so*` y
     `.amplify/compute/default/static/index.html` antes de subir.
- **Límite de agente (principio XII; ADR 0006):** el script `scripts/desplegar-preview.sh` solo se
  editó y validó con `bash -n` y pruebas estáticas en `tests/despliegue/desplegar-preview.test.ts`;
  no se ejecutó ni se desplegó desde el agente.

## 2026-12-18: Panel municipal — Lote D (US4, T026–T032)

- **Dominio y catálogo (T026, T030):** se agregó `packages/domain/src/motivos-rechazo.ts` con la
  lista cerrada `MOTIVOS_RECHAZO` (`no_muestra_la_obra`, `datos_personales_visibles`,
  `contenido_inapropiado`, `duplicada`, `borrosa_o_mal_encuadrada`) y su prueba en
  `motivos-rechazo.test.ts`. Se añadieron `fotos.cuarentena_max_dias` (14, 7–14, municipalidad,
  `solo_bajar`) y `fotos.aviso_por_vencer_dias` (3, 1–7, municipalidad) al catálogo, a
  `tests/parametros/inventario.test.ts` y a los catálogos i18n, generando
  `migrations/20261218121000_parametros_panel_moderacion.sql` y `tests/db/parametros_defecto.test.sql`.
- **Base de datos y RLS (T028, T029):** se agregó `migrations/20261218121100_panel_moderacion.sql`
  con `capturas.motivo_rechazo`, `nota_interna`, `moderada_por` y `moderada_en`, la transición
  `aprobada -> retirada`, la validación de `nota_interna` frente a `panel.nota_rechazo_max_caracteres`,
  políticas RLS sobre `capturas` con `(select auth.uid())` y sin `SECURITY DEFINER` (`SELECT` para
  los tres roles de la municipalidad en `revisada` o recién moderada por el mismo funcionario;
  `UPDATE` solo para `moderacion` y `administracion`), el `GRANT UPDATE (estado_comentario)` en
  `opiniones` y las vistas `v_panel_cola_fotos`, `v_panel_captura` y `v_panel_grupo`
  (`security_invoker = true`, solo `service_role`). Para preservar el invariante de `003 FR-009`
  (`comentarios.test.sql`, ninguna vista de `public` expone columnas de comentario), los comentarios
  se leen directo de `public.opiniones` verificando la municipalidad por `v_panel_obras`.
- **Puertos, adaptadores y API (T027, T031):** se amplió `RepositorioPanel` en `packages/ports` (y
  `SesionFuncionario.credencial`, que nunca se serializa al cliente) y se implementaron los métodos
  de moderación en `RepositorioPanelPostgrest` (JWT HS256 `role: authenticated`, sin `rol`) y
  `RepositorioPanelAmplify` (cliente con `webTokenProvider` del funcionario, D-55). En
  `server/src/rutas/v1/panel.ts` se agregaron `GET /obras/:obraId/fotos` (orden FR-007),
  `GET /fotos/:capturaId/imagen` (proxy autenticado solo para `revisada`, respetando CSP
  `img-src 'self'`), `POST /fotos/:capturaId/aprobar` (con difuminado extra opcional vía
  `LienzoSharp` y limpieza de `aprobadas/` si pierde carrera 409), `POST /fotos/:capturaId/rechazar`
  (borrado previo con `AlmacenFotos.borrar` en `revisadas/` y `cuarentena/`; si falla devuelve 422
  sin confirmar ni auditar), `GET /obras/:obraId/comentarios`,
  `POST /comentarios/:opinionId/decidir` y `POST /grupos/:grupoId/decidir`. Todas las acciones
  exitosas insertan su entrada en `auditoria` vía `service_role`.
- **Interfaz bilingüe (T032):** se crearon `apps/web/src/panel/Fotos.tsx` (atajos `A`/`R`/`1`–`5`/`Esc`,
  5 motivos, nota interna con tope del catálogo y selección opcional de zonas extra) y
  `Comentarios.tsx`, se añadieron controles de decisión de grupo en `Obra.tsx` y se enlazaron en
  `Panel.tsx`, con estilos en `entrar.css` y todas las claves en `es.ts` y `en.ts`.
- **Verificación local (Mac Intel / x64):**
  - `pnpm typecheck`: pasó en los 8 paquetes.
  - `pnpm lint`: pasó (ESLint + Prettier).
  - `pnpm --filter @obravecina/server build`: pasó (`dist/main.js`).
  - `VITE_DIFUMINADO_FALSO=1 pnpm --filter @obravecina/web build && bash tests/despliegue/sin-difuminado-falso.sh apps/web/dist`: pasó.
  - `pnpm test:db`: pasó (**22 archivos, 354 pruebas pgTAP**, incluida `panel_capturas_roles.test.sql` y `comentarios.test.sql`).
  - Vitest (suites relevantes): `packages/domain/` + `apps/web/src/i18n/` (15/15 archivos, 224
    pruebas), `panel.moderacion.test.ts` (11/11), `panel.sesion.test.ts` (6/6), `cron.demo.test.ts`
    (5/5), `app.test.ts` (22/22), `segundo-factor.test.ts` (9/9), `sin-textos-fijos.test.ts` +
    `App.test.tsx` (9/9), `tests/parametros/` (3/3 archivos, 43 pruebas), `tests/despliegue/` +
    `tests/contrato/` (10/10 archivos, 69 pruebas), `packages/adapters-aws/` +
    `packages/adapters-local/` (12/12 archivos activos pasados, 5 omitidos por entorno). La suite
    completa y los 5 archivos dependientes de `onnxruntime-node` `darwin/x64` quedan respaldados por
    CI en el PR.

## 2026-12-18: Panel municipal — Lote E (US6 + US7, T033–T040)

- **Base de datos y RLS (T033, T035, T037):** se agregó
  `migrations/20261218123500_panel_auditoria_funcionarios.sql` con
  `public.anonimizar_auditoria(p_ahora timestamptz default now())` (sin `SECURITY DEFINER`,
  `set search_path = ''`, ejecución solo para `service_role`), el índice parcial
  `auditoria_pendiente_anonimizar_idx` y las vistas `v_panel_auditoria` y `v_panel_funcionarios`
  (`security_invoker = true`, solo `service_role`). `v_panel_auditoria` resuelve `obra_id` desde
  `detalle->>'obraId'` o mediante `left join` a `capturas`, `opiniones` y `grupos_sospechosos` sin
  exponer ninguna columna de comentario (`003 FR-009`). Se amplió `tests/db/panel_auditoria.test.sql`
  (27 pruebas: `FR-014`, `FR-015`, `FR-031`, `FR-032`, `SC-003`, `SC-009`) y se creó
  `tests/db/panel_aislamiento.test.sql` (21 pruebas: `FR-016`, `FR-017`, `FR-018`, `SC-001`,
  incluyendo reclamos `rol` falsificados en `request.jwt.claims`).
- **Puertos, adaptadores, cron y API (T034–T036, T038–T039):** se amplió `RepositorioPanel` en
  `packages/ports/src/index.ts` con `anonimizarAuditoria`, `auditoria`, `funcionarios`,
  `crearFuncionario`, `cambiarRol` y `darDeBajaFuncionario`, implementados en
  `RepositorioPanelPostgrest` y `RepositorioPanelAmplify` (y sus dobles en pruebas). Se exportó
  `tareaAnonimizarAuditoria` en `server/src/rutas/cron.ts` y se registró en `server/src/arranque.ts`.
  En `server/src/rutas/v1/panel.ts` se agregaron `GET /auditoria` (filtros `obraId`, `personaId`,
  `accion`; solo `administracion` o botón demo; sin rutas de edición ni baja),
  `GET /funcionarios`, `POST /funcionarios` (invitación), `PATCH /funcionarios/:id/rol` y
  `POST /funcionarios/:id/baja` (solo `administracion`, nunca demo ni `funcionarioPrueba`, ni sobre
  la propia cuenta; otra municipalidad responde 404; cada acción deja entrada de auditoría y los
  roles se leen de `roles_funcionario` en cada pedido), además de incluir `obraId` en `detalle` de
  las auditorías de moderación. Se escribieron primero las pruebas `panel.auditoria.test.ts` y
  `panel.roles.test.ts` (6 fallos iniciales esperados antes de implementar).
- **Interfaz bilingüe (T036, T040):** se crearon `apps/web/src/panel/Auditoria.tsx` (solo lectura,
  filtros por obra, persona y acción, soporte para entradas anonimizadas) y
  `apps/web/src/panel/Funcionarios.tsx` (listado, invitación, cambio de rol, reinicio de segundo
  factor y baja; oculta para la cuenta de demostración), enlazadas en `Panel.tsx`, con tipos en
  `tipos.ts`, estilos en `entrar.css` y todas las claves nuevas en `es.ts` y `en.ts`.
- **Verificación local (Mac Intel / x64):**
  - `pnpm typecheck`: pasó en los 8 paquetes.
  - `pnpm lint`: pasó (ESLint + Prettier).
  - `pnpm --filter @obravecina/server build`: pasó (`dist/main.js`).
  - `VITE_DIFUMINADO_FALSO=1 pnpm --filter @obravecina/web build && bash tests/despliegue/sin-difuminado-falso.sh apps/web/dist`: pasó.
  - `pnpm test:db`: pasó (**23 archivos, 389 pruebas pgTAP**, incluidas `panel_auditoria.test.sql` y
    `panel_aislamiento.test.sql`).
  - Vitest (suites relevantes): `panel.auditoria.test.ts`, `panel.roles.test.ts`,
    `panel.moderacion.test.ts`, `panel.sesion.test.ts`, `cron.demo.test.ts`, `app.test.ts`,
    `segundo-factor.test.ts`, `apps/web/src/i18n/`, `App.test.tsx`, `sin-textos-fijos.test.ts`,
    `tests/despliegue/`, `tests/contrato/`, `tests/parametros/`, `packages/domain/`,
    `packages/adapters-aws/` y `packages/adapters-local/` pasaron todos los archivos activos
    (`identidad.test.ts` e `identidad-sesion.test.ts` pasaron en corrida secuencial tras agotar el
    timeout de 5 s durante ejecución paralela con Docker; 5 archivos de contrato AWS/GCP omitidos por
    entorno). Los 5 archivos dependientes de `onnxruntime-node` `darwin/x64` quedan respaldados por
    CI en el PR.

## 2026-12-18: Panel municipal — Lote F (US5 + Polish, T041–T048, T050)

- **Dominio y base de datos (T041, T043, T044):** se creó `packages/domain/src/respuestas.ts` con
  las transiciones (`borrador` → `publicada` → `retirada`, irreversible), emisión exclusiva de
  `respuesta.publicada` al publicar, invalidación de la versión en inglés al editar el español,
  selección de texto público según `FR-030` y constructor del cuerpo del evento (`schema_version`
  1, sin nombre de funcionario), junto con `packages/domain/src/respuestas.test.ts` (16 pruebas).
  Se agregó `migrations/20261218133000_panel_respuestas.sql` con `municipalidades.publicar_en_ingles`
  (activa en demostración), las tablas `respuestas` y `eventos_salida` con RLS, el trigger
  `validar_respuesta()`, la función `publicar_respuesta(...)` (sin `SECURITY DEFINER`, ejecutada
  con la credencial del funcionario para que transición y evento queden en una sola acción atómica),
  las vistas `v_panel_respuestas` y `v_panel_capturas_aprobadas` (`security_invoker = true`, solo
  `service_role`) y la actualización de `reiniciar_demostracion()`, verificadas con 41 aserciones
  pgTAP en `tests/db/panel_respuestas.test.sql`.
- **Puertos, adaptadores y API (T042, T045):** se amplió `RepositorioPanel` en `packages/ports/src/index.ts`
  y sus implementaciones en `RepositorioPanelPostgrest` y `RepositorioPanelAmplify` (más los dobles
  de pruebas) con lectura/edición/publicación/retiro de respuestas, citas/capturas aprobadas y
  configuración de inglés. En `server/src/rutas/v1/panel.ts` y `server/src/arranque.ts` se sumaron
  las rutas `GET /obras/:obraId/respuestas`, `GET /obras/:obraId/respuestas/opciones`,
  `POST /obras/:obraId/respuestas`, `PATCH /respuestas/:respuestaId`,
  `POST /respuestas/:respuestaId/traducir` (con `LlmProvider` bajo demanda, nunca al guardar
  borrador), `POST /respuestas/:respuestaId/aprobar-ingles`,
  `POST /respuestas/:respuestaId/publicar`, `POST /respuestas/:respuestaId/retirar` y
  `PATCH /configuracion/ingles`, respaldadas por `server/src/rutas/v1/panel.respuestas.test.ts`
  (14 pruebas; 13 en rojo antes de implementar las rutas).
- **Interfaz bilingüe y Polish (T046, T047, T048):** se creó `apps/web/src/panel/Respuestas.tsx`,
  enlazada desde `Obra.tsx` y `Panel.tsx` (más las 5 nuevas acciones en `Auditoria.tsx`), estilos en
  `entrar.css`, tipos en `tipos.ts` y todas las claves en `es.ts` y `en.ts` (incluyendo las
  etiquetas exactas `"Machine translation approved by the municipality"` y `"Published in Spanish"`).
  Se creó `tests/e2e/panel-a11y.spec.ts` (`FR-020`) y se amplió `apps/web/src/i18n/catalogos.test.ts`
  (`FR-019`, `FR-030`).
- **Verificación local (T050 automatizado, Mac Intel / x64):**
  - `pnpm typecheck`: pasó en los 8 paquetes.
  - `pnpm lint`: pasó (ESLint + Prettier).
  - `pnpm --filter @obravecina/server build`: pasó (`dist/main.js`).
  - `VITE_DIFUMINADO_FALSO=1 pnpm --filter @obravecina/web build && bash tests/despliegue/sin-difuminado-falso.sh apps/web/dist`: pasó.
  - `pnpm test:db`: pasó (**24 archivos, 430 pruebas pgTAP**, incluida `panel_respuestas.test.sql`).
  - Vitest (suites activas): 45 archivos / 494 pruebas pasaron en dominio, rutas del panel (incluida
    `panel.respuestas.test.ts`), cron, middleware, `app.test.ts`, `contenedor.test.ts`, `i18n/`
    (`catalogos.test.ts`), `App.test.tsx`, `sin-textos-fijos.test.ts`, `tests/contrato/`,
    `tests/despliegue/` y `tests/parametros/`; en `packages/adapters-aws/` y
    `packages/adapters-local/` pasaron 11 archivos activos (`identidad.test.ts` 7/7 e
    `identidad-sesion.test.ts` 1/1 incluidos; 5 archivos de contrato AWS/Docker omitidos por entorno).
  - Playwright e2e y pruebas dependientes de `onnxruntime-node` `darwin/x64`: en esta máquina no
    estaba descargado el binario de Chromium en la caché de `ms-playwright`; ambas baterías quedan
    respaldadas por CI en el PR. `SC-004` y `SC-007` quedan pendientes de anotación manual con
    personas sobre la semilla.

## 2026-12-18 — Fases 7 y 8 de la 005 (T048 a T058)

Rama `005-puntos-propuestos`. Cierra la 005: 58 de 58 tareas.

- **US5:** `desactivar`, `reactivar` y `PUT puntos-max-activos` en el panel, con la auditoría
  `punto.desactivado`, `punto.reactivado` y `configuracion.cambiada` (valor anterior y nuevo). La regla
  del máximo vive en `packages/domain/src/propuestas.ts`.
- **T053:** migración `20261219003000_propuestas_reinicio_demo.sql`: el reinicio de la demostración
  borra propuestas, cupos y valores por obra de su municipalidad.
- **Nota de relevo (T057):** `pnpm lint`, `pnpm typecheck` y `pnpm test:db` pasan. En esta máquina no hay
  Chromium de Playwright, así que `pnpm test:e2e` no corrió (`panel-propuestas`, `propuesta-a11y`,
  `propuesta-privacidad` y el cambio de `panel-obra`) y queda para CI. Las 3 fallas de
  `capturas.revision.test.ts` (onnxruntime) ya existían en `a1e8850`. Queda pendiente la anotación
  manual de SC-004 y SC-007 con personas.

## 2026-12-19 — Fases 7 a 9 de la 006 (T071 a T085)

Rama `006-preguntas-codigo-caso`. Cierra la 006: 85 de 85 tareas (sin la historia 7, FR-015, D-90).

- **US5 (T071 a T074):** `POST /v1/casos/reaccion` con el código en el cuerpo. Solo acepta la última
  respuesta de un caso `respondido` sin reacción; cualquier otro caso responde `409 no_disponible`.
  `DetalleCaso` muestra «Me sirvió» y «No me sirvió», el modo de solo lectura de un caso cerrado y
  «Hacer una pregunta nueva»: el código del caso anterior pasa por `sessionStorage`, nunca por la URL.
  «Mis casos» ahora tiene «Ver mi caso» por cada caso conocido.
- **US6 (T075 a T077):** pruebas de ausencia de contacto en la ruta (`casos.sin-contacto.test.ts`) y en
  el formulario (`Preguntar.test.tsx`). El validador exacto y el formulario ya cumplían: sin cambios.
- **Cron (T078, T079):** tarea `casos` (cierre sin reacción, borrado de casos vencidos y de cupos de
  días anteriores), registrada solo si existe `v1.casos`. No hay otro cron ni otra llamada del workflow.
- **Reinicio de la demostración (T080, T081):** migración `…4800` y `tests/db/casos_demo.test.sql`.
  Vuelve a sembrar ocho casos en la obra de la demostración con los códigos `DMXA-2345-6789` a
  `DMXH-2345-6789`; las semillas de la `…4700` están en otra municipalidad de ejemplo.
- **Desvío:** el reinicio no borra `cupos_caso`, porque los cupos son anónimos y no se pueden separar
  por municipalidad (D-74, SC-005). Los borra la tarea `casos` al día siguiente.
- **Trazabilidad (T083):** todo FR-001 a FR-029 (salvo FR-015) y SC-001 a SC-009 aparece en el nombre de
  una prueba, salvo SC-007 (mediana de 3 días hábiles hasta la respuesta aprobada): es una medición con
  personas y queda para la anotación manual del piloto.
- **Nota de relevo (T084):** `pnpm lint`, `pnpm typecheck` y `pnpm test:db` pasan. No se corrieron
  `pnpm test:e2e` ni `pnpm test:docker --grep SC-001` en esta máquina: quedan para CI. Las fallas de
  `onnxruntime-node` y `tsx` que ya existían siguen igual.

## 2026-12-19 — Fases 7 y 8 de la 007 (T070 a T089)

Rama `007-pagina-publica`. Cierra la 007: 89 de 89 tareas.

- **US5, marco insertable (T070 a T081):** `puntoPorDefecto` en el dominio (Q5). Build aparte del marco como
  script clásico (IIFE) más `insertar.css` (`apps/web/vite.insertar.config.ts`, `configInsertar()`), después
  del build de la app para que no entre al precaché; el service worker lo deja fuera de la navegación
  (`denylist`) y de `globIgnores`. Los textos salen de `insertar.*` en `es.ts` y `en.ts`, extraídos a
  `textos.generados.ts` por `pnpm i18n:insertar` (el build y `dev` lo corren antes). `conFallbackSpa` sirve
  `/insertar/obras/{cui}` con la CSP del marco y la caché `publica.actualizacion_max_min·60`; la página completa
  sigue con `frame-ancestors 'none'`. La CORS `*` de `/api/v1/publica/*` ya estaba desde la T036. El cuadro
  del panel con el código `<iframe>` ya estaba desde la T034.
- **Peso (SC-004, T072):** `tests/build/insertar-peso.test.ts` construye el marco con `configInsertar()` y
  exige HTML + JS + CSS < 70 KB, vista del peor caso < 30 KB y suma < 100 KB (estricto), sin `react`,
  `i18next` ni `type="module"`.
- **Vista previa en redes (T082, FR-016):** `server/src/publica/og.ts` y `conFallbackSpa(api, html, opciones)`.
  Sin instantánea, sin repositorio o con la base caída, el HTML es idéntico al de la SPA.
- **Polish (T083 a T089):** `docs/insertar-marco.md`; prueba de `PaginaObra` sin mapa, ONNX ni panel en su
  carga inicial y axe en ES y EN (`a11y.test.tsx`); el humo del servidor compilado pide `/insertar` y la API
  pública (el CI construye antes la web); `SC-003` se agregó al nombre de una prueba de frescura.
- **Aviso (D-107):** `pnpm demo:fotos` solo genera las imágenes sintéticas en el almacén local. En un entorno
  desplegado el time-lapse de demostración queda con cuadros sin imagen tras cada reinicio, hasta que se suban
  imágenes de demostración por el camino normal de aprobación.
- **T005:** la fila de la 007 en «Uso del skill aws-amplify» se agregó en este PR (arriba).
- **Pendiente manual:** SC-001 (LCP con Lighthouse, quickstart fila 20) se mide a mano y se anota aquí.
- **Desvíos:** (1) el puerto de la fuente oficial de la 008 todavía no existe; SC-002 usa el centinela de la
  T059. (2) `axe-core` se resuelve desde `@axe-core/playwright` en `a11y.test.tsx`, sin dependencia nueva en
  `apps/web`. (3) `tests/e2e/insertar.contrato.spec.ts` simula la API con sus cabeceras CORS: las cabeceras
  reales las prueba `server/src/app.insertar.test.ts`.
- **Nota de relevo:** `pnpm test:e2e` no corrió en esta máquina (sin Chromium de Playwright): el contrato del
  marco queda para CI. Las fallas de `onnxruntime-node` y `tsx` que ya existían siguen igual.

## 2026-12-19 — Fases de la 008 (T001 a T107)

Rama `008-api-webhooks`. Cierra la 008: 107 de 107 tareas.

- **Base (T001 a T026):** V-1 primero. Amplify rechazó `create role` y `set local role` desde
  `amplify_admin`, así que D-113 se ajustó: la API entra como `anon` con funciones `SECURITY INVOKER`
  (`guardar_obra_api` recibe la clave en claro, calcula `sha256` en SQL y fija `obravecina.clave_hash`).
  Las políticas de `anon` en `obras` y `fichas_obra` exigen `auth.uid() is null` y
  `api_municipalidad() is not null` en `INSERT` y `UPDATE`; `DELETE` queda negado. Migraciones
  `…6000` a `…6900`, con pgTAP; `reiniciar_demostracion()` borra lo de la 008 sin emitir eventos.
- **Dominio y puertos (T027 a T064):** RFC 9457 con punteros JSON, validación de áreas GeoJSON,
  `ObraEntrada` con hash canónico, SSRF con parser IPv4/IPv6 propio, firma HMAC con doble `v1` en
  rotación, cifrado AES-256-GCM de secretos, claves `ovk_`. Puertos y adaptadores (memoria, PostgREST,
  Data API), colas (memoria, proceso, en línea) y middleware de clave y de límites.
- **US1 a US3 (T065 a T089):** `PUT /v1/obras/{cui}` con `If-Match`; lecturas por CUI que proyectan la
  instantánea pública; suscripciones, los cinco eventos, despachador y pantalla de envíos.
- **US4 y US5 (T090 a T101):** carga CSV por tramos de 100 filas (500 obras en la prueba de SC-006);
  OpenAPI 3.1 en `/api/v1/openapi.json` y comprobador de compatibilidad contra la copia congelada.
- **Polish (T102 a T107):** guía `docs/integracion/README.md`; humo del servidor con el contrato.
- **Seguridad (T104):** ninguna migración de la 008 usa `SECURITY DEFINER` (solo dos comentarios que
  dicen «sin»). Las claves `ovk_` del repositorio son de demostración. `pg` solo en
  `packages/adapters-local` (desde la 001, para la identidad local) y `undici` solo en `server`
  (`server/src/webhooks/`); `adapters-aws` ya no depende de `db-js` ni de `pg`.
- **Trazabilidad (T102):** cada FR-001 a FR-027 y SC-001 a SC-004, SC-006 a SC-008 está en una prueba
  de la 008 (los pgTAP y las de Vitest citan el ID). SC-005 (seguir la guía desde cero) queda para la
  anotación manual con una persona que no conozca el proyecto.
- **Gate (T107):** `pnpm lint`, `pnpm typecheck`, `pnpm build` y `pnpm test:db` (54 archivos, 979
  pruebas) pasan; `adapter-nodejs build --route /api` termina en 0. `pnpm test`: 2088 pasan y 6 fallan,
  todas ajenas a la 008 (falta el binario de `onnxruntime-node` y `tsx` en esta máquina; la de
  opiniones de la 004 es de tiempo y pasa sola). Sin Docker en marcha no corrieron `pnpm test:docker`
  ni `aws amplifygen3 local db lint` (el stack local no estaba arriba); quedan para CI.
- **Humo del servidor:** `tests/despliegue/humo-servidor.sh` no puede arrancar el bundle en esta
  máquina por el mismo binario de `onnxruntime-node`; la sintaxis del script está comprobada. Corre en CI.
- **Pendiente de Marco:** V-1 en el preview (quickstart 0.4) y SC-005. Las tres claves nuevas de
  parámetros quedan anotadas en `specs/008-api-webhooks/checklists/requirements.md` para la 009.

## 2026-12-20 — Fases de la 009 (T001 a T099)

Rama `009-configuracion-instalacion`. Cierra la 009: 99 de 99 tareas (T006 y T007 las corrió Marco
en `preview` el 2026-12-20).

- **Verificaciones (T001 a T005):** V-2 y V-3 primero, en local. V-2 falló y se paró el trabajo de
  AWS hasta corregirlo (abajo). V-3 pasó: permisos por columna sin vista pública.
- **Base (T008 a T053):** catálogo con `fotos.aprobadas_tras_cierre_dias` y
  `punto.nombre_max_caracteres`; perfiles de país (`config/paises/*.json`, `pnpm paises:validar`) y
  su registro generado; migraciones `…7000` a `…7700` con pgTAP; resolver de herencia con vectores
  compartidos entre el dominio y SQL (`pnpm parametros:herencia`); puertos y adaptadores.
- **US1 a US4 (T054 a T075):** `pnpm obravecina:instalar` (primer operador, códigos 0 a 5, enlace
  mostrado una sola vez); panel de operación con cookie propia `ov_operacion`; municipalidades
  (la marca de demostración es inmutable); **aislamiento del operador**: sin acceso a opiniones,
  comentarios, preguntas, casos ni fotos sin aprobar (RLS y permisos por columna, con
  `operador_aislamiento.test.sql`); reinicio de factor con motivo y canal de verificación.
- **US5 a US7 (T076 a T092):** configuración por niveles (país, instalación, municipalidad, obra,
  punto) con rango, sentido de privacidad y auditoría del valor anterior y el nuevo; perfil de Perú
  en lugar de `America/Lima` y de las emergencias fijas; conservación de fotos por la tarea
  `fotos_conservacion` del cron, cola con «Por vencer» y aviso de borrados en el time-lapse.
- **Polish (T093 a T099):** `pnpm parametros:buscar-numeros` (en el CI) recorre `specs/00[1-8]*/spec.md`
  y falla si el valor por defecto de un parámetro aparece con su unidad sin su clave. Encontró 59:
  47 ahora citan su clave, y 6 ocurrencias distintas (12 apariciones) están permitidas con motivo
  (metas medidas como «10 segundos», plazos del piloto, la sesión antigua de 7 días), sin cambiar
  ningún requisito.
- **V-2 (segundo factor):** falló en local. Tras el TOTP el `access_token` no trae `aal` ni `amr` y
  `/auth/get-session` no marca el paso del factor. Con la aprobación de Marco, `IdentidadAmplify`
  usa `user.twoFactorEnabled` y revoca las demás sesiones al activar el factor; pasa en local. **En
  `preview`: PASA (Marco, T006/T007; ver cierre abajo).**
- **V-3 (permisos por columna):** pasó en local; `anon` lee solo las columnas de valor y el `upsert`
  de 005 necesitaba el `grant update` de la clave (ya en `…7400`). `local db lint`: 39 avisos, ninguno
  nuevo.
- **V-4 (comando de instalación):** pasó en local con Docker (códigos 0, 3 y 5). En el stack local de
  Amplify la base ya tenía operadores y dio 3; el camino de alta se probó con la lectura simulada.
  **En `preview`: PASA (Marco, T006/T007; ver cierre abajo).**
- **Desvíos:**
  - La migración `…7700` (`conservacion_borrado_captura`) no estaba planeada: la tarea de cron
    necesitaba `delete` sobre `capturas` y que `respuestas.captura_id` quedara en `null`.
  - `…7500` (`conservacion_fotos`) se ajustó en el último commit de US7; `pnpm test:db` la
    comprueba con todo el conjunto.
  - `crearContenedor()` ahora valida solo los puertos que el comando usa.
  - `tests/parametros/generador.test.ts` esperaba cuatro archivos y el generador escribe cinco
    (suma `paises.json`): se corrigió la prueba.
- **Seguridad (T096):** ninguna migración `…7000` a `…7700` usa `SECURITY DEFINER` ni
  `CREATE ROLE` (solo un comentario que dice «Sin»); `instalar.ts` solo escribe por `deps.escribir`
  y no guarda el enlace en archivos ni en registros; `auditoria_instalacion` no tiene columna de IP;
  `@aws-amplifygen3/*` solo está en `packages/adapters-aws`.
- **Trazabilidad (T095):** cada FR-001 a FR-024 y SC-001 a SC-004 y SC-006 a SC-008 aparece en una
  prueba (SC-004 se agregó al caso de guardar con auditoría). **SC-005** (una administradora
  encuentra y cambia un parámetro en menos de 1 minuto) queda para anotar a mano tras cronometrar a
  una persona que no conozca el panel.
- **Gate (T099):** `pnpm lint`, `pnpm typecheck` y `pnpm build` pasan; `pnpm test:db` (63 archivos,
  1231 pruebas), `pnpm test:docker` (111 pruebas), `parametros:generar --check`, `paises:validar`,
  `parametros:herencia --check` y `parametros:buscar-numeros` pasan; `adapter-nodejs build --route /api`
  termina en 0. `pnpm test`: 3377 pasan y 7 fallan, todas ajenas a la 009: falta el binario de
  `onnxruntime-node` (`edge-blur`, `capturas.revision`, `fr-014`), y `tamano.test.ts` y la carga de
  opiniones son de tiempo y pasan solas. `aws amplifygen3 local
db lint` no corrió en esta pasada (stack local apagado; la última medición es la de V-3); queda
  para CI.
- **Pendiente de Marco:** SC-005; confirmación legal de
  los plazos `fotos.*` en el piloto; la lista de scripts que solo él corre ya incluye
  `obravecina:instalar` en el ADR 0006 y en `CLAUDE.md`.

- **Cierre en `preview` (T006 y T007, Marco, 2026-12-20):** deployment `9ajmdtjm16`, 8 migraciones
  hasta `…7700`, `/health` 200. V-2: primer ingreso, alta manual de TOTP y acceso confirmados. V-4:
  código 0 y luego 3. Requisito operativo descubierto: Amplify Gen 3 no expone `SecretKey` en
  `backend info`, así que `pnpm obravecina:instalar` contra un backend desplegado necesita
  `OBRAVECINA_NUBE=aws`, `OBRAVECINA_URL_PUBLICA` y firma SigV4.
- **Diferido fuera de la 009:** alineación de estilos con el prototipo
  (`https://claude.ai/artifact/UH3FZk5qkNupQy9rY5iLCB#citizen`); código QR en el cliente y botón
  Copiar, y espaciado, en el alta de TOTP de `/operacion/entrar`; cambio de contraseña propia en el
  primer ingreso; además de SC-005 y la confirmación legal de `fotos.*`.

## 2026-12-20 — Fases de la 010, Lote 1 (T001 a T019)

Rama `010-experiencia-ui-prototipo`. Base visual: iconos, tokens, tipografías y componentes base.

- **Limpieza de la 009 (T001, T002):** el cierre queda en 99 de 99 tareas y V-2, V-4 y la lista de
  pendientes de Marco ya no esperan T006 y T007.
- **Iconos (T003 a T008):** del kit de marca solo entran los tres archivos sin texto
  (`icono.svg`, `icono-fondo-oscuro.svg`, `icono-512.png`); el nombre «ObraVecina» va siempre como
  texto vivo (`t('app.nombre')`). `pnpm iconos:generar` (con `--check` en el CI, compara píxeles)
  produce `icono-192.png`, `icono-maskable-512.png` (a sangre, glifo al 80 %), `apple-touch-icon.png`
  (180 px opaco) y `favicon.ico` (16 y 32 px) con `sharp` y un escritor ICO propio. El manifiesto
  usa `theme_color: '#071A3A'` y `background_color: '#F5F7FB'`.
- **Licencias (T009, FR-030):** el icono es obra del proyecto, bajo Apache-2.0. Las tipografías
  Space Grotesk, Inter y Noto Sans Mono (paquetes `@fontsource-variable/*`, autor del paquete
  Google Inc.) son SIL OFL 1.1; ninguno tiene scripts de instalación. Créditos en el README.
- **Tipografías (T010, T015):** los paquetes no traen CSS por subconjunto, así que
  `estilos/fuentes.css` declara solo los `@font-face` latinos y `fuentes.ts` lo importa; no hay
  ninguna llamada a servicios de tipografías.
- **Tokens y componentes (T011 a T018):** `tokens.css`, `base.css` (foco de 2 px, colores forzados,
  movimiento reducido, `.solo-lectores`), `componentes.css` y los 14 componentes de
  `componentes/ui/`. `Cabecera`, `Pie` y `Marca` entran en `Vecinos`; `Panel`, `Operacion` y
  `PaginaObra` usan `Marca`. Claves nuevas `ui.*`, `pie.*` y `publica.demostracion.franja`.
  `Enlace` gana `className` y `actual` (`aria-current="page"`).
- **Desvíos de las pruebas:** `sin-colores-literales.test.ts` exceptúa `panel/entrar.css` (paleta
  verde heredada; se migra con el alta del Lote 2) y `insertar/estilos.css` (otro build, sin acceso
  a `tokens.css`); `mapa.css` ya usa tokens. `sin-servicios-externos.test.ts` cubre solo servicios
  externos; la revisión de términos vetados se corre en local antes del PR.
- **Peso de las fuentes precacheadas (meta ≤ 150 KB):** 3 archivos `.woff2` latinos, 102 764 bytes
  (100,4 KiB): Inter 48 368, Noto Sans Mono 32 108 y Space Grotesk 22 288.

## 2026-12-20 — Fases de la 010, Lote 2 (T020 a T030)

Alta del doble factor compartida entre `/panel/entrar` y `/operacion/entrar` (incluido el alta tras
un reinicio de factor).

- **`AltaTotp` (T027 a T029):** arma la URI `otpauth://` en el cliente, dibuja el QR como un solo
  `<path>` SVG de 200 × 200 con margen blanco de 4 módulos y ofrece «¿No puedes escanear?» con la
  clave en grupos de 4 y Copiar. La clave vive solo en el estado del componente. Claves `altaTotp.*`
  nuevas; se retiran `panel.configurar` y `operacion.entrar.configurar`.
- **`uqr` (T026, T030):** 0.1.3, MIT, sin dependencias, cargada con `import()`. Queda en su propio
  fragmento (`assets/dist-*.js`, 10 070 bytes) fuera del de entrada; `pnpm fragmentos:verificar`
  (en el CI tras el build) lo comprueba con `dist/.vite/manifest.json` (`build.manifest`). El
  fragmento sí entra al precaché (+10 KB) para que el alta funcione sin conexión tras la primera
  visita.
- **Servidor (T020, T025):** el middleware de `operacion` y de `panel` ya enviaba `Cache-Control:
no-store`; no se tocó. Se agregaron las pruebas de las dos `202` (`configurar` y `codigo`): sin
  `Set-Cookie` y con el cuerpo exacto.
- **Service worker (T024):** prueba de que ninguna ruta atiende `*/sesion`.
- **Pendiente de Marco:** medir SC-003 a mano en el stack local (alta con una app autenticadora real).

## 2026-12-20 — Fases de la 010, Lote 3 (T031 a T050)

Portada con obras reales, franja de demostración y guía «Cómo funciona».

- **Lista pública (T034, T042):** `GET /api/v1/publica/obras` sale solo de `instantaneas_publicas`
  (misma RLS de `anon` que `leer`), de 12 en 12 (`POR_PAGINA`), por CUI ascendente y con cursor
  `desde` validado con los patrones de `identificadorObra` de los perfiles registrados. Pide 13 filas
  al repositorio para saber si hay `siguiente`. Lleva el `Cache-Control` de la 007, sin `ETag` ni
  cookies. No toca `/v1/obras/*` ni `openapi.v1.json` (el resumen de la 008 no trae `demostracion`).
- **`listar` (T038, T040, T041):** puerto nuevo en `RepositorioPaginaPublica`; implementado en
  memoria, PostgREST y `adapters-aws` (ver la fila del skill). Las filas devueltas no traen las marcas
  de control: `sucia` vale `false` y `suciaDesde` `null`, porque ni se piden.
- **`demostracion` (T039, T041):** `entradaInstantanea` lee `municipalidades.es_demostracion` y
  `armarInstantanea` lo copia a `obra.demostracion`; `vistaPublica` lo devuelve como `false` si la
  instantánea es anterior a la 010 (esquema de `datos` sigue en 1). Sin migraciones: una prueba
  (`sin-migraciones-010.test.ts`) compara `migrations/` con `main`.
- **Cliente (T046 a T048):** `Inicio` (buscador con el patrón del perfil, tarjetas, «Ver más»,
  `Vacio` y `Aviso` sin conexión), `FranjaDemostracion` arriba del `h1` de la obra y `ComoFunciona`
  en `Vecinos` (5 pasos, salvaguardas con `numeroVigente`, glosario en `<dl>` y «Pruébalo» con hasta 3
  obras de demostración). `publica.demostracion.franja` pasó a «Municipalidad de demostración ·
  datos ficticios». Se agregó «Cómo funciona» a la navegación de `Vecinos`.
- **Textos y estilos:** todo sale de `es.ts`/`en.ts` (`inicio.*`, `como.*`). No se escribió CSS nuevo:
  las clases usan lo del Lote 1 y el diseño fino queda para los lotes 4 y 5.
- **Service worker:** `uqr` sigue dentro del precaché (`assets/dist-*.js`, sin `globIgnores`).
  `dist/.vite/manifest.json` queda fuera: `globPatterns` no incluye `.json` y `sw.js` no lo nombra.

## 2026-12-20 — Fases de la 010, Lote 4 (T051 a T060)

Vistas públicas con los tokens y los componentes base. Sin cambios de lógica, de servidor ni de
migraciones.

- **Hoja nueva `estilos/vistas.css` (T052 a T058):** una sola, importada en `main.tsx` después de
  `componentes.css`. Todo cuelga de `.vecinos` (el contenedor de `Vecinos` y de `PaginaObra`), así el
  panel y la operación del Lote 5 no heredan nada. Solo `var(--…)`; campos de formulario con
  `font-size: max(1rem, 16px)` y `min-height: var(--alto-tactil)`; botones sin clase, escala de
  opinión y temas como píldoras con `aria-checked`; rejilla de 1, 2 y 3 columnas a 600, 900 y 1250 px.
- **`PaginaObra` (T053):** `Cabecera` y `Pie` en lugar de la cabecera propia, `ChipCui` e `Insignia`
  de obra terminada, cifra grande con `avance_pct`, `BarraAvance`, línea de tiempo con
  `plazo.inicio` y `fin`, y cuadrícula de datos. Las clases `publica-*` que usa el código ahora sí
  tienen estilo; no quedó ninguna sin uso.
- **Otras vistas:** `Vacio` en `/mapa`, `/casos`, `/propuestas`, `/pendientes` y preguntas
  frecuentes; `Aviso` en estados de carga y error; `Aviso tono="error"` en `Emergencia`; preguntas
  frecuentes como `<details>` (acordeón) en la obra y en `/obras/:cui/preguntas-frecuentes`. Los
  estilos en línea de `Captura`, `PantallaPunto` y `MapaPropuesta` pasan a clases; el ancho del
  relleno de `BarraAvance` sigue en línea (posición calculada).
- **Accesibilidad (T051):** axe (críticas y serias) en es y en sobre preguntar, preguntas
  frecuentes, mis casos, denuncia, emergencia, opinión, aviso de privacidad, privacidad, pendientes
  y mis propuestas. Quedan fuera del axe automático `/mapa`, `/p/:codigo` y `/obras/:cui/proponer`
  (MapLibre y la captura no corren en happy-dom).
- **Pendiente de Marco (T059):** la revisión visual a 320, 360 y 1280 px y con zoom 200 % no se hizo
  en esta sesión (sin navegador). El contraste se cubre con las pruebas de `tokens`, y el CSS usa
  solo pares permitidos. `className="insignia"` queda en `panel/Preguntas.tsx` (Lote 5).
- **Precaché:** 23 entradas, 2 359,80 KiB (+7,3 KiB sobre el Lote 3). `uqr` sigue dentro y
  `dist/.vite/manifest.json` fuera. Sin dependencias nuevas ni dominios externos de tipografías.

## 2026-12-20 — Fases de la 010, Lote 5 (T061 a T072)

Panel municipal y operación con los tokens y los componentes base. Sin migraciones, sin
dependencias nuevas, sin cambios de servidor ni de rutas.

- **Hojas (T071):** `estilos/administracion.css` (nueva) trae lo compartido y cuelga de
  `.zona-admin`; `panel/entrar.css` se reescribió con `var(--…)` y cuelga de `.panel-acceso`. Se
  quitó `/panel/entrar.css` de `PENDIENTES_DE_MIGRAR` en `sin-colores-literales.test.ts`. Nada toca
  `.vecinos`. Campos con `font-size: max(1rem, 16px)`, `min-height: var(--alto-tactil)`, foco de 2 px
  (de `base.css`) y `prefers-reduced-motion` también de `base.css`.
- **Panel (T065 a T070):** `NavPildoras` reemplaza `panel-nav` (`panel/seccion.ts` elige la sección
  de ruta más larga; las obras caen en «Obras»); `Aviso` para la franja de demostración; `Boton`
  en «Cerrar sesión»; `ChipDatoOculto` sobre la pregunta de la cola y del detalle y sobre el
  comentario; `BotonCopiar` en el fragmento para insertar (el `textarea` sigue de solo lectura;
  clave nueva `panel.obra.insertar.noCopiado`); `Insignia` en lugar de `panel-insignia` en fotos,
  respuestas, funcionarios, claves y envíos; `className="insignia"` de `Preguntas` desaparece.
- **Borrador de IA (FR-026):** `Insignia` tono IA + modelo + fecha. La respuesta del panel hoy solo
  trae esos dos campos si el servidor los incluye, así que el tipo los declara opcionales y se
  muestran solo si llegan. No hay fuentes, citas ni verificación.
- **Desvío:** los botones `className="secundario"` de las pantallas del panel siguen siendo
  `<button>` nativos; se estilizan con `.zona-admin` en vez de migrarlos uno a uno a `Boton`
  (riesgo de tocar muchos manejadores sin ganancia visible). `Boton` se usa en las cabeceras. Tampoco se usó `Tarjeta` en fotos, claves ni envíos: siguen con `panel-foto-tarjeta`, ahora con tokens. `PantallaConfiguracion` no cambió de código; hereda el estilo de `.zona-admin`.
- **Operación (T072):** `<main class="zona-admin operacion-marco">`, `Boton` en «Cerrar sesión» y
  `NavPildoras` en el inicio. `Operacion` y `Entrar` ya no importan `panel/entrar.css`: usan
  `estilos/administracion.css`. Sin datos ni rutas nuevas; `AltaTotp` conserva su `uqr` diferido.
- **Aislamiento (T061):** `operacion/aislamiento-ui.test.ts` recorre las importaciones (estáticas,
  dinámicas y CSS) desde `Operacion.tsx` y exige que ninguna caiga en `panel/`, `publica/`, `caso/`,
  `opinion/` ni `propuesta/`.
- **Pruebas nuevas (T062 a T064):** `panel/estilos-panel.test.tsx` (nav con `aria-current`, chip de
  dato oculto, borrador de IA sin «fuentes», «citas» ni «verificado»).
- **Pendiente de Marco:** T059 (revisión visual a 320, 360 y 1280 px y zoom 200 %; `/mapa`,
  `/p/:codigo`, `/obras/:cui/proponer`), SC-003 (app autenticadora real) y mirar `/panel` y
  `/operacion` en navegador. Tampoco se han hecho T073, T075, T076, T077 (`test:db`,
  `iconos:generar --check`, gitleaks) ni T078 (push y PR).
- **Precaché:** 23 entradas, 2 363,16 KiB. `uqr` sigue en `assets/dist-*.js` dentro del precaché y
  `dist/.vite/manifest.json` queda fuera.

## 2026-12-20 — Fases de la 010, cierre local (T073 a T077)

Resumen de la 010 antes del PR. Sin código de aplicación nuevo en este paso.

- **Decisiones:** `GET /v1/publica/obras` en la familia pública de la 007 (D-150); `demostracion`
  dentro de `obra` (D-151); página fija de 12 (D-152); chip del marcador único de dato oculto
  (D-157); borrador de IA con etiqueta, modelo y fecha (D-158).
- **Choques C-1 a C-6** (detalle en «Choques con los contratos de 001–009» del plan): lista en
  `/v1/publica/obras` y no en `/v1/obras` (C-1); `demostracion` aditivo en la 007 (C-2); sin
  `[DNI]`/`[CELULAR]` (C-3); sin citas ni evidencia del borrador (C-4); tamaño de página como valor
  de contrato y no de catálogo (C-5); `no-store` ya existente, con pruebas nuevas en `operacion`
  (C-6). Ninguno cambió un contrato existente.
- **Dependencias nuevas:** `uqr` 0.1.3 (MIT, sin dependencias; fragmento diferido) y
  `@fontsource-variable/space-grotesk`, `inter` y `noto-sans-mono` (SIL OFL 1.1). Ninguna con
  scripts de instalación. Licencias del icono y de las tipografías: ver el plan (FR-030) y el README.
- **Desvíos aceptados del Lote 5:**
  1. Los botones `className="secundario"` del panel siguen como `<button>` nativos, estilizados por
     `.zona-admin`; no se migraron a `Boton` uno a uno.
  2. Fotos, claves y envíos siguen con `panel-foto-tarjeta` (con tokens) y no usan `Tarjeta`.
  3. `PantallaConfiguracion` no cambió de código: hereda el estilo de `.zona-admin`.
- **Skill `aws-amplify`:** las filas de la 010 están en la tabla «Uso del skill aws-amplify»
  (2026-12-20, T038, `listar` en `adapters-aws`).
- **T073, trazabilidad:** los FR-001 a FR-029 y SC-001, SC-002, SC-004 y SC-005 aparecen en pruebas
  de la 010 (33 archivos de prueba en `main..HEAD`). FR-030 se verifica por revisión de documentos
  (plan, README y este registro). SC-006: toda la suite de `apps/web` pasa sin cambiar lo que
  verifica (527 pruebas). SC-007: `sin-textos-fijos` y `catalogos.test.ts`. **SC-003 queda a mano**
  (alta con una app autenticadora real, en el stack local).
- **T075, SC-004:** JS cargado por `index.html`, sin tipografías ni `uqr`:
  `main` (009) 1 684 799 B, 468 420 B gzip; esta rama 1 703 961 B, 474 825 B gzip. Crece 1,14 %
  (1,37 % gzip), bajo el tope de 15 %. El build se hizo con `pnpm --dir apps/web build` en cada rama.
- **T074, seguridad:** `main..HEAD` no agrega archivos en `migrations/`, ni `SECURITY DEFINER`, ni
  `CREATE ROLE`; `vite.config.ts` solo cambió `build.manifest`, iconos y colores del manifiesto, y
  no hay cambios en la CSP. **`gitleaks` no está instalado** en este equipo: el escaneo queda
  pendiente (lo corre el CI).
- **T077, gate:** `pnpm lint`, `pnpm typecheck`, `pnpm build`, `pnpm fragmentos:verificar` y
  `pnpm iconos:generar --check` («Iconos al día») pasan. `pnpm test`: solo fallan pruebas de
  entorno conocidas (`edge-blur`, `capturas.revision`, `tests/carga`, `tests/evaluacion`).
  **`pnpm test:db` no se corrió:** levanta un PostgreSQL con Docker y no hay contenedores activos.
- **Pendiente de Marco:** T059, SC-003, `gitleaks`, `test:db` y T078 (push y PR).

## 2026-12-20 — Fases de la 010, CI del PR #48

- **Verde en el CI:** «Lint, tipos y pruebas» (incluye `pnpm test`, `pnpm test:db`, builds y
  `pnpm fragmentos:verificar`), «Gitleaks» (historial completo) y «Revisión de dependencias». Con
  eso T074 y T077 quedan cumplidas.
- **E2E, `chromium-movil`, 3 fallos reales:** `opinion.spec.ts:55`, `opinion.spec.ts:72` y
  `opinion-semanal.spec.ts:26` esperaban `getByRole('heading', { name: 'ObraVecina' })` al volver al
  inicio. La portada nueva (US3) ya no tiene un `h1` con el nombre del producto: el nombre va como
  texto de `Marca` (un enlace) y el `h1` es `inicio.titulo`. Las pruebas ahora esperan ese
  encabezado; la aserción de negocio (volver al inicio sin cambiar lo enviado) no cambia.
- **E2E, flaky `a11y-captura.spec.ts:50`:** `AxeBuilder.analyze` falló una vez con «Execution
  context was destroyed, most likely because of a navigation» tras abrir la cámara, y pasó en el
  reintento. El CI no dejó traza ni artefactos y Playwright no corre en este equipo (macOS 12), así
  que la causa no está comprobada y no se cambió la prueba. Hipótesis sin verificar: una recarga
  del servidor de desarrollo de Vite al descubrir dependencias cargadas bajo demanda.
- **Pendiente de Marco:** T059, SC-003 y T078 (sacar el PR de borrador y unir).

## 2026-12-20 — Fases de la 010, verificación manual y cierre

- **T059 y SC-003 hechas a mano por Marco**, en el preview: el alta del doble factor con una app
  autenticadora real (SC-003) y la revisión visual de las vistas públicas, incluidas `/mapa`,
  `/p/:codigo` y `/obras/:cui/proponer`. Las demás páginas se vieron limpias.
- **`/mapa`, estado de base (ya existía en `main`, no lo introdujo la 010):**
  - `apps/web/public/mapas/demostracion.pmtiles` pesa 297 bytes y tiene una sola tesela casi vacía,
    así que el lienzo muestra solo el fondo verde, sin geometría ni marcadores. Los puntos salen
    solo como lista bajo el lienzo.
  - La tarjeta de cada punto queda más angosta en escritorio.
  - La distancia sin una posición de GPS simulada no tiene formato.
- **Seguimiento planeado:** un PR aparte, `fix/mapa-demo-local`, para el mapa de demostración local
  (teselas con contenido, marcadores, ancho de la tarjeta y formato de la distancia). No forma parte
  de la 010.
- **Nota menor:** en 320 px, «Mis casos» parte líneas de forma poco cómoda. No bloquea.
- **Estado:** T059, T073 a T077 cumplidas; falta solo T078 (sacar el PR de borrador y unir).

## 2026-12-20 — `/mapa` con mapa real opcional, copia sin conexión y selección en dos pasos

Rama `feat/mapa-pmtiles-offline`. Detalles de uso y de generación del extracto en
[mapas.md](mapas.md).

- **Mapa real opcional:** `VITE_MAPA_PMTILES_URL`, `VITE_MAPA_GLYPHS_URL` y `VITE_MAPA_CENTRO`, solo rutas
  del mismo origen. Sin ellas, el mapa de demostración y `estiloDemo()` quedan igual.
- **Copia sin conexión:** descarga opt-in a OPFS o IndexedDB, fuera del precaché (`mapas/**` en
  `globIgnores`); `pnpm fragmentos:verificar` ahora también revisa el precaché de `dist/sw.js`.
- **`/mapa` en dos pasos:** el marcador (y el botón «Ver en el mapa» de la lista) elige el punto y abre una
  tarjeta; «Ir al punto» lleva a la llegada. Rumbo con puntos cardinales (`cardinal()` en `packages/domain`)
  y aviso discreto sin ubicación o a más de 50 km del punto más cercano.
- **Sin cambios:** `server/`, `MapaPropuesta.tsx`, `fuentes.css` ni `demostracion.pmtiles`.
- **Seguimiento (otro PR):** el HTML de `/mapa` en producción no emite ninguna CSP; `cabecerasApp` solo
  existe en `apps/web/vite.config.ts` (desarrollo y `vite preview`). Se mantuvo todo en el mismo origen para
  que cuadre con la CSP actual cuando se agregue.
- **Skill `aws-amplify`:** este PR no tocó Amplify, así que no agrega filas a su tabla.

## 2026-12-21 — Política de seguridad del HTML en producción (014)

Rama `fix/csp-html-produccion`. Spec, plan y tareas en `specs/014-csp-html-produccion/`.

- **Una sola función (D-191):** `politicaSeguridad` y `validarOrigen` en
  `packages/domain/src/seguridad/politica.ts`. La usan Hono, el build (meta), el service worker y
  `vite preview`; `pnpm dev` sigue con `'unsafe-inline'` y `ws:` para React Refresh.
- **Hono (D-194):** `conFallbackSpa` agrega la CSP completa, COOP, COEP, `Permissions-Policy`,
  `Referrer-Policy` y `nosniff` a las rutas de la SPA y a `/obras/{cui}`. El origen del bucket sale de
  `BUCKET_NAME`/`BUCKET_REGION` o de `OBRAVECINA_S3_ENDPOINT`. `/insertar/obras/{cui}` no cambia: la
  instantánea de T001 compara sus cabeceras byte a byte (SC-003).
- **Build (D-192):** el plugin `obravecina:csp-meta` pone la meta después de `<meta charset>`, sin
  `frame-ancestors`. `OBRAVECINA_CSP_ORIGENES` vacía avisa y sigue; inválida, el build falla.
  `pnpm csp:verificar` lo revisa en el CI (FR-013).
- **Service worker (D-193, D-198):** las navegaciones servidas desde la caché salen con las mismas
  cabeceras (llegan por `define`); `/insertar/` sigue en la `denylist` y además va a la red sin cambios.
- **Despliegue (D-195, D-196 opción «a»):** `scripts/desplegar-preview.sh` (editado y probado, no
  ejecutado) resuelve el origen del bucket con `var list --all` y se detiene si no puede. Para el
  primer despliegue de un entorno nuevo, antes de que exista el bucket, hay que pedir seguir sin él con
  `OBRAVECINA_CSP_SIN_FOTOS=1` (avisa). La guía documenta el parche del manifiesto en el que se apoya
  la 014.
- **E2E:** proyecto `produccion` en `playwright.config.ts` (`vite build` + `vite preview`, con el mapa
  de demostración en modo real y `http://localhost:8333` como origen de fotos) para
  `csp-produccion.spec.ts` y `csp-service-worker.spec.ts`. No corrieron en esta máquina (sin Chromium de
  Playwright); en el CI del PR pasan las 9 (73 pruebas en total). Dos ajustes salieron del CI: el
  proyecto usa el puerto 4174 (4173 es de `rendimiento-punto.spec.ts`) y su vista previa arranca con
  `--bypass-lock`, porque Vite 8 (`vite:command-lock`) rechaza una segunda vista previa del mismo
  proyecto.
- **T009 pendiente:** `rendimiento-difuminado.spec.ts` importa `/src/difuminado/cliente.ts`, que solo
  existe en el servidor de desarrollo, así que no corre tal cual contra el build. Sigue en el proyecto
  de desarrollo; la captura con difuminado bajo la política de producción la cubre
  `csp-produccion.spec.ts`.
- **Humo del servidor:** no corre en esta máquina (macOS x64; `onnxruntime-node` 1.31.1 solo trae el
  binario darwin/arm64); lo corre el CI en Linux.
- **Verificación manual (Marco, `preview`):** SC-004 / T022 y T023, hecha el 2026-12-22 (ver la
  entrada de ese día): `/` trae solo la meta.
- **Sin cambios:** `migrations/` ni `server/src/contrato/openapi.v1.json` (FR-015).

## 2026-12-21 — Corrección tras la primera prueba de la 014 en `preview` (D-199)

En `preview`, `/mapa` quedó en blanco con dos «Worker failed to load» (sin violación CSP) y una
silueta firmada de S3 (`reducidas/…-silueta.webp`) falló con `ERR_FAILED` y el aviso de que
`Cross-Origin-Resource-Policy` impidió servir la respuesta del service worker. Las dos causas se
reprodujeron en Chrome con el build de producción y un servidor que, como Amplify, solo pone las
cabeceras en el HTML.

- **Causa 1 (mapa):** el documento llevaba `Cross-Origin-Embedder-Policy: credentialless`. Chrome
  exige COEP también en el script de un worker cargado por URL, y Amplify sirve
  `maplibre-gl-worker-*.mjs` como estático sin cabeceras. El CI no lo vio porque `vite preview`
  ponía las cabeceras en todos los archivos.
- **Causa 2 (silueta):** la ruta de siluetas del service worker (`-silueta.webp`) no miraba el
  origen y tomaba las URL firmadas del bucket. Bajo COEP, su respuesta opaca sin CORP se bloqueaba.
- **Decisión:** COEP solo en desarrollo. El difuminado ya usa un hilo sin `crossOriginIsolated`
  (002 D-35), y Safari no admite `credentialless`. Se mantienen la CSP completa
  (`frame-ancestors 'none'` en Hono, meta sin él, `connect-src 'self'` más el bucket), COOP y la
  `Permissions-Policy`. La instantánea de T001 no cambia.
- **Service worker:** `esSiluetaCacheable` solo deja guardar siluetas del propio origen o de
  `OBRAVECINA_CSP_ORIGENES`; ningún otro pedido de otro origen pasa por él.
- **`vite preview`:** el plugin `obravecina:cabeceras-preview` pone las cabeceras solo en respuestas
  HTML (`preview.headers` queda en `{}`, porque si no Vite usa las de `server.headers`).
- **Pruebas nuevas:** `/mapa` carga el worker de MapLibre sin errores de worker y dibuja teselas y
  marcadores; con el service worker activo, las imágenes firmadas del bucket cargan y las reducidas
  no pasan por él; unitarias de `esSiluetaCacheable`, del middleware de la vista previa y de que la
  política de producción no trae COEP. Con COEP devuelto a mano, las dos e2e nuevas fallan.
  Corrieron en esta máquina con Google Chrome (`channel: 'chrome'`): 11 de 11 en el proyecto
  `produccion`.

## 2026-12-22 — Verificación de la 014 en `preview` (SC-004, T022, T023)

Hecha por Marco sobre el commit `767abea` de `fix/csp-html-produccion`. El origen del bucket se
anota como `<fotos-bucket>.s3.us-east-2.amazonaws.com`.

- **`/mapa` y `/panel/entrar` (de Hono):** HTTP 200, CSP completa con `frame-ancestors 'none'` y
  `<fotos-bucket>.s3.us-east-2.amazonaws.com` en `img-src` y `connect-src`,
  `Cross-Origin-Opener-Policy: same-origin`, `Permissions-Policy` y **sin COEP** (D-199). En
  `/mapa` se confirmó también `Referrer-Policy: no-referrer`.
- **`/insertar/obras/DEMO-0001` (marco):** las cabeceras de siempre: `default-src 'none'`,
  `frame-ancestors *`, `Cross-Origin-Resource-Policy: cross-origin`, sin COOP ni COEP (FR-009).
- **`/` (estático):** sale del `index.html` estático con la meta CSP del build, sin cabecera CSP
  HTTP ni `frame-ancestors`: es el riesgo aceptado de la 014. En las visitas siguientes rigen las
  cabeceras del service worker. Esto responde T023.
- **Navegador (incógnito):** con `/mapa` cargado dos veces se vieron teselas, etiquetas y
  marcadores, con cabeceras marcadas `(ServiceWorker)`, los `.pbf` en 200 y ningún error de worker
  ni de CSP. Las imágenes firmadas de S3 cargaron sin errores de CORP ni `ERR_FAILED`.

## 2026-12-22 — Llegada al punto con minimapa (`011-llegada-minimapa`, T001 a T025)

Rama `feat/llegada-minimapa` desde `main` (con el PR #52 de la 014 incluido). Pruebas primero en la
función de estado, el hook de fuente, el minimapa, la pantalla de llegada, `/mapa?punto=` y
`/proponer`. Sin despliegues ni cambios en `server/`, `packages/` o `migrations/` (FR-015).

- **Contratos compartidos (`015` y `016-A`):**
  - `useFuenteMapa(cfg: ConfigMapa)` extraído a `apps/web/src/mapa/useFuenteMapa.ts` (D-164; firma
    lista para la 015 D-206): restaura la copia sin conexión en `protocoloPmtiles()` antes de marcar
    `listo`, lee el centro del archivo y expone `guardarCopia` / `borrarCopia`.
  - Tokens y constructores de capas superpuestas en `apps/web/src/mapa/estilo.ts` (`COLOR_AREA_OBRA`,
    `OPACIDAD_AREA_OBRA`, `COLOR_BORDE_AREA_OBRA`, `capasAreaObra`, `COLOR_RADIO_PUNTO`,
    `OPACIDAD_RADIO_PUNTO`, `COLOR_BORDE_RADIO_PUNTO`, `capasRadioPunto` y `capaRumboMinimapa`;
    compartidos con la 016-A D-213). Contraste del borde `#0b2a5b` ≥ 7,8:1 sobre los fondos real y
    demo (CHK012).
- **Estado de llegada y minimapa (D-161 a D-165):**
  - `--minimapa-alto: 15rem` (240 px) en `tokens.css` y `FACTOR_ACERCANDOSE = 4` en `zona.ts` (nota
    del principio XIII).
  - `estadoLlegada` en `apps/web/src/punto/llegada.ts` concentra los estados (`sin_ubicacion`,
    `buscando`, `lejos_umbral`, `lejos`, `acercandose`, `esperando_gps`, `listo`) y decide
    `habilitado` en una sola función pura (`habilitado ⇔ estado === 'listo'`, SC-003).
  - `MinimapaPMTiles` (`apps/web/src/mapa/MinimapaPMTiles.tsx`) reutiliza `configMapa()`,
    `estiloReal()` / `estiloDemo()`, `protocoloPmtiles()` (un único `addProtocol`) y `useFuenteMapa`,
    dibuja el círculo de 64 lados con `desplazar()`, respeta `prefers-reduced-motion`, expone
    `role="img"` sin recibir foco cuando no es interactivo y cae al respaldo en texto si falla WebGL.
- **Llegada, enlace profundo y propuesta (US1, US2 y US3):**
  - `/p/:codigo/llegada` muestra el minimapa, la distancia legible (m / km) con rumbo cardinal en
    palabras (`textoDistancia`, sin grados), el indicador con forma e icono propios por estado
    (`role="status"` que solo muta al cambiar de estado) y el enlace «Ver en el mapa»
    (`/mapa?punto=<codigo>`, que centra `/mapa` en el punto y abre su tarjeta).
  - Más allá de `UMBRAL_LEJOS_M` (50 km), sin permiso o mientras busca GPS: no muestra cifras de
    distancia ni rumbo, muestra el aviso discreto correspondiente y centra el minimapa en el punto
    con la cámara deshabilitada. Todos los textos nuevos están en `es.ts` y `en.ts`; `llegada.distancia`
    se eliminó.
  - US3 incluida: `/obras/:cui/proponer` (`Proponer.tsx`) monta `MinimapaPMTiles` con `area`,
    `posicion`, `rumbo` y `alTocar` (redondeo idéntico a `MapaPropuesta`) y cae automáticamente al
    SVG `MapaPropuesta` si falla WebGL.
- **Verificación:** `pnpm lint`, `pnpm typecheck`, `pnpm vitest run apps/web packages/domain tools
tests/parametros tests/despliegue` (todos en verde; en `server` pasan 75/78 y fallan los 3
  archivos conocidos de `onnxruntime-node` en macOS x64), build con `VITE_DIFUMINADO_FALSO=1` +
  `tests/despliegue/sin-difuminado-falso.sh`, `pnpm build`, `pnpm fragmentos:verificar`,
  `pnpm csp:verificar`, y 34 de 34 pruebas e2e de Playwright con Google Chrome (`llegada-minimapa`,
  `a11y-llegada`, `radio-y-gps`, `mapa`, `a11y-captura`, `propuesta-vecina`, `propuesta-a11y`,
  `propuesta-privacidad`, `sin-conexion` con copia local y red cortada, `csp-produccion` verificando
  el worker de MapLibre en la llegada bajo cabeceras de producción sin errores ni violaciones CSP, y
  `csp-service-worker`).

## 2026-12-22 — Mapa y panel municipal (013)

| Ejecutor | Trabajo                                                                                                                                                                                                                     | Verificación local                                                                                                                                                                             |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Codex    | Retomó la base y las pruebas existentes y completó la sesión de implementación de la 013. Incorporó vistas por obra y cercanía, mapa en dos columnas, barra sin conexión, créditos, navegación por rol y cola de preguntas. | Pasaron lint, typecheck, 205 pruebas de Vitest en 25 archivos, build con `VITE_DIFUMINADO_FALSO=1`, fragmentos, CSP y el control de difuminado falso. FR-021 y SC-006 verificados contra main. |

Playwright usó Chrome local y una configuración temporal con la API simulada. Pasaron las
pruebas seleccionadas de mapa, minimapa, navegación y reflujo a 360 y 1280 px. Axe detectó que
faltaban ES y EN en los nombres accesibles del selector de idioma. Tras corregirlo pasó SC-005
en mapa y preguntas. La ejecución web que coincidió con el cambio falló en dos archivos que
pasaron al repetirlos en la selección final con dos procesos y un límite de 20 s por prueba.

T029 sigue abierta. Se interrumpió la suite general por saturación local tras fallos en revisión
de fotos, evaluación y tiempos de ejecución. Playwright se ejecutó solo para las rutas indicadas.
Queda pendiente la revisión manual en preview.

## 2026-12-23 — Simulación de captura en obras de demostración (012)

Codex implementó esta sesión desde `main` en `a7299d7`. La ficha, la llegada y la ruta directa
comprueban la marca pública de demostración. La simulación utiliza la cámara y la revisión con
difuminado real en memoria. No requiere ubicación ni ofrece envío u opinión. La ruta suspende los
reintentos de la aplicación y evita los registros de caducidad de Workbox para punto y silueta.
ESLint bloquea las importaciones de cola, envío, opinión e identidad. El diff de FR-016 está vacío
en `server/`, `packages/` y `migrations/`.

- Pasaron `pnpm lint`, `pnpm typecheck`, 149 pruebas de Vitest en 12 archivos seleccionados,
  `pnpm build`, `pnpm fragmentos:verificar` y `pnpm csp:verificar`.
- Pasaron las cinco pruebas de Playwright con un trabajador, Vite local y Chrome instalado
  mediante configuración temporal. Faltaba el ejecutable de Chromium de Playwright. La primera
  carga de ONNX provocó una recarga de Vite. La repetición con las dependencias optimizadas
  verificó el recorrido, la red y el almacenamiento, la ruta sin marca, los dos casos de
  escritorio y axe en cámara, revisión y final (SC-001, SC-002 y SC-004).
- FR-011 y SC-003 pasaron localmente con el mismo paso de CI, compilando la web con
  `VITE_DIFUMINADO_FALSO=1` y ejecutando `tests/despliegue/sin-difuminado-falso.sh`.
  El script y el flujo de CI siguen intactos. El resultado remoto se consulta en el PR.
- Quedan pendientes la medición manual de SC-005 en preview y las suites completas en CI.
  No se ejecutó la suite completa de Vitest en este equipo ni se hizo un despliegue.

## 2026-12-23 — Triage de preguntas del panel (016, parte B)

| Fecha      | Ejecutor | Cambio                                                                                                                                            |
| ---------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-12-23 | Codex    | PR #56. Vista aditiva, plazos y estado del borrador sin su texto en la cola. Seis celdas con antigüedad, vencimiento y ayuda en español e inglés. |

Pasaron `pnpm lint`, `pnpm typecheck`, 165 pruebas enfocadas de Vitest, `pnpm build`,
`pnpm fragmentos:verificar`, `pnpm csp:verificar` y el control de difuminado falso con
`VITE_DIFUMINADO_FALSO=1` en el build y en la comprobación.

Pasaron 1238 pruebas pgTAP en Docker con una copia temporal del ejecutor de `test:db`
que usó un proyecto aislado y omitió el borrado recursivo del directorio de pruebas.
Pasaron dos pruebas de Playwright con Chrome instalado y el perfil móvil, incluida la revisión
con axe. El navegador empaquetado no estaba instalado. Playwright usó una cola simulada y
Vitest comprobó la privacidad de la respuesta de la ruta con un borrador guardado.

Las suites completas de Vitest y Playwright quedan para CI. Falta verificar en vista previa
que se distingue el próximo vencimiento en menos de diez segundos (SC-006).

## 2026-12-23 — Área de obra en el mapa y la llegada (016, parte A)

Codex implementó FR-001 a FR-010. La ruta pública devuelve el área por CUI con cinco minutos
de caché, ETag y respuesta 304. Los puntos conservan `no-store`. El mapa pide cada área una vez
por montaje y comparte el estilo con el minimapa. Si falla la consulta, se mantienen los
marcadores, la lista y la llegada. La parte B ya estaba integrada en el PR #56.

Pasaron `pnpm lint`, `pnpm typecheck`, 229 pruebas de Vitest en 13 archivos y ocho casos de Playwright con
Chrome local en perfil móvil, incluidos diez movimientos con respuestas 200 y 500, axe en el
mapa y el recorrido de llegada. El caso 200 agotó el tiempo de espera durante la comprobación
de tipos y pasó al repetir la suite de mapa por separado. Se verificaron las cabeceras del
marco insertable, `pnpm build` con `VITE_DIFUMINADO_FALSO=1`, `pnpm fragmentos:verificar`,
`pnpm csp:verificar` y `tests/despliegue/sin-difuminado-falso.sh`.

Quedan para CI las suites completas de T031 y para la vista previa la comprobación visual
del borde, el relleno, los marcadores y el minimapa con y sin área.

## 2026-12-23 — Mapas por municipalidad (015-a)

| Fecha      | Ejecutor | Avance                                                                                                                                                                                                                          |
| ---------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-12-23 | Codex    | Implementó la migración aditiva con la RLS existente, validación de rutas y límites, consulta pública de zonas, vínculo por operador con versión y dos auditorías, ficha bilingüe y generación local con validación de PMTiles. |

Se comprobó con lint, tipos, 377 pruebas Vitest de 39 archivos, el contrato de PostgREST local
y 1267 verificaciones pgTAP en 65 archivos. El ejecutor de base se usó sin la línea de limpieza
recursiva, sobre un proyecto de prueba nuevo. Playwright en Chrome local verificó el vínculo y
la desvinculación con un archivo temporal, la API simulada, las solicitudes de mismo origen y
axe. El generador se probó con un ejecutable simulado y datos locales. Pasaron el build con
`VITE_DIFUMINADO_FALSO=1`, la guardia de difuminado, fragmentos y CSP.

Quedan para CI las suites completas y para revisión manual la migración y el flujo real en
`preview`. No se consultó la nube ni se desplegó. La selección de zona en el teléfono y las
copias por versión quedan para 015-b.

## 2026-12-23 — Mapas por municipalidad (015-b)

| Fecha      | Ejecutor | Avance                                                                                                                                                                                                                                 |
| ---------- | -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-12-23 | Codex    | Implementó la selección de zona en la web, el respaldo ante fallos y las copias por municipalidad y versión en OPFS e IndexedDB. La barra compacta avisa en español e inglés y conserva la copia anterior hasta completar la descarga. |

Pasaron lint, tipos y 221 pruebas Vitest focalizadas en 26 archivos. Playwright ejecutó 15 pruebas
con Chrome local y un solo trabajador. Cubrieron mapa, llegada, áreas de obra, rutas de mismo
origen, errores 500 y 404, guardado, recarga sin red y actualización de versión con datos de
demostración. Pasaron el build con `VITE_DIFUMINADO_FALSO=1`, la guardia de difuminado,
fragmentos y CSP. Quedan las suites completas en CI y la revisión visual en `preview`.

## 2026-12-23 — Guía visual de captura y minimapa compartido

Codex implementó la barra de estado, la guía de encuadre bilingüe, la selección de cámara y
el minimapa fuera del radio. Captura reutiliza el área pública. El minimapa compartido muestra
el trayecto hasta 50 km, el rumbo disponible y controles de zoom y centrado. Las indicaciones
de desplazamiento dependen de la comparación de bordes con una silueta.

Pasaron lint, tipos, 135 pruebas Vitest enfocadas y seis de Playwright en Chrome local,
incluida la revisión con axe de la guía. Se revisaron capturas de pantalla móvil y de portátil
con datos simulados. Pasaron la compilación con `VITE_DIFUMINADO_FALSO=1`, la guardia de
difuminado y las verificaciones de fragmentos y CSP. Quedan para CI las suites completas.
No se desplegó una vista previa ni se probaron sensores físicos.

La primera ejecución de CI detectó un color literal en la guía (010 FR-001). Codex reprodujo
el fallo, trasladó el verde a `tokens.css` y reutilizó `--blanco`. Pasaron las 82 pruebas de
estilos sin cambiar los colores ni las reglas de verificación.

## 2026-12-23 — Controles flotantes, búsqueda local y selector de municipalidad en `/mapa`

| Fecha      | Ejecutor                    | Avance                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| ---------- | --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-12-23 | Codex                       | Dejó implementados en el árbol local los controles flotantes de `/mapa` (buscador + botón «Usar mi ubicación», descarga sin conexión `↓` integrada con `ControlSinConexion`, zoom `+`/`−`, margen de `fitBounds`), búsqueda local sin tildes, pines con forma/color y leyenda, selector cuando hay 2 o más zonas, atribución compacta de una línea, textos ES/EN y casos en `lista.test.ts` y `mapa-zonas.spec.ts` antes de pausarse por límite de cuota. |
| 2026-12-23 | Antigravity (Gemini Carbon) | Revisó el diff y las guardas (omitiendo enlaces externos de caminata por privacidad y cero orígenes terceros), sumó pruebas unitarias con `FR-###` en `Mapa.test.tsx` y validación `axe` sobre la vista con dos zonas y controles flotantes en `mapa-zonas.spec.ts`, y ejecutó la verificación completa antes de abrir el PR en borrador.                                                                                                                 |

Pasaron `pnpm lint`, `pnpm typecheck`, 264 pruebas Vitest focalizadas en 22 archivos (`mapa`,
`estilos`, `i18n` y `sin-servicios-externos.test.ts`) y 15 pruebas de Playwright con un trabajador y
Google Chrome instalado (macOS 12 carece del Chromium empaquetado de Playwright), cubriendo
controles flotantes y visibilidad de `fitBounds` a 360 px y 1280 px, búsqueda sin tildes, cambio de
municipalidad con dos zonas simuladas, descarga y recarga sin conexión, actualización de versión y
`axe`. Pasaron `VITE_DIFUMINADO_FALSO=1 pnpm build` (incluido `@obravecina/server`),
`pnpm fragmentos:verificar`, `pnpm csp:verificar` y `tests/despliegue/sin-difuminado-falso.sh`.
Quedan para CI las suites completas y la revisión visual en `preview`.
