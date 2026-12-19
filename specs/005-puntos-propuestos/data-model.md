# Data Model: Puntos propuestos por vecinos

**Feature**: [spec.md](./spec.md) | **Base**: [001/data-model.md](../001-captura-guiada/data-model.md), [002/data-model.md](../002-difuminado-telefono/data-model.md), [004/data-model.md](../004-panel-municipal/data-model.md)

Misma regla que la 001 y la 004: RLS activo, grants explícitos y una política por operación y rol.
`anon` no escribe. Las políticas usan `(select auth.uid())`. Sin `SECURITY DEFINER`. Las
migraciones ya aplicadas no se editan: todo cambio es una migración nueva, compatible con la
anterior. Los números salen de `parametro_vigente` (D-17), nunca de literales.

## `propuestas_punto` (nueva)

| Campo | Tipo | Reglas |
|---|---|---|
| `id` | `uuid` PK | `gen_random_uuid()` |
| `obra_id` | `uuid` FK | `obras`; obligatorio |
| `codigo_hash` | `text` | único; `sha256` en base64url (43 caracteres) del código de 12 caracteres (D-62) |
| `secreto_subida_hash` | `text` nullable | hash del secreto de un solo uso; se anula al confirmar (D-62) |
| `estado` | `text` | ver transiciones |
| `lat`, `lng` | `numeric(9,6)` nullable | obligatorios hasta archivar; se anulan al archivar (D-69) |
| `rumbo` | `smallint` nullable | 0 a 359; obligatorio hasta archivar |
| `rumbo_origen` | `text` | `brujula` \| `mapa` (FR-001) |
| `inclinacion` | `smallint` nullable | −90 a 90; nulo si no hubo sensor |
| `motivo_vecino` | `text` nullable | ya filtrado (D-42); 1 a `propuesta.motivo_max_caracteres`; se anula al archivar |
| `capturada_en` | `timestamptz` | hora de captura; fija la semana del cupo (FR-021) |
| `objeto` | `text` nullable | clave en el almacén (`cuarentena/…` o `revisadas/…`), como `capturas.objeto`; nulo tras borrar |
| `foto_estado` | `text` | `reservada` \| `en_cuarentena` \| `revisada` \| `borrada` \| `vencida` \| `convertida` |
| `duplicado_punto_id` | `uuid` FK nullable | `puntos_foto` (D-63) |
| `duplicado_propuesta_id` | `uuid` FK nullable | `propuestas_punto` (D-63); `CHECK` de que no apunte a sí misma |
| `area_revisar` | `boolean` | por defecto `false`; el disparador del área lo pone en `true` (D-68) |
| `area_no_cumple` | `text` nullable | `dentro` \| `lejos` (D-68) |
| `motivo_rechazo` | `text` nullable | uno de los cinco de D-71; obligatorio si `estado = 'rechazada'` |
| `nota_interna` | `text` nullable | hasta `panel.nota_rechazo_max_caracteres`; solo panel y auditoría |
| `punto_id` | `uuid` FK nullable | `puntos_foto`; el punto creado o el de la fusión |
| `ajustada` | `boolean` | verdadero si hubo ajuste de ubicación o rumbo |
| `decidida_por` | `text` nullable | `funcionarios.id`; obligatorio al decidir |
| `decidida_en` | `timestamptz` nullable | |
| `archivada_en` | `timestamptz` nullable | cuando el cron archiva (D-69) |
| `creada_en` | `timestamptz` | `now()` |

**No tiene** identificador del teléfono, token, IP ni huella de red (FR-014, FR-019).

**Índices**: `(obra_id, estado)`; `(estado, decidida_en)` para el archivo.

**Transiciones de `estado`** (disparador como el de `capturas`):

```text
reservada ──confirmar──▶ en_revision ──aprobar──────────▶ aprobada
    │                        ├──ajustar y aprobar───────▶ ajustada
    │                        ├──fusionar────────────────▶ fusionada
    │                        └──rechazar────────────────▶ rechazada
    └──vence sin confirmar──▶ vencida   (el cron borra la fila y su objeto)
```

`ajustada` es "aprobada con datos corregidos": cuenta como aprobada para el máximo y para el
enlace al punto. Ningún estado final vuelve atrás.

**Reglas**:

- `aprobada` y `ajustada` exigen `punto_id`, un punto nuevo de la misma obra. `fusionada` exige
  `punto_id`, un punto `activo` de la misma obra al momento de fusionar (FR-008, FR-023).
- `rechazada` exige `motivo_rechazo`, y el objeto se borra antes de confirmar (FR-009).
- La inserción la hace `service_role` en `POST /v1/propuestas`, después de las revisiones (D-67).

**RLS**:

- `anon`: sin acceso. La consulta por código pasa por el servidor (D-62).
- `authenticated` `SELECT`: los tres roles de la municipalidad de la obra.
- `authenticated` `UPDATE`: moderación y administración de esa municipalidad, solo desde
  `en_revision` hacia un estado final, con `decidida_por = (select auth.uid())` (D-64).
- `INSERT` y `DELETE` de `authenticated` cerrados. El cron y el reinicio de demostración usan
  `service_role`.

## `cupos_propuesta` (nueva)

| Campo | Tipo | Reglas |
|---|---|---|
| `id_anonimo_semana` | `text` PK | 43 caracteres base64url; `HMAC(clave propuesta_semana, token ‖ obra ‖ semana)` (D-07, D-61) |
| `obra_id` | `uuid` FK | `obras` |
| `semana` | `date` | lunes de la semana de captura en `America/Lima` |

