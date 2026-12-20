# Research: Contrato de API y webhooks (008)

**Fecha**: 2026-12-19 | **Spec**: [spec.md](./spec.md) | **Plan**: [plan.md](./plan.md)

Las decisiones siguen la numeración global del proyecto (la 007 terminó en D-108). Cada una dice
qué se eligió, por qué y qué se descartó. No queda ningún "NEEDS CLARIFICATION" abierto; lo que
solo se puede confirmar ejecutando contra el stack de Amplify queda como **verificación de
arranque** (V-1 a V-3), que es la primera tarea de implementación y bloquea a las demás.

## Hechos del código y la plataforma que condicionan el diseño

- El servidor habla con la base por la Data API de Amplify (`backend-client-js`) en AWS y por
  PostgREST en Docker y GCP. La Data API solo conoce tres roles: `anon` (clave publicable),
  `authenticated` (JWT de una usuaria del backend, con claims fijos) y `service_role` (firma
  SigV4, salta la RLS). **No acepta roles propios ni claims propios** (skill `aws-amplify`,
  `backend-auth-keys.md`).
- La conexión directa de servidor en Amplify es `@aws-amplifygen3/db-js`
  (`createDatabaseConnector`, `pgConfig()`), que entra como `amplify_admin`. Ese rol no puede
  cambiar a `anon` ni a `authenticated` (`permission denied to set role`), que son roles de la
  plataforma (`backend-database-cloud.md`, `backend-database-orm.md`).
- Amplify Gen 3 no tiene tareas programadas, funciones de fondo ni `pg_cron`
  (`backend-available.md`). La única tarea programada es el workflow de GitHub Actions que llama a
  `/api/cron` cada `cron.intervalo_horas` (ADR 0009), con `cron.llamadas_max_ventana` llamadas.
- La tabla `eventos_salida` ya existe desde 004 (`20261218133000_panel_respuestas.sql`) con los
  cinco tipos, `clave_idempotencia` única y `schema_version = 1` exigido por `check`; y
  `publicar_respuesta` ya inserta `respuesta.publicada` en la misma transacción que publica (D-53).
  Es el outbox: 008 la completa, no la reemplaza.
- `reiniciar_demostracion()` (última versión en `20261219005400`) corre como `service_role`, sin
  `SECURITY DEFINER`, y ya borra `eventos_salida` de la demostración.
- La página pública se sirve desde `instantaneas_publicas` (007 D-93/D-94), con el tipo de dominio
  `InstantaneaPublica` que ya aplica `opinion.minimo_publicar` y excluye comentarios y casos.

---

## D-109 · Outbox: `eventos_salida` como tabla de salida y `envios_webhook` como cola por receptor

**Decisión**: Cada hecho que genera un evento inserta su fila en `eventos_salida` **dentro de la
misma función SQL** que cambia el dato (patrón de `publicar_respuesta`). La fila no sabe de
receptores. Un paso de expansión (`expandir_eventos`) crea una fila en `envios_webhook` por cada
suscripción activa de **la misma municipalidad** que eligió ese tipo, y marca
`eventos_salida.expandido_en`. Los reintentos y el resultado viven en `envios_webhook`.

**Por qué**: escribir el evento en la transacción del hecho garantiza que no hay evento sin hecho
ni hecho sin evento (si la inserción falla por clave repetida, se deshace todo). Separar la
expansión evita leer suscripciones dentro de transacciones del panel y permite que una suscripción
creada después no reciba eventos viejos. La municipalidad del evento filtra a los receptores, así
que los eventos de la demostración solo van a receptores de la demostración.

**Descartado**: disparadores (`after update`) que insertan el evento. Corren con los permisos de
quien llama (sin `SECURITY DEFINER`), así que `authenticated` necesitaría permiso amplio de
inserción en `eventos_salida`; además, la siembra de la demostración insertaría eventos sin
querer. Una fila por receptor en la transacción del hecho: acopla el panel a las suscripciones.

## D-110 · Ningún disparador emite eventos; el reinicio de demo no emite nada

