# Data Model: Contrato de API y webhooks (008)

**Spec**: [spec.md](./spec.md) | **Research**: [research.md](./research.md)

Todo es aditivo y compatible con la versión anterior del código (principio XI). Toda tabla nueva
lleva, en la misma migración, `enable row level security`, una política por operación y rol
(`anon`, `authenticated` y, donde corresponde, `obravecina_api`), `revoke` general y `grant` por
columna. Ninguna función usa `SECURITY DEFINER`; todas llevan `set search_path = ''`.

## Migraciones (a partir de `20261219006000`, UTC)

| Archivo | Contenido |
|---|---|
| `20261219006000_parametros_api_webhooks.sql` | Generado por `tools/parametros/generar-migracion.ts`: suma las 8 claves de D-127 a `parametros_defecto` |
| `20261219006100_rol_api.sql` | Rol `obravecina_api` (idempotente), concesión condicional a `amplify_admin` / `authenticator`, funciones `api_clave_hash()` y `api_municipalidad()` |
| `20261219006200_claves_api.sql` | Tabla `claves_api` y sus políticas |
| `20261219006300_obras_api.sql` | Columnas nuevas de `obras` y `fichas_obra`, políticas de `obravecina_api` y de administración, funciones `guardar_obra`, `guardar_obra_api` y `guardar_obras_lote` |
| `20261219006400_webhooks.sql` | `suscripciones_webhook`, `envios_webhook`, columnas nuevas de `eventos_salida`, `avisos_punto_sin_fotos`, funciones `expandir_eventos`, `tomar_envios`, `cerrar_envio` |
| `20261219006500_eventos_hechos.sql` | `aprobar_captura_con_evento`, `guardar_punto_con_evento` (outbox en la transacción del hecho) |
| `20261219006600_contadores_api.sql` | `contadores_api` y `contar_pedido_api` |
| `20261219006700_cargas_csv.sql` | `cargas_csv` |
| `20261219006800_api_reinicio_demo.sql` | Nueva versión de `reiniciar_demostracion()` que borra también lo de 008 |

## Rol `obravecina_api` → `anon` (revisado tras V-1)

> No se crea ningún rol: Amplify no deja (V-1, `checklists/verificacion-v1.md`). Donde esta spec
> dice `obravecina_api` se lee `anon` (`rolbypassrls = false`), llamado por la Data API con
> funciones `SECURITY INVOKER` (research.md D-113 revisada). Las políticas de `anon` de la API
> exigen `api_municipalidad() is not null`. Las concesiones `usage`, `select`, `insert`, `update` y
> `execute` de abajo van a `anon`.

- `nologin noinherit nobypassrls`. Creado con `do $$ … if not exists (select from pg_roles …)`.
- Concedido a `amplify_admin` (`with set true, inherit false`) y a `authenticator` solo si existen
  (V-1 en research.md).
- `usage` en `public`; `select (id, municipalidad_id, alcances, estado, hash)` en `claves_api`;
  `select, insert (…columnas de la API…), update (…)` en `obras` y `fichas_obra`; `execute` en
  `guardar_obra` y `guardar_obra_api`. Nada más.

### Funciones de contexto

```text
api_clave_hash() → bytea        -- decode(nullif(current_setting('obravecina.clave_hash', true), ''), 'hex')
api_municipalidad() → uuid      -- municipalidad_id de claves_api donde
                                --   hash = api_clave_hash()
                                --   and estado = 'activa'
                                --   and 'obras:escribir' = any(alcances)
                                --   and municipalidad_id = nullif(current_setting('obravecina.municipalidad_id', true), '')::uuid
                                -- null en cualquier otro caso (la política no deja pasar nada)
```

Ambas `stable`, `security invoker`, `parallel safe`.

## Entidades

### Clave de cliente — `claves_api` (nueva)

| Columna | Tipo | Reglas |
|---|---|---|
| `id` | `uuid` PK | `gen_random_uuid()` |
| `municipalidad_id` | `uuid` FK `municipalidades` | not null; fija desde la creación |
| `nombre` | `text` | 1–80 caracteres |
| `prefijo` | `text` | 8 caracteres base32, único; se muestra en el panel |
| `hash` | `bytea` | `sha256(clave)`, 32 bytes, único |
| `alcances` | `text[]` | no vacío, subconjunto de `{obras:escribir, webhooks:suscribir}` |
| `estado` | `text` | `activa` · `revocada` |
| `creada_por` | `text` | id de la funcionaria (`auth.uid()` es `text`) |
| `creada_en` | `timestamptz` | `now()` |
| `revocada_en` | `timestamptz` | null salvo `revocada` (check de coherencia) |
| `reemplazada_por` | `uuid` FK `claves_api` | la nueva, cuando se rotó |
| `ultimo_uso_en` | `timestamptz` | se actualiza como mucho una vez por hora |

