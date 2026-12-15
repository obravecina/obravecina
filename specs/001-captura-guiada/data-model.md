# Data Model: Captura guiada

**Feature**: [spec.md](./spec.md) | **Research**: [research.md](./research.md)

Las tablas viven en el esquema `public` del PostgreSQL del backend (D-03). Cada tabla tiene RLS
activado, grants explícitos y una política por operación y rol. `anon` no escribe en ninguna
tabla. Las escrituras de vecinos entran por el servidor como `service_role` (D-04).

## Servidor

### `municipalidades` (base común; la detalla la especificación 004)

| Campo | Tipo | Reglas |
|---|---|---|
| `id` | `uuid` PK | `gen_random_uuid()` |
| `nombre` | `text` | 3 a 120 caracteres |
| `es_demostracion` | `boolean` | por defecto `false`; solo la cambia quien opera la instalación (004) |

### `obras`

| Campo | Tipo | Reglas |
|---|---|---|
| `id` | `uuid` PK | |
| `municipalidad_id` | `uuid` FK → `municipalidades` | obligatorio |
| `cui` | `text` | único; formato validado en el dominio (008) |
| `nombre` | `text` | obligatorio |
| `area` | `jsonb` | polígono GeoJSON válido (D-06), usado por 005 |
| `estado` | `text` | `activa` \| `terminada` \| `inactiva` |

### `puntos_foto`

| Campo | Tipo | Reglas |
|---|---|---|
| `id` | `uuid` PK | |
| `obra_id` | `uuid` FK → `obras` | obligatorio |
| `codigo` | `text` | único, 8 caracteres de `23456789ABCDEFGHJKMNPQRSTVWXYZ` (sin 0, 1, I, L, O ni U; D-25; igual que `CodigoPunto` del contrato) |
| `nombre_publico` | `text` | hasta 60 caracteres (005, FR-018) |
| `lat`, `lng` | `numeric(9,6)` | rangos geográficos válidos |
| `radio_m` | `smallint` | dentro del rango de `captura.radio_validacion_m` (FR-003); un trigger lo lee de `parametros_defecto`, sin literales |
| `rumbo_ref` | `smallint` | 0 a 359 |
| `inclinacion_ref` | `smallint` | −90 a 90 |
| `estado` | `text` | `activo` \| `inactivo` |
| `foto_referencia_id` | `uuid` FK → `capturas` nullable | última aprobada; da la silueta (FR-010 si es nulo). La FK llega con T043, cuando exista `capturas` |

### `capturas`

| Campo | Tipo | Reglas |
|---|---|---|
| `id` | `uuid` PK | |
| `punto_id` | `uuid` FK → `puntos_foto` | obligatorio |
| `capturada_en` | `timestamptz` | momento de la captura en el teléfono; no puede estar en el futuro ni tener más de `captura.envio_pendiente_max_horas` al recibirse (FR-018) |
| `modo_guia` | `text` | `completa` \| `solo_silueta` \| `sin_silueta` \| `manual` (FR-016) |
| `captura_manual` | `boolean` | FR-009 |
| `ubicacion_imprecisa` | `boolean` | FR-003 |
| `enviada_desde_cola` | `boolean` | la foto esperó en `cola_envio` del teléfono antes de enviarse (FR-018); la moderación lo ve, como `captura_manual` y `ubicacion_imprecisa` |
| `enviada_en` | `timestamptz` | cuándo llegó el pedido al servidor; con `capturada_en` muestra cuánto esperó la foto |
| `id_anonimo_dia` | `text` | HMAC con la clave del día (D-07); **nunca** el token del teléfono |
| `estado` | `text` | ver transiciones |
| `objeto` | `text` | clave en el bucket; nunca el nombre original del archivo |

- **Unicidad**: `unique (punto_id, id_anonimo_dia, (capturada_en at time zone 'America/Lima')::date)`
  aplica una captura por teléfono, punto y día (FR-017). Por eso
  `captura.fotos_por_telefono_punto_dia` es solo código y vale 1: cambiarlo exige cambiar esta
  restricción en una migración nueva.