**Decisión**: Solo emiten eventos estas funciones explícitas: `publicar_respuesta` (existe),
`aprobar_captura_con_evento` (nueva, reemplaza la actualización directa de `estado` al aprobar),
`guardar_punto_con_evento` (alta, cambio o baja de un punto desde el panel o desde una propuesta
aprobada) y las tareas de cron `webhooks_punto_sin_fotos` y `webhooks_resumen_semanal`.
`reiniciar_demostracion()` y `sembrar_fotos_demostracion()` escriben tablas directamente y nunca
llaman a esas funciones.

**Por qué**: así el reinicio de demo (FR edge case) no puede emitir eventos por construcción, sin
banderas de sesión. Una prueba de base (`tests/db/webhooks_demo.test.sql`) cuenta
`eventos_salida` y `envios_webhook` de la demo después del reinicio: deben ser 0.

**Descartado**: una bandera `set_config('obravecina.sin_eventos', ...)` leída por disparadores:
más frágil y depende de no olvidarla.

## D-111 · Puerto `ColaDeEnvios` y un despachador del núcleo

**Decisión**: El trabajo de enviar se divide así:

- `packages/domain/src/webhooks/`: lo puro. Firma (D-116), cuerpo del evento (D-117), curva de
  esperas (D-119), validación de la URL y clasificación de IP (D-114).
- `packages/ports`: `RepositorioWebhooks` (suscripciones, expansión, tomar y cerrar envíos),
  `ResolvedorDns`, `EmisorWebhook` (un POST con IP fijada, sin redirecciones, con tiempo máximo) y
  `ColaDeEnvios`:

  ```ts
  interface ColaDeEnvios {
    /** Hay eventos nuevos confirmados. Cada adaptador decide cuándo drenar. */
    avisar(eventoIds: readonly string[]): Promise<void>;
    /** Drena lo vencido hasta `hasta`; devuelve cuántos envíos cerró. Lo usa el cron. */
    drenar(hasta: Date): Promise<number>;
  }
  ```

- `server/src/webhooks/despachador.ts`: el caso de uso (expandir, tomar con arriendo, resolver DNS,
  validar IP, firmar, enviar, cerrar o reprogramar). No importa ningún SDK.
- Adaptadores de `ColaDeEnvios` (D-112).

**Por qué**: el principio VI pide el mismo núcleo en las tres nubes; lo único que cambia es
*cuándo* se drena (proceso largo en Docker, sin procesos de fondo en Amplify).

## D-112 · Adaptadores de `ColaDeEnvios` compatibles con Amplify Gen 3 (`adapter-nodejs`)

**Decisión**:

| Adaptador | Paquete | Cuándo drena | Dónde guarda |
|---|---|---|---|
| `ColaDeEnviosMemoria` | `packages/adapters-local` | En `avisar`, de forma síncrona (pruebas) | Memoria |
| `ColaDeEnviosProceso` (Docker) | `packages/adapters-local` | En `avisar` y luego duerme hasta el `proximo_intento_en` más cercano (sin intervalo fijo) | PostgREST (`RepositorioWebhooksPostgrest`) |
| `ColaDeEnviosEnLinea` (AWS) | `packages/adapters-aws` | En `avisar`, **dentro del mismo pedido y antes de responder**, con presupuesto total `webhook.timeout_envio_seg` y envíos en paralelo; los reintentos los drena la tarea de cron `webhooks` | Data API (`RepositorioWebhooksAmplify`, `service_role`) |
| GCP | `packages/adapters-gcp` | Igual que AWS (Cloud Run puede quitar CPU después de responder); reutiliza el repositorio PostgREST | PostgREST |

El arriendo (`tomar_envios(p_limite, p_hasta)`) usa `for update skip locked` y fija
`bloqueado_hasta = now() + webhook.timeout_envio_seg`, así que dos instancias o una llamada de
cron solapada no envían el mismo envío dos veces en paralelo (y si pasara, el receptor deduplica
con la clave de idempotencia).

**Por qué**: Amplify no ofrece colas ni procesos de fondo dentro del backend, y no se debe asumir
que el proceso sigue con CPU después de responder. Despachar antes de responder cumple SC-004
(menos de 1 minuto con el receptor disponible) sin infraestructura nueva ni cambios en
`amplify.jsonc` o en el empaquetado de `adapter-nodejs`. El pedido que dispara (aprobar una foto,
publicar una respuesta, un `PUT`) lo hace una funcionaria o un sistema, que toleran unos segundos
más; las lecturas públicas nunca despachan.