**Transiciones**: `activa → revocada` (revocar o rotar). Nunca vuelve a `activa`. Rotar = insertar
una nueva `activa` con los mismos alcances y revocar la anterior, en una transacción.

**Políticas**:

- `anon`: ninguna operación (todas `false`).
- `authenticated`: `select` e `insert`/`update` (solo `estado`, `revocada_en`, `reemplazada_por`)
  para funcionarias con rol `administracion` en esa municipalidad (`roles_funcionario` +
  `(select auth.uid())`); nunca `select` de `hash`; `delete` `false`.
- `obravecina_api`: `select` solo de la fila con `hash = api_clave_hash()`; el resto `false`.
- `service_role`: todo (verificación de la clave para los límites y reinicio de demo).

### Obra — `obras` (columnas nuevas) y `fichas_obra` (columnas nuevas)

`obras`: + `version bigint not null default 1`, + `hash_contenido bytea`,
+ `ultima_carga_en timestamptz`, + `origen_carga text check (origen_carga in ('api', 'csv',
'panel', 'semilla'))`. `municipalidad_id` no cambia nunca: la política de `update` exige que el
valor nuevo sea igual al viejo y `guardar_obra` no lo recibe.

`fichas_obra`: sin columnas nuevas; `que_se_construye` es la descripción y `fuente` toma
`'API'` o `'CSV'`, `datos_al` la hora de la carga.

Mapeo de la entrada de la API (ver [contracts/openapi.yaml](./contracts/openapi.yaml),
`ObraEntrada`):

| Campo API | Columna |
|---|---|
| `nombre` | `obras.nombre` |
| `descripcion` | `fichas_obra.que_se_construye` |
| `ejecutor` | `fichas_obra.ejecutor` |
| `monto.valor`, `monto.moneda` | `fichas_obra.monto`, `fichas_obra.moneda` |
| `plazo.inicio`, `plazo.fin` | `fichas_obra.plazo_inicio`, `fichas_obra.plazo_fin` |
| `avance_pct` | `fichas_obra.avance_pct` |
| `area` (GeoJSON `Polygon`) | `obras.area` |
| `estado` | `obras.estado` |

**Validación** (`validarObraEntrada`, dominio): ver research.md D-122 y D-123.

**Políticas nuevas** en `obras` y `fichas_obra`:

| Rol | select | insert | update | delete |
|---|---|---|---|---|
| `obravecina_api` | `municipalidad_id = api_municipalidad()` | igual (with check) | igual en `using` y `with check` | `false` |
| `authenticated` (CSV) | ya existe (lectura pública) | administración de esa municipalidad | administración de esa municipalidad | `false` |

**`guardar_obra(p_cui text, p_datos jsonb, p_version_esperada bigint) → jsonb`** (`security
invoker`): busca la obra visible para el rol que llama; si no existe, intenta insertarla con
`municipalidad_id` = `api_municipalidad()` (API) o la municipalidad de la funcionaria (CSV); si la
inserción choca con `obras_cui_key`, devuelve `{resultado: 'ajena'}`. Si existe y
`p_version_esperada` no coincide → `{resultado: 'version_distinta', version}`. Si
`hash_contenido` es igual → `{resultado: 'sin_cambios', version}`. Si no, actualiza `obras` y
`fichas_obra`, sube `version`, marca sucia la instantánea pública y, si cambió el área, marca las
propuestas pendientes; devuelve `{resultado: 'creada'|'actualizada', version}`.
`guardar_obra_api(p_clave_hash, p_municipalidad_id, …)` solo hace los dos `set_config(..., true)`
y llama a `guardar_obra` (camino PostgREST). `guardar_obras_lote(p_filas jsonb)` recorre filas
con `guardar_obra` y devuelve un resultado por fila (CSV).

### Suscripción a eventos — `suscripciones_webhook` (nueva)

| Columna | Tipo | Reglas |
|---|---|---|
| `id` | `uuid` PK | |
| `municipalidad_id` | `uuid` FK | la de la clave que la creó |
| `clave_id` | `uuid` FK `claves_api` | la clave creadora (con `webhooks:suscribir`) |
| `url` | `text` | `https://…`, ≤ 2048, validada (D-114) |
| `tipos` | `text[]` | no vacío, subconjunto de los cinco tipos |
| `secreto_cifrado` | `bytea` | AES-256-GCM (nonce ‖ texto ‖ etiqueta), dato asociado = `id` |
| `secreto_anterior_cifrado` | `bytea` | null salvo durante la rotación |
| `secreto_anterior_hasta` | `timestamptz` | `rotado_en + webhook.rotacion_secreto_horas` |
| `estado` | `text` | `activa` · `desactivada` |
| `creada_en`, `actualizada_en` | `timestamptz` | |

**Transiciones**: `activa → desactivada` (por la API con su clave, por el panel o al revocar la
clave creadora). Una suscripción desactivada no recibe envíos nuevos; sus envíos pendientes pasan
a `fallido` con motivo `suscripcion_desactivada`.

