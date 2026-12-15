# Data Model: Opinión de 10 segundos

**Feature**: [spec.md](./spec.md) | **Base**: [001/data-model.md](../001-captura-guiada/data-model.md)

Mismas reglas que la 001: RLS, grants explícitos y una política por operación y rol; `anon` sin
escritura; las escrituras de vecinos entran por el servidor (D-03, D-04).

## `temas`

| Campo | Tipo | Reglas |
|---|---|---|
| `id` | `uuid` PK | |
| `municipalidad_id` | `uuid` FK | |
| `texto_es`, `texto_en` | `text` | 2 a 40 caracteres cada uno (FR-005, FR-013) |
| `orden` | `smallint` | |
| `estado` | `text` | `activo` \| `retirado`; 8 activos como máximo por municipalidad |

Lectura pública de los temas activos; escritura solo de funcionarios con rol de administración
(004).

## `opiniones`

| Campo | Tipo | Reglas |
|---|---|---|
| `id` | `uuid` PK | |
| `punto_id`, `obra_id` | `uuid` FK | |
| `semana` | `date` | lunes de la semana de la captura en `America/Lima` (D-41) |
| `calificacion` | `smallint` | 1 a 5 (FR-002) |
| `temas` | `uuid[]` | 0 a `opinion.temas_max_por_opinion` elementos, temas de la municipalidad de la obra |
| `comentario` | `text` nullable | ya filtrado (D-42), `opinion.comentario_max_caracteres` como máximo |
| `comentario_tuvo_ocultamiento` | `boolean` | |
| `estado_comentario` | `text` nullable | `pendiente` \| `aprobado` \| `rechazado` (D-46) |
| `id_anonimo_semana` | `text` | **único** (D-41) |
| `estado` | `text` | `valida` \| `separada` |
| `grupo_id` | `uuid` FK nullable | `grupos_sospechosos` |
| `creada_en` | `timestamptz` | |

- **No tiene**: `captura_id` (D-40), IP, huella de red ni token.
- **Transiciones de `estado`**:
  - `valida → separada`: la detección agrupa (D-44);
  - `separada → valida`: un funcionario reintegra el grupo (FR-012), con auditoría (004).

  Nunca se borra (FR-012).

## `huellas_opinion` (vive `opinion.huella_red_horas`)

| Campo | Tipo | Reglas |
|---|---|---|
| `opinion_id` | `uuid` FK | |
| `huella_red` | `text` | HMAC con la clave del día (D-43) |
| `id_anonimo_semana` | `text` | para contar teléfonos distintos (FR-020) |
| `borrar_despues_de` | `timestamptz` | `creada + opinion.huella_red_horas`; el cron borra (FR-019) |

Solo `service_role`; ninguna política para `anon` ni `authenticated`.

## `grupos_sospechosos`

| Campo | Tipo | Reglas |
|---|---|---|
| `id` | `uuid` PK | |
| `punto_id` | `uuid` FK | |
| `dia` | `date` | en `America/Lima` |
| `calificacion`, `temas` | igual que la opinión | la firma del grupo |
| `cantidad`, `redes`, `telefonos` | `integer` | conteos al detectar; se conservan después del borrado de las huellas |
| `estado` | `text` | `separado` \| `reintegrado` \| `mantenido_fuera` |
| `decidido_por`, `decidido_en` | nullable | funcionario (004) |

## Vistas públicas (D-45)

| Vista | Columnas | Regla |
|---|---|---|
| `v_resultado_punto` | `punto_id`, `base`, `pocas_opiniones`, `promedio`, `distribucion[5]`, `temas_top` | últimas `opinion.ventana_semanas` semanas; con `base` menor que `opinion.minimo_publicar`, cifras nulas |
| `v_resultado_obra` | igual, por `obra_id` | suma de todos los puntos (FR-022) |
| `v_tendencia_semanal` | `obra_id`, `punto_id` nullable, `semana`, `base`, `pocas_opiniones`, `promedio` | cifra solo si `base` llega a `opinion.minimo_publicar` (FR-023) |

## `adopciones` (piloto, fuera del MVP; D-48)

No se crea en el MVP. Se deja el diseño para el piloto.

| Campo | Tipo | Reglas |
|---|---|---|
| `id` | `uuid` PK | |
| `punto_id` | `uuid` FK | |
| `correo_cifrado` | `bytea` | AES-256-GCM, nonce incluido |
| `version_clave` | `smallint` | para rotar `CLAVE_CORREOS` |
| `hash_correo` | `text` | HMAC; único por punto |
| `idioma` | `text` | `es` \| `en` |
| `estado` | `text` | `por_confirmar` \| `activa` |
| `token_confirmacion_hash`, `token_baja_hash` | `text` | solo hash; los enlaces llevan el token |
| `proximo_recordatorio` | `timestamptz` | cada 14 días (FR-016) |
| `creada_en` | `timestamptz` | sin confirmar a los 7 días, se borra |

No tiene ninguna columna ni relación con `opiniones` (FR-017). Solo `service_role`.

## Teléfono

`cola_envio` (001) gana el campo opcional `opinion` (calificación, temas y comentario sin filtrar,
que el servidor filtra al recibir), que se envía junto con la captura cuando vuelve la conexión.