**Límite conocido (documentado en el contrato)**: en AWS los reintentos ocurren en la siguiente
oportunidad de drenaje (otro hecho de la misma instalación o la corrida de cron), así que las
esperas de D-119 son "no antes de". Con los valores por defecto (`cron.intervalo_horas` = 6,
`webhook.reintentos_max_horas` = 24) un receptor caído recibe al menos 4 reintentos de cron.

**Descartado**: SQS + Lambda o EventBridge Scheduler en la región del proyecto. Funcionaría, pero
exige infraestructura fuera del backend de Amplify (integración `custom`, ADR 0012), despliegue y
permisos que solo maneja Marco, y no cabe en el plan gratuito sin revisar costos (principio VII).
Queda como mejora posible del adaptador AWS sin tocar el núcleo. Un drenaje "después de
responder" (`waitUntil`): `adapter-nodejs` no garantiza CPU tras la respuesta.

## D-113 · Claves de cliente y RLS sin `SECURITY DEFINER`: `anon` + funciones `SECURITY INVOKER`

> **Revisión tras V-1 (2026-12-19).** Amplify rechazó `create role` y `set local role` desde
> `amplify_admin` (`checklists/verificacion-v1.md`). El punto 2 y la transacción del punto 3 de
> abajo quedan sustituidos así: no se crea ningún rol; la API llama por la Data API, como `anon`
> (`rolbypassrls = false`), a funciones `SECURITY INVOKER` (`guardar_obra_api`) que reciben la
> clave en claro, calculan `sha256` en SQL y fijan `obravecina.clave_hash` con
> `set_config(..., true)`. Donde abajo dice «`obravecina_api`» se lee «`anon`»; las políticas de
> API en `obras` y `fichas_obra` exigen `api_municipalidad() is not null`, así que el resto del
> tráfico de `anon` no escribe. Recibir la clave en claro (y no su hash) evita que quien lea el
> hash de la base pueda llamar a la función. Sigue sin `SECURITY DEFINER`.

**Decisión**:

1. **Formato y hash**. La clave es `ovk_<entorno>_<prefijo 8>_<secreto 32 bytes base32>`
   (`ovk_demo_…` para la demostración). Se muestra una sola vez. Se guarda
   `hash = sha256(clave)` (`bytea`, índice único) y el `prefijo` visible para reconocerla en el
   panel. Con 256 bits de azar no hace falta un hash lento ni pimienta (mismo criterio que los
   tokens de GitHub); la comparación es por igualdad de índice, no de texto.
2. **Rol limitado**. Una migración crea el rol `obravecina_api` (`nologin`, `noinherit`, sin
   `bypassrls`) con `grant` solo de las columnas que la API escribe en `obras` y `fichas_obra`,
   `select` de su propia fila en `claves_api` y `execute` de `guardar_obra`. Se le concede al rol
   que abre la conexión: `amplify_admin` en Amplify (`with set true, inherit false`) y
   `authenticator` en PostgREST, cada uno solo si existe.
3. **Transacción** (la misma secuencia en todos los adaptadores):

   ```sql
   begin;
   set local role obravecina_api;
   select set_config('obravecina.clave_hash', $1, true);       -- hex del sha256
   select set_config('obravecina.municipalidad_id', $2, true);  -- la de la clave, leída antes
   select public.guardar_obra($3::text, $4::jsonb, $5::bigint); -- cui, datos validados, If-Match
   commit;
   ```

   - **AWS**: `db-js` (`pgConfig()` + `pg`), solo dentro de `packages/adapters-aws`.
   - **Docker/GCP**: PostgREST con un JWT corto firmado con `PGRST_JWT_SECRET`
     `{role: 'obravecina_api'}`: PostgREST hace `set local role` y pone los claims con
     `set_config(..., true)` por transacción; la llamada es `rpc/guardar_obra_api`, que fija los
     dos valores con `set_config(..., true)` y llama a `guardar_obra`.