Sin hora de alta, sin correlativo y sin referencia a la propuesta (FR-019). Se inserta en la misma
transacción que pasa la propuesta a `en_revision` (FR-020). El cron borra
`semana < lunes actual − propuesta.cupo_retencion_semanas semanas`. RLS activo sin políticas para
`anon` ni para `authenticated`: solo `service_role`.

## `puntos_foto` (sin columnas nuevas)

- Política nueva `INSERT` para moderación y administración de la municipalidad de la obra, solo con
  `estado = 'activo'` (D-64).
- Política nueva `UPDATE` de `estado` para los mismos roles (D-65).
- Disparador nuevo `puntos_foto_maximo` (alta como `activo` o paso a `activo`): bloquea la fila de
  la obra (`for update`), cuenta los puntos activos y falla con `check_violation` si superan
  `parametro_vigente('obra.puntos_max_activos', municipalidad, obra, null)` (FR-012, SC-006).

## `capturas` (columnas nuevas)

| Campo | Tipo | Reglas |
|---|---|---|
| `origen` | `text` | `vecino` \| `propuesta`; por defecto `vecino` |
| `propuesta_id` | `uuid` FK nullable | `propuestas_punto`; obligatorio si `origen = 'propuesta'` |

- `id_anonimo_dia` pasa a nullable con `CHECK (origen = 'propuesta' or id_anonimo_dia is not null)`.
  Las filas existentes no cambian.
- Política nueva `INSERT` para moderación y administración: solo `origen = 'propuesta'`,
  `estado = 'revisada'` y una `propuesta_id` de su municipalidad (D-59).
- El plazo de `fotos.cuarentena_max_dias` de esa captura cuenta desde `capturada_en` de la
  propuesta (D-70).

## `valores_parametro` (nueva; forma de la 009, alcance de la 005)

| Campo | Tipo | Reglas |
|---|---|---|
| `id` | `uuid` PK | |
| `nivel` | `text` | `CHECK (nivel = 'obra')` en esta especificación |
| `municipalidad_id` | `uuid` FK | obligatorio |
| `obra_id` | `uuid` FK nullable | obligatorio con `nivel = 'obra'` |
| `punto_id` | `uuid` FK nullable | nulo en esta especificación |
| `clave` | `text` | `CHECK (clave = 'obra.puntos_max_activos')` en esta especificación |
| `valor` | `jsonb` | dentro del rango del catálogo; lo valida un disparador contra `parametros_defecto` |
| `cambiado_por` | `text` | `funcionarios.id` |
| `cambiado_en` | `timestamptz` | |

Único `(nivel, obra_id, clave)`. `SELECT` para los tres roles de la municipalidad. `INSERT` y
`UPDATE` solo para administración, y un disparador rechaza un valor menor que los puntos activos de
la obra (FR-026). `parametro_vigente` lee este valor antes del defecto (D-66).

## `obras` (disparador nuevo)

`obras_area_cambia` (`after update of area`): pone `area_revisar = true` en las propuestas
`en_revision` de la obra (FR-024, D-68). No calcula geometría.

## `auditoria` (valores nuevos)

`elemento_tipo` suma `propuesta` y `punto` con una migración nueva que reemplaza el `CHECK`.
Acciones:

| Acción | Elemento | Detalle |
|---|---|---|
| `propuesta.aprobada` | propuesta | `puntoId`, nombre público |
| `propuesta.ajustada` | propuesta | `puntoId`, nombre público, qué se corrigió (ubicación, rumbo) |
| `propuesta.fusionada` | propuesta | `puntoId` |
| `propuesta.rechazada` | propuesta | motivo, nota interna si hubo |
| `punto.desactivado` / `punto.reactivado` | punto | `obraId` |
| `configuracion.cambiada` | configuracion | clave, valor anterior y nuevo, `obraId` (principio XIII) |
| `fotos.borradas_por_plazo` | foto | cuántas, obra; incluye fotos de propuestas (009 FR-020) |

La auditoría no guarda el motivo del vecino ni la ubicación de la propuesta.

## Teléfono (IndexedDB)

| Almacén | Contenido | Vida |
|---|---|---|
| `cola_envio` (tipo `propuesta`) | foto difuminada, obra, ubicación y precisión, rumbo y origen, inclinación, motivo, hora de captura | hasta enviarse, vencer (`captura.envio_pendiente_max_horas`) o borrarla; la ubicación se va con la entrada (principio I) |
| `mis_propuestas` | código, obra, fecha de envío, último estado conocido; o, si el servidor no la aceptó, la clave del motivo sin código | hasta que la vecina borra los datos de la app |

El token del dispositivo vive donde ya vive (D-07). No se copia en `mis_propuestas`.

## Dominio (`packages/domain`)

| Módulo | Qué decide | FR |
|---|---|---|
| `geo.ts` (+ `dentroDelArea`, `distanciaAlBordeM`) | geometría pura | FR-003 |
| `propuestas.ts` | resultado de lugar (`fuera_seguro`, `cerca_seguro`, `impreciso`), duplicado, transiciones, cupo y semana, archivo | FR-003, FR-004, FR-011, FR-019 a FR-025 |
| `motivos-rechazo-propuesta.ts` | lista cerrada de cinco | FR-006 |
| `codigo-propuesta.ts` | generar, normalizar (sin guiones, mayúsculas) y hacer hash | FR-005 |
| `panel-roles.ts` (+ `puedeDecidirPropuesta`, `puedeCambiarMaximoPuntos`) | permisos | FR-006, FR-026 |