**Políticas**: `anon` y `obravecina_api`: nada. `authenticated`: `select` (sin columnas de
secreto) y `update (estado)` para administración de la municipalidad. `service_role`: todo (la API
de suscripciones la atiende el servidor tras verificar clave y alcance).

### Evento — `eventos_salida` (existe; columnas nuevas)

+ `obra_id uuid references obras`, + `punto_id uuid references puntos_foto`,
+ `expandido_en timestamptz`. Índice parcial `where expandido_en is null`. El `check` de
`schema_version = 1` se mantiene. Política nueva para `authenticated`: insertar `captura.aprobada`
y `punto.actualizado` solo desde las funciones de D-110 (mismas condiciones de rol que la
política de `respuesta.publicada`).

Claves de idempotencia:

| Tipo | Clave |
|---|---|
| `captura.aprobada` | `captura:<captura_id>:aprobada` |
| `punto.actualizado` | `punto:<punto_id>:v<version_punto>` |
| `respuesta.publicada` | `respuesta:<respuesta_id>:publicada` (existe) |
| `punto.sin_fotos` | `punto:<punto_id>:sin_fotos:<n_aviso>` |
| `resumen.semanal` | `resumen:<obra_id>:<año>-W<semana>` |

### Envío de evento — `envios_webhook` (nueva)

| Columna | Tipo | Reglas |
|---|---|---|
| `id` | `uuid` PK | |
| `evento_id` | `uuid` FK `eventos_salida` on delete cascade | |
| `suscripcion_id` | `uuid` FK `suscripciones_webhook` on delete cascade | único con `evento_id` |
| `municipalidad_id` | `uuid` | copia, para filtrar y borrar la demo |
| `estado` | `text` | `pendiente` · `entregado` · `fallido` |
| `intentos` | `smallint` | ≥ 0 |
| `proximo_intento_en` | `timestamptz` | índice parcial `where estado = 'pendiente'` |
| `bloqueado_hasta` | `timestamptz` | arriendo de `tomar_envios` |
| `ultimo_codigo` | `smallint` | código HTTP o null |
| `ultimo_motivo` | `text` | `tiempo`, `destino_no_permitido`, `redireccion`, `http_<código>`, `red`, `suscripcion_desactivada`, `plazo_vencido` |
| `creado_en`, `entregado_en` | `timestamptz` | |

Nunca se guarda el cuerpo de la respuesta del receptor ni la IP resuelta.

**Transiciones**: ver research.md D-118.

**Políticas**: `anon`, `obravecina_api`: nada. `authenticated`: `select` para administración de
la municipalidad (panel de fallidos) y `update (estado, proximo_intento_en)` solo de
`fallido → pendiente` (reintento manual). `service_role`: todo.

### Aviso de punto sin fotos — `avisos_punto_sin_fotos` (nueva)

`punto_id uuid primary key references puntos_foto on delete cascade`, `n_aviso integer`,
`avisado_en timestamptz`. Solo `service_role`. `aprobar_captura_con_evento` borra la fila del
punto; la tarea de cron la crea con `n_aviso + 1`.

### Contador de límites — `contadores_api` (nueva)

`sujeto bytea`, `ventana timestamptz`, `cuenta integer`; PK `(sujeto, ventana)`. Solo
`service_role`. `sujeto` es un HMAC con clave rotativa diaria; nunca una IP.

### Carga CSV — `cargas_csv` (nueva)

| Columna | Tipo | Reglas |
|---|---|---|
| `id` | `uuid` PK | |
| `municipalidad_id` | `uuid` FK | |
| `creada_por` | `text` | funcionaria |
| `nombre_archivo` | `text` | 1–200 |
| `contenido` | `text` | null al terminar |
| `filas_total`, `filas_procesadas` | `integer` | |
| `aceptadas`, `sin_cambios` | `integer` | |
| `rechazos` | `jsonb` | arreglo de problemas RFC 9457 con `fila` |
| `estado` | `text` | `procesando` · `terminada` · `fallida` |
| `creada_en`, `terminada_en` | `timestamptz` | |

**Políticas**: `authenticated` con rol administración de la municipalidad: `select`, `insert`,
`update`; `delete` `false`. `anon`, `obravecina_api`: nada.

## Reinicio de la demostración

`20261219006800_api_reinicio_demo.sql` reemplaza `reiniciar_demostracion()` con el mismo cuerpo
de `20261219005400` más, antes de `eventos_salida`: `envios_webhook`, `suscripciones_webhook`,
`avisos_punto_sin_fotos`, `cargas_csv` y `claves_api` de la municipalidad de demostración; y
`version = 1`, `hash_contenido = null` en la obra semilla. Sigue con `set search_path = ''`, sin
`SECURITY DEFINER`, `execute` solo para `service_role`, y no llama a ninguna función que emita
eventos (research.md D-110).