4. **Políticas por operación** en `obras` y `fichas_obra` para `obravecina_api`: `select`,
   `insert` y `update` exigen
   `municipalidad_id = public.api_municipalidad()`; `delete` es `false`. La función
   `public.api_municipalidad()` (`stable`, `security invoker`, `search_path = ''`) devuelve la
   municipalidad de la clave **solo si** existe en `claves_api` una fila con
   `hash = decode(current_setting('obravecina.clave_hash', true), 'hex')`,
   `estado = 'activa'`, el alcance `obras:escribir` y
   `municipalidad_id = current_setting('obravecina.municipalidad_id', true)::uuid`. Si el servidor
   fijara una municipalidad que no es la de la clave, la política no deja ver ni escribir nada.
5. **Revocación inmediata**: la política relee `claves_api` en cada transacción; no hay caché.
6. **CUI de otra municipalidad**: `obravecina_api` no ve esa fila; la inserción choca con
   `obras.cui unique` y `guardar_obra` devuelve `'ajena'`, que la API traduce a `404` genérico,
   igual que un CUI inexistente en una lectura (no revela que existe).
7. **Lectura pública**: no usa este rol. Lee `instantaneas_publicas` como hoy (D-120).
8. **Reinicio de demo**: `reiniciar_demostracion()` sigue corriendo como `service_role` (que salta
   la RLS por diseño de la plataforma) y borra `claves_api`, `suscripciones_webhook`,
   `envios_webhook`, `cargas_csv` y `avisos_punto_sin_fotos` de la demostración. Sigue sin
   `SECURITY DEFINER` (D-110: no emite eventos).

**Por qué**: es la única forma de que la separación entre municipalidades la garantice la base
(FR-008) para un cliente que no es usuaria del backend, sin `SECURITY DEFINER` (principio XI) y
con el mismo SQL en las tres nubes. Exigir el hash dentro de la política hace que un error del
servidor no alcance para escribir en otra municipalidad.

**Descartado**: `service_role` con un `where municipalidad_id = …` en el servidor (la separación
no la garantizaría la RLS); una usuaria técnica de Amplify por municipalidad (claims fijos,
contraseñas que custodiar y sesiones que renovar); una función `SECURITY DEFINER` que valide la
clave (prohibido).

### V-1 · Verificación de arranque (bloquea US1 en AWS)

Antes de cualquier otra tarea de US1, en el stack local de Amplify (`aws amplifygen3 local …`,
permitido a agentes) y después en un preview que despliega Marco:

1. ~~La migración puede `create role obravecina_api`~~ (falló: sin `CREATEROLE`). Ahora: `anon`
   existe con `rolbypassrls = false` y la migración lo verifica.
2. ~~`set local role`~~ (falló: `permission denied to set role`). Ahora: una función
   `SECURITY INVOKER` llamada por la Data API con la clave publicable corre como `anon`, fija
   `set_config(..., true)` y la RLS de `anon` se aplica.
3. `db lint` no reporta advertencias nuevas.

Si Amplify rechaza 1 o 2, **no se busca un atajo**: se detiene US1 en AWS y se escala a Marco con
el error exacto (haría falta un ADR y quizá una enmienda). Docker y GCP siguen.

## D-114 · SSRF: validación pura en el dominio, IP fijada al enviar

**Decisión** (`packages/domain/src/webhooks/url-receptor.ts`, pruebas primero):

- `validarUrlReceptor(texto)`: solo `https:`; sin usuario ni contraseña en la URL; sin fragmento;
  host obligatorio; si el host es una IP literal, se clasifica con la misma regla; puerto
  cualquiera (lo decide el receptor). Longitud máxima: la de la columna (2048, límite de
  almacenamiento, no de comportamiento).
