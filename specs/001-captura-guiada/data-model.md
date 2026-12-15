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
| `codigo` | `text` | único, 8 caracteres de un alfabeto sin ambigüedades (D-25) |
| `nombre_publico` | `text` | hasta 60 caracteres (005, FR-018) |
| `lat`, `lng` | `numeric(9,6)` | rangos geográficos válidos |
| `radio_m` | `smallint` | dentro del rango de `captura.radio_validacion_m` (FR-003) |
| `rumbo_ref` | `smallint` | 0 a 359 |
| `inclinacion_ref` | `smallint` | −90 a 90 |
| `estado` | `text` | `activo` \| `inactivo` |
| `foto_referencia_id` | `uuid` FK → `capturas` nullable | última aprobada; da la silueta (FR-010 si es nulo) |

### `capturas`

| Campo | Tipo | Reglas |
|---|---|---|
| `id` | `uuid` PK | |
| `punto_id` | `uuid` FK → `puntos_foto` | obligatorio |
| `capturada_en` | `timestamptz` | momento de la captura en el teléfono; no puede estar en el futuro ni tener más de `captura.envio_pendiente_max_horas` al recibirse (FR-018) |
| `modo_guia` | `text` | `completa` \| `solo_silueta` \| `sin_silueta` \| `manual` (FR-016) |
| `captura_manual` | `boolean` | FR-009 |
| `ubicacion_imprecisa` | `boolean` | FR-003 |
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

### `claves_rotativas` (común, D-07)

| Campo | Tipo | Reglas |
|---|---|---|
| `ambito` | `text` | `captura_dia` \| `opinion_semana` \| `propuesta_semana` \| `huella_red_dia` |
| `periodo` | `text` | `2026-12-14` o `2026-W51` |
| `clave` | `bytea` | 32 bytes aleatorios |
| `borrar_despues_de` | `timestamptz` | fin del periodo más un margen; el cron borra |

Solo `service_role` la lee. No tiene políticas para `anon` ni para `authenticated`.

## Vistas públicas (solo lectura para `anon`)

- `v_puntos_publicos`: `codigo`, `nombre_publico`, `lat`, `lng`, `radio_m`, `rumbo_ref`,
  `inclinacion_ref`, `estado`, nombre de la obra, estado de la obra y la ruta de la silueta. Solo
  puntos de obras visibles.

## Teléfono (IndexedDB, nunca en el servidor)

| Almacén | Contenido | Vida |
|---|---|---|
| `dispositivo` | `tokenDispositivo` (256 bits aleatorios) | permanente; se borra con los datos de la app |
| `preferencias` | idioma, versión del aviso de privacidad aceptada (D-26) | permanente |
| `cola_envio` | foto **difuminada**, `punto_codigo`, `capturada_en`, `modo_guia`, marcas, intentos | hasta `captura.envio_pendiente_max_horas` desde la captura (FR-018) |
| `cache_puntos` | ficha del punto y silueta (también en la caché de Workbox) | hasta que cambie el punto |

La foto sin difuminar no se guarda aquí: la regla es de la especificación 002, que solo permite
una foto pendiente de difuminar en el espacio privado de la app, nunca en la galería.