- **Sin ubicación**: la tabla no tiene ninguna columna de ubicación del vecino (FR-004, SC-006).
  Una prueba pgTAP falla si aparece alguna columna con nombre de coordenada.
- **Transiciones de estado**:
  - `reservada → en_cuarentena`: se recibió el objeto en `cuarentena/`;
  - `en_cuarentena → aprobada` o `rechazada`: moderación (004), después de la revisión del
    servidor (002);
  - `reservada → vencida`: no llegó el objeto en 15 min; el cron la limpia.
  - Un reintento del mismo teléfono (por ejemplo, desde `cola_envio`) sobre una captura
    `reservada` vuelve a firmar la subida de esa misma fila. Una `vencida` sigue contando para la
    unicidad: ese teléfono ya no puede capturar ese punto ese día.
- **Permisos**: `anon` y `authenticated` no tienen ningún permiso sobre `capturas`; la API las
  lee y escribe con `service_role`, que solo puede cambiar `estado` y `objeto` de una fila ya
  creada. La moderación (004) sumará sus políticas para funcionarios.

### `claves_rotativas` (común, D-07)

| Campo | Tipo | Reglas |
|---|---|---|
| `ambito` | `text` | `captura_dia` \| `opinion_semana` \| `propuesta_semana` \| `huella_red_dia` |
| `periodo` | `text` | `2026-12-14` o `2026-W51` |
| `clave` | `bytea` | 32 bytes aleatorios |
| `borrar_despues_de` | `timestamptz` | fin del periodo más un margen; el cron borra |

Solo `service_role` la lee. No tiene políticas para `anon` ni para `authenticated`.

### `cron_llamadas` y `cron_tareas` (común, ADR 0009)

| Tabla | Campos | Reglas |
|---|---|---|
| `cron_llamadas` | `id`, `ventana`, `llamada_en` | una fila por llamada aceptada a `/api/cron`; límite `cron.llamadas_max_ventana` |
| `cron_tareas` | `tarea`, `ventana`, `reservada_en` | PK (`tarea`, `ventana`): cada tarea corre una vez por ventana |

`ventana` es el inicio del intervalo de `cron.intervalo_horas` (UTC). Cada llamada borra las filas
de ventanas anteriores. Sin datos de vecinos; solo `service_role` las lee y las escribe.

## Vistas públicas (solo lectura para `anon`)

- `v_puntos_publicos`: `codigo`, `nombre_publico`, `lat`, `lng`, `radio_m`, `rumbo_ref`,
  `inclinacion_ref`, `estado`, nombre de la obra, estado de la obra y la ruta de la silueta. Solo
  puntos de obras visibles. La silueta es el objeto `reducidas/<foto_referencia_id>-silueta.webp`
  del bucket privado (D-08), o nula si el punto no tiene foto de referencia.

## Teléfono (IndexedDB, nunca en el servidor)

| Almacén | Contenido | Vida |
|---|---|---|
| `dispositivo` | `tokenDispositivo` (256 bits aleatorios) | permanente; se borra con los datos de la app |
| `preferencias` | idioma, versión del aviso de privacidad aceptada (D-26) | permanente |
| `cola_envio` | foto **difuminada**, `punto_codigo`, `capturada_en`, `modo_guia`, marcas, intentos y la **ubicación de la captura** (`lat`, `lng`, `precisionM`) | hasta `captura.envio_pendiente_max_horas` desde la captura (FR-018); la entrada entera, con su ubicación, se borra al enviarse, al vencer o si el vecino la borra (principio I) |
| `cache_puntos` | ficha del punto y silueta (también en la caché de Workbox) | hasta que cambie el punto |

La ubicación de `cola_envio` es la única copia de la ubicación del vecino fuera del pedido:
sirve para que el servidor valide el radio cuando la foto se envía más tarde (FR-003, D-22), nunca
llega a ninguna tabla y no se guarda en ningún otro almacén del teléfono.

La foto sin difuminar no se guarda aquí: la regla es de la especificación 002, que solo permite
una foto pendiente de difuminar en el espacio privado de la app, nunca en la galería.