- `clasificarIp(ip)`: `publica` o el motivo de rechazo. Rechaza, en IPv4: `0.0.0.0/8`,
  `10.0.0.0/8`, `100.64.0.0/10`, `127.0.0.0/8`, `169.254.0.0/16` (incluido `169.254.169.254`,
  metadatos de la nube), `172.16.0.0/12`, `192.0.0.0/24`, `192.0.2.0/24`, `192.168.0.0/16`,
  `198.18.0.0/15`, `198.51.100.0/24`, `203.0.113.0/24`, `224.0.0.0/4`, `240.0.0.0/4` y
  `255.255.255.255`. En IPv6: `::`, `::1`, `fc00::/7` (incluido `fd00:ec2::254`), `fe80::/10`,
  `ff00::/8`, `2001:db8::/32`, `100::/64`, y las formas que esconden una IPv4
  (`::ffff:0:0/96`, `64:ff9b::/96`, `2002::/16`), que se reducen a la IPv4 y se vuelven a
  clasificar.
- Al suscribir: se resuelve el DNS (A y AAAA) y **todas** las direcciones deben ser públicas.
- En cada envío: se vuelve a resolver; si alguna dirección no es pública, el intento falla con
  `destino_no_permitido` sin conectar. El `EmisorWebhook` conecta **a la IP ya validada** (con el
  nombre en SNI y en `Host`), así un cambio de DNS entre la validación y la conexión no sirve
  (*DNS rebinding*). `redirect: 'manual'`: un 3xx cuenta como fallo. Tiempo máximo:
  `webhook.timeout_envio_seg`. Solo se lee el código de estado; el cuerpo de la respuesta se
  descarta sin guardarlo.
- El emisor (`undici`, Node puro) vive en `server/src/webhooks/emisor-http.ts`: no es SDK de nube.

**Descartado**: lista de dominios permitidos (no escala a cualquier integrador); validar solo al
suscribir (no protege contra rebinding).

## D-115 · Suscripciones: alcance, secreto cifrado en reposo y rotación con doble firma

**Decisión**: `POST /v1/suscripciones` (alcance `webhooks:suscribir`) crea la suscripción con la
URL validada, los tipos elegidos y un **secreto generado por el servidor** (32 bytes), que se
devuelve una sola vez. El secreto hay que poder usarlo para firmar, así que no se guarda como
hash: se guarda cifrado con AES-256-GCM usando la clave de la variable
`OBRAVECINA_CIFRADO_WEBHOOKS` (32 bytes base64, secreto de Amplify; la crea Marco), con el id de
la suscripción como dato asociado. `POST /v1/suscripciones/{id}/rotar-secreto` devuelve el nuevo
una vez; el anterior queda en `secreto_anterior_cifrado` con `secreto_anterior_hasta = ahora +
webhook.rotacion_secreto_horas`, y mientras tanto la firma lleva **dos** valores `v1` (FR-015).

**Por qué**: un volcado de la base no entrega los secretos; el cifrado con dato asociado impide
mover un secreto cifrado a otra suscripción. Sin la variable, el contenedor no monta las rutas de
suscripción y avisa con el nombre de la variable (patrón de `arranque.ts`).

## D-116 · Firma HMAC-SHA256 sobre marca de tiempo y cuerpo

**Decisión**: Encabezados de cada envío:

- `ObraVecina-Evento: captura.aprobada`
- `ObraVecina-Evento-Id: <uuid del evento>`
- `Idempotency-Key: <eventos_salida.clave_idempotencia>` (igual en todos los reintentos)
- `ObraVecina-Firma: t=<segundos unix>,v1=<hex>[,v1=<hex con el secreto anterior>]`

con `v1 = hex(HMAC-SHA256(secreto, "<t>.<cuerpo exacto en bytes>"))`. El receptor compara en
tiempo constante y descarta si `|ahora − t| > webhook.tolerancia_marca_tiempo_min`. La función
pura `firmar(secretos, t, cuerpo)` y `verificarFirma(...)` viven en el dominio con vectores de
prueba fijos (FR-010, FR-020, SC-003) que también se publican en el contrato.

**Descartado**: firmar solo el cuerpo (no protege contra repeticiones); Standard Webhooks
`id.t.body` (la spec fija "marca de tiempo y cuerpo"; el id ya viaja en el encabezado y en el
cuerpo).

## D-117 · Cuerpo del evento: datos públicos mínimos, `schema_version` 1

**Decisión**: Sobre común (JSON Schema en [contracts/eventos.schema.json](./contracts/eventos.schema.json)):
`id`, `schema_version: 1`, `tipo`, `creado_en`, `cui`, `punto` (`codigo` y `nombre_publico`, o
`null`), `datos` (según el tipo) y `enlace` (la lectura completa en `/v1`). El constructor del
dominio `cuerpoEvento(tipo, entrada)` acepta solo tipos de entrada sin campos privados, y una
prueba recorre cada tipo verificando que no aparecen comentarios, códigos de caso, contactos,
datos de funcionarios ni fotos sin aprobar (FR-014, SC-007). Agregar campos no sube la versión;
cualquier otro cambio sí (FR-027).

## D-118 · Expansión con la suscripción vigente y estados de un envío

**Decisión**: `envios_webhook.estado`: `pendiente → entregado` (2xx), `pendiente → pendiente`
(fallo con reintento; sube `intentos`, fija `proximo_intento_en`), `pendiente → fallido` (pasó
`webhook.reintentos_max_horas` desde `creado_en`, o la suscripción se desactivó). Un fallido queda
visible en el panel y entra en la auditoría (FR-011, FR-021). Desactivar una suscripción no borra
sus envíos.

## D-119 · Curva de esperas

**Decisión**: espera antes del intento `n` (n ≥ 2) =
`min(2^(n−2) × webhook.timeout_envio_seg × 6, webhook.reintentos_max_horas)` con fluctuación
aleatoria de ±20 %. Con el valor por defecto de 10 s: 1 min, 2, 4, 8, 16, 32 min, 1 h 4 min…
Se deriva de parámetros del catálogo, así que no introduce números de comportamiento nuevos
(principio XIII); el factor 6 y la base 2 son la forma de la curva, documentada en el contrato.

**Descartado**: una tabla fija de esperas (números fuera del catálogo); nuevos parámetros
`webhook.espera_*` (el alcance pide solo tres parámetros nuevos; si la operación lo pide, se
proponen en 009).

## D-120 · Lectura pública: proyección de la instantánea de 007

**Decisión**: `GET /v1/obras/{cui}/resumen` y `GET /v1/obras/{cui}/puntos/{codigo}/time-lapse`
leen `RepositorioPaginaPublica.leer(cui)` y proyectan la `InstantaneaPublica` con funciones puras
del dominio (`resumenApi`, `timeLapseApi`). No hay consulta nueva a tablas privadas ni a la fuente
oficial (FR-005, FR-006). La respuesta lleva el `ETag` de la instantánea y `Cache-Control` igual
que la página. Con o sin clave, el cuerpo es idéntico; solo cambian los límites (FR-007).

## D-121 · Límites de uso por origen y por clave

**Decisión**: ventana fija de un minuto en la tabla `contadores_api` (solo `service_role`), con la
función `contar_pedido_api(p_sujeto, p_ventana)` (`insert … on conflict do update … returning`).
El sujeto es `hmac(clave rotativa del día, ip)` con un ámbito nuevo de `ProveedorClaves`
(`limite_api_dia`), así que **ninguna IP se guarda** (middleware `sin-ip-en-registros`), o el id de
la clave para pedidos con clave. Límites: `api.limite_sin_clave_por_min` y
`api.limite_con_clave_por_min` (de la municipalidad de la clave). Respuestas con encabezados
`RateLimit-Policy` y `RateLimit`; al superar, `429` con `Retry-After` y problema RFC 9457. El cron
borra las ventanas viejas.

## D-122 · `PUT /v1/obras/{cui}`: validación, idempotencia y concurrencia optimista

**Decisión**:

- Validación pura en el dominio (`validarObraEntrada`) usada por la API y por el CSV: CUI según el
  perfil de país (Perú: 7 dígitos; demostración: `DEMO-` y 4 dígitos), textos con sus límites de
  columna, monto ≥ 0 con moneda ISO 4217, plazo coherente, avance 0–100, estado
  (`activa`, `terminada`, `inactiva`; no hay borrado) y área (D-123). Devuelve todos los errores
  por campo, como punteros JSON.
- Idempotencia: `guardar_obra` calcula `hash_contenido` (sha256 de la forma canónica) y si es
  igual al guardado responde `sin_cambios` sin tocar `version` ni emitir nada.
- Concurrencia: `obras.version` sube en cada cambio. La respuesta lleva `ETag: "<version>"`. Con
  `If-Match` distinto de la versión actual → `412`. `If-None-Match: *` sobre una obra existente
  → `412`. Sin `If-Match` se acepta (la spec lo hace opcional).
- Efectos de un cambio: la instantánea pública se marca sucia (007), y si cambió el área se marcan
  las propuestas pendientes para revisión (005, `tareaAreaPropuestas`). Ningún evento nuevo: la
  spec no define `obra.actualizada`.
- Respuestas: `201` creada, `200` actualizada, `200` con `resultado: "sin_cambios"`, `404`
  genérico para un CUI ajeno, `422` con `errors[]`, `401`/`403` según la clave.

## D-123 · Área de trabajo: GeoJSON `Polygon` WGS84 con límites

**Decisión**: `validarAreaGeoJson` en `packages/domain/src/geo.ts` (extiende el tipo
`AreaGeoJson` existente): `type: "Polygon"`, un anillo exterior y huecos opcionales, cada anillo
cerrado con ≥ 4 posiciones, longitud en [−180, 180] y latitud en [−90, 90], sin
autointersecciones (prueba de segmentos), anillo exterior antihorario (RFC 7946; se acepta el
otro sentido y se normaliza), total de vértices ≤ `obra.area_max_vertices` y superficie geodésica
≤ `obra.area_max_km2`. `MultiPolygon` se rechaza con un error claro.

## D-124 · Errores RFC 9457 con `errors[]`

**Decisión**: `application/problem+json` con `type` (URI estable bajo
`https://obravecina.org/problemas/<codigo>`, solo documento), `title`, `status`, `detail`,
`codigo` (ya lo usa `server/src/problema.ts`) y, para validación, `errors[]` con
`{ puntero, codigo, detalle }`. `title` y `detalle` salen de un catálogo es/en del servidor elegido
por `Accept-Language` (principio IX); `codigo` es estable para máquinas. El informe del CSV usa el
mismo objeto por fila, con `fila`.

## D-125 · Carga CSV por tramos dirigidos por el panel

**Decisión**: `POST /v1/panel/integracion/cargas-csv` (rol administración) guarda el archivo en
`cargas_csv.contenido` (texto UTF-8, se borra al terminar), valida la cabecera y procesa el primer
tramo. El panel llama a `POST /v1/panel/integracion/cargas-csv/{id}/continuar` hasta `estado = terminada`;
cada tramo valida filas con `validarObraEntrada` y las aplica con la **misma** `guardar_obra`,
como `authenticated` (políticas de administración de la municipalidad). El informe acumula filas
aceptadas, sin cambios y rechazadas (D-124). Volver a subir el mismo archivo no duplica (upsert por
CUI e idempotencia por hash). Cada tramo tiene 100 filas y cada llamada aplica las filas válidas
en un solo `guardar_obras_lote` (arreglo `jsonb`). Ese 100 es un tamaño de página del protocolo
panel–servidor, como el tamaño de página de un listado: no cambia lo que se acepta ni lo que ve un
vecino. Por eso no entra al catálogo; queda anotado en *Complexity Tracking* del plan para que
Marco lo confirme.

**Por qué**: funciona sin procesos de fondo en Amplify y cumple SC-006 (500 filas < 2 min).

## D-126 · Contrato publicado y pruebas de contrato

**Decisión**: El documento canónico se escribe en
[contracts/openapi.yaml](./contracts/openapi.yaml) y en implementación pasa a
`server/src/contrato/openapi.v1.json` (importado como módulo JSON, entra en el paquete de
`adapter-nodejs`), servido en `GET /api/v1/openapi.json`. Pruebas:

- `tests/contrato/openapi.test.ts`: valida el documento como OpenAPI 3.1 (`@readme/openapi-parser`,
  dependencia de desarrollo) — SC-001.
- `tests/contrato/api-v1.contrato.test.ts`: corre las mismas respuestas contra memoria,
  PostgREST (Docker) y Amplify (stack local) y valida cada cuerpo con Ajv contra el esquema —
  FR-019, SC-002.
- `tests/contrato/compatibilidad-v1.test.ts`: compara el documento con una copia congelada
  (`openapi.v1.base.json`); quitar una ruta, un campo de respuesta o un valor de enum, o volver
  obligatorio un campo de entrada, falla — US5 escenario 3.

## D-127 · Parámetros: tres nuevos y cinco que ya estaban en el inventario de 009

| Clave | Defecto | Rango | Nivel | Privacidad | Requisito |
|---|---|---|---|---|---|
| `webhook.timeout_envio_seg` (nuevo) | 10 s | 2–10 s | instalación | — | 008 Clarificaciones (SSRF), D-112, D-114 |
| `obra.area_max_vertices` (nuevo) | 500 | 4–2000 | instalación | — | 008 Clarificaciones (área), D-123 |
| `obra.area_max_km2` (nuevo, decimal) | 25 | 0,01–500 | instalación | — | 008 Clarificaciones (área), D-123 |
| `webhook.reintentos_max_horas` | 24 h | 1–72 h | municipalidad | — | FR-011 |
| `webhook.rotacion_secreto_horas` | 24 h | 1–72 h | municipalidad | — | FR-015 |
| `webhook.tolerancia_marca_tiempo_min` | 5 min | 1–10 min | instalación | solo bajar | Edge cases |
| `api.limite_sin_clave_por_min` | 60 | 10–300 | instalación | — | FR-007 |
| `api.limite_con_clave_por_min` | 600 | 60–3000 | municipalidad | — | FR-007 |

Entran al catálogo (`packages/domain/src/configuracion/catalogo.ts`), a los mensajes
`parametros.<clave>` es/en y a `parametros_defecto` con la migración generada
`20261219006000_parametros_api_webhooks.sql`. **No se edita `specs/009`**: las tres filas nuevas
quedan en el checklist de seguimiento de [plan.md](./plan.md#seguimiento-para-009) para que la
009 las sume a su inventario.

## D-128 · Panel de integración

**Decisión**: Nueva sección del panel (rol administración): claves (crear con alcances, ver
prefijo y estado, rotar = crear una nueva y revocar la anterior en un paso, revocar), suscripciones
de la municipalidad (lectura, desactivar), envíos fallidos (lista, reintentar a mano) y cargas CSV
(subir, ver informe, descargar plantilla). Todos los textos en `apps/web/src/i18n/es.ts` y `en.ts`.
Cada acción escribe en `auditoria` (`clave_api.creada|rotada|revocada`,
`suscripcion.creada|secreto_rotado|desactivada`, `envio.fallido`, `carga_csv.terminada`); la
tabla `auditoria` ya acepta cualquier `accion` de 1 a 80 caracteres.

**Por qué rotar así**: sin un parámetro de gracia para claves de API (no está en el alcance), la
rotación sin cortes se logra creando una segunda clave y revocando la primera cuando el integrador
ya cambió; el botón "rotar" hace los dos pasos para el caso de una clave comprometida.

## D-129 · `punto.sin_fotos` y `resumen.semanal` desde el cron

**Decisión**: dos tareas nuevas del cron existente, con su reserva por ventana (`RegistroCron`):

- `webhooks_punto_sin_fotos`: busca puntos activos sin fotos aprobadas en
  `panel.punto_sin_fotos_dias`; inserta el evento y una fila en `avisos_punto_sin_fotos`
  (clave `punto:<id>:sin_fotos:<aviso_n>`). `aprobar_captura_con_evento` borra el aviso del punto,
  así el siguiente periodo sin fotos vuelve a avisar una vez (FR-012).
- `webhooks_resumen_semanal`: en la primera corrida desde el lunes 00:00 en la zona del perfil de
  país (`semana-lima.ts`), un evento por obra visible con la semana anterior, clave
  `resumen:<obra>:<semana ISO>` (FR-013). Con el cron cada 6 h llega a más tardar 6 h después del
  inicio de la semana.
- `webhooks`: `ColaDeEnvios.drenar(ahora)` para reintentos; y la limpieza de `contadores_api`.
