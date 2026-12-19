# Data Model: Preguntas con código de caso (006)

Todas las tablas son nuevas y van en migraciones aditivas `2026121900NNNN_*.sql` (D-91). Las
reglas comunes son las de 004 y 005:

- RLS activa en cada tabla, con una política por operación y rol, y `(select auth.uid())`.
- Sin `SECURITY DEFINER`. `anon` no lee ni escribe nada: todo pasa por el servidor.
- El servidor lee con `service_role` por vistas `security_invoker` y aplica los permisos del dominio.
- Fechas en `timestamptz` (UTC). Los días locales se calculan en `America/Lima` en el dominio.
- Los largos que dependen del catálogo los valida un disparador con `parametro_vigente(...)`.

## Tablas

### `casos`

| Columna | Tipo | Reglas |
|---|---|---|
| `id` | uuid PK | `gen_random_uuid()` |
| `obra_id` | uuid FK `obras` | not null |
| `codigo_hash` | text unique | `^[A-Za-z0-9_-]{43}$`; sha256 con prefijo `codigo-caso` (D-72) |
| `via` | text | `emergencia`, `denuncia` o `consulta` (FR-008) |
| `pregunta` | text | ya filtrada (FR-013); largo ≤ `caso.pregunta_max_caracteres` (disparador) |
| `idioma` | text | `es`, `en` u `otro` (D-76) |
| `marca` | text null | `sensible` o `peligro` |
| `barrera` | text null | `boton`, `lista` o `indeterminado`; obligatoria si hay `marca` o la vía no es `consulta` |
| `requiere_persona` | boolean | `true` si hay `marca`, la vía no es `consulta` o hubo "No me sirvió"; nunca vuelve a `false` |
| `estado` | text | `abierto`, `en_revision`, `respondido`, `atencion_personal`, `cerrado` o `archivado` |
| `motivo_archivo` | text null | `abusiva`, `spam`, `fuera_de_tema` u `otro`; obligatorio si `archivado` |
| `nota_interna` | text null | ≤ `panel.nota_rechazo_max_caracteres` |
| `caso_anterior_id` | uuid null FK `casos` on delete set null | D-89 |
| `creado_en` | timestamptz | `now()` |
| `ultima_actualizacion_en` | timestamptz | cambia con cada transición (D-83) |
| `ultima_respuesta_en` | timestamptz null | para el cierre sin reacción (FR-012) |
| `cerrado_en` | timestamptz null | al pasar a `cerrado` o `archivado` |
| `borrar_en` | timestamptz null | `cerrado_en + caso.retencion_dias`, con el valor vigente al cerrar (D-84) |

No hay ninguna columna de contacto, token, IP ni id anónimo (FR-011, SC-005).

**Transiciones** (disparador `validar_transicion_caso`; también `transicionCaso()` en el dominio):

```text
abierto ──(borrador guardado)──────────────▶ en_revision
abierto | en_revision | atencion_personal ──(respuesta aprobada)──▶ respondido
respondido ──("No me sirvió")───────────────▶ atencion_personal   (requiere_persona := true)
respondido ──("Me sirvió" | cron sin reacción)──▶ cerrado
abierto | en_revision | atencion_personal ──(archivar con motivo)──▶ archivado
cerrado, archivado: finales (solo lectura; el cron los borra en borrar_en)
```

**Vista para el vecino** (`estadoPublico()` del dominio): `abierto` y `en_revision` se muestran
como "Tu pregunta está siendo revisada". Si el caso está vencido, se muestra además "sigue en
revisión" con la fecha de la última actualización. `atencion_personal` se muestra como "Una
persona revisará tu caso". `respondido` y `cerrado` muestran la última respuesta aprobada, y
`archivado` muestra "No podemos responder esta pregunta" con el canal `general`.

### `respuestas_caso`

Historial de respuestas aprobadas. Nunca se sobrescribe.

| Columna | Tipo | Reglas |
|---|---|---|
| `id` | uuid PK | |
| `caso_id` | uuid FK `casos` on delete cascade | |
| `texto` | text | ≤ `panel.respuesta_max_caracteres` |
| `idioma` | text | `es` o `en` |
| `origen` | text | `borrador` (editado o no) o `persona` |
| `borrador_id` | uuid null FK `borradores_caso` | solo si `origen = 'borrador'`; prohibido si `requiere_persona` |
| `aprobada_por` | text | id del funcionario (`auth.uid()`) |
| `aprobada_en` | timestamptz | |
| `reaccion` | text null | `me_sirvio` o `no_me_sirvio`; una vez por respuesta |

### `borradores_caso`

Nunca se muestran al vecino. Un disparador impide insertar si el caso tiene `requiere_persona`,
`marca` o una vía distinta de `consulta` (FR-010, FR-019, FR-020).

| Columna | Tipo | Reglas |
|---|---|---|
| `id` | uuid PK | |
| `caso_id` | uuid FK `casos` on delete cascade | uno vigente por caso y respuesta pendiente |
| `texto` | text | validado por `validarBorrador()` (D-78) |
| `idioma` | text | igual al del caso, o `es` si el caso es `otro` |
| `fuera_de_tema` | boolean | la IA sugiere el canal general (caso límite) |
| `modelo` | text | id del modelo del catálogo |
| `prompt_version` | text | versión de las instrucciones |
| `fuentes` | jsonb | `["ficha", "pf:<id>", ...]`, sin texto |
| `creado_en` | timestamptz | |

### `preguntas_frecuentes`

Sin `caso_id` ni ningún vínculo con el caso (FR-024).

| Columna | Tipo | Reglas |
|---|---|---|
| `id` | uuid PK | |
| `obra_id` | uuid FK `obras` | |
| `pregunta_es`, `respuesta_es` | text | reescritas por el funcionario |
| `pregunta_en`, `respuesta_en` | text null | |
| `texto_en_estado` | text | `ausente`, `propuesta` o `aprobada` (como en 004) |
| `texto_en_aprobado_por` | text null | obligatorio si `aprobada` |
| `estado` | text | `publicada` o `retirada` |
| `publicada_por` | text | |
| `publicada_en`, `retirada_en` | timestamptz | |

Lectura pública solo por el servidor (`GET /api/v1/obras/{cui}/preguntas-frecuentes`), y solo las
`publicada`.

### `canales_oficiales`

| Columna | Tipo | Reglas |
|---|---|---|
| `id` | uuid PK | |
| `municipalidad_id` | uuid FK | |
| `tipo` | text | `emergencia`, `denuncia`, `tema_sensible` o `general` |
| `tema` | text null | para `tema_sensible`: `corrupcion`, `acoso_violencia`, `legal`, `salud` o `danos_propiedad` |
| `nombre_es`, `nombre_en` | text | |
| `telefono` | text null | `^[0-9+ ]{3,20}$` |
| `enlace` | text null | `https://` solamente |
| `orden` | smallint | |
| `activo` | boolean | |

Check: `telefono` o `enlace`, al menos uno. Los teléfonos de emergencia del país salen de
`perfil-pais-pe.json` (D-81) y se suman a los de esta tabla. Cada cambio queda en la auditoría
(`elemento_tipo = 'canal'`).

### `palabras_clave`

Solo agrega palabras a la lista por defecto del dominio (D-75).

| Columna | Tipo | Reglas |
|---|---|---|
| `id` | uuid PK | |
| `municipalidad_id` | uuid FK | |
| `termino` | text | 2–60 caracteres; se guarda tal cual y se pliega al comparar |
| `idioma` | text | `es` o `en` |
| `tipo` | text | `sensible` o `peligro` |
| `creado_por`, `creado_en`, `retirado_en` | | una palabra agregada se puede retirar; las del dominio no |

Cada cambio queda en la auditoría (`elemento_tipo = 'palabra_clave'`, FR-022).

### `fichas_obra` (D-80)

| Columna | Tipo | Reglas |
|---|---|---|
| `obra_id` | uuid PK FK `obras` | |
| `que_se_construye` | text | |
| `ejecutor` | text | |
| `monto` | numeric(14,2) | ≥ 0 |
| `moneda` | text | `PEN` por defecto |
| `plazo_inicio`, `plazo_fin` | date | `plazo_fin >= plazo_inicio` |
| `avance_pct` | numeric(5,2) | 0–100 |
| `fuente` | text | por ejemplo, "Datos de demostración" |
| `datos_al` | timestamptz | fecha de los datos (FR-004) |

Datos públicos: los lee el servidor, y la 008 los llenará después.

### `cupos_caso` (D-74)

| Columna | Tipo | Reglas |
|---|---|---|
| `id_anonimo_dia` | text PK | `^[A-Za-z0-9_-]{43}$`; HMAC con ámbito `caso_dia` |
| `dia` | date | día de Lima |
| `usados` | smallint | 1 a `caso.preguntas_por_telefono_dia` |

Solo `service_role`. Sin vínculo con el caso. El cron borra los días anteriores.

### `consumo_ia` (D-79)

`(municipalidad_id, mes date, usd_estimado numeric(10,4))`, PK `(municipalidad_id, mes)`. Solo
`service_role`.

## Cambios aditivos a tablas existentes

- `auditoria.elemento_tipo`: se amplía el `check` con `caso`, `pregunta_frecuente`, `canal` y
  `palabra_clave`. El `detalle` de una entrada `caso` nunca lleva la pregunta, la respuesta ni el
  id de una pregunta frecuente (D-84, D-87).
- `claves_rotativas.ambito`: se amplía el `check` con `caso_dia`.
- `parametros_defecto`: cinco claves nuevas (seis con D-79), generadas desde el catálogo (D-92).

## Vistas (solo `service_role`)

- `v_panel_casos`: casos con obra, municipalidad, `vencido` calculado (D-83),
  `prioridad` (emergencia 1, denuncia o sensible 2, peligro 3, vencido 4, resto 5), último
  borrador y última respuesta. **Sin `codigo_hash`.**
- `v_panel_casos_totales`: conteos por obra, vía, barrera, marca y estado. Sin texto ni ids
  (FR-022, FR-028).
- `v_caso_publico`: lo mínimo para "Ver mi caso": estado público, última respuesta aprobada,
  idioma, `ultima_actualizacion_en`, `obra_cui` y si es archivado. Sin marca, barrera ni notas.

## RLS por rol (resumen)

| Tabla | anon | authenticated: lectura | authenticated: moderación y administración | service_role |
|---|---|---|---|---|
| `casos` | nada | select de su municipalidad **sin** sensibles | select de su municipalidad; update de estado, motivo y nota | todo |
| `respuestas_caso`, `borradores_caso` | nada | select si ve el caso | select; insert de respuesta | todo |
| `preguntas_frecuentes` | nada | select | select, insert, update | todo |
| `canales_oficiales`, `palabras_clave` | nada | select | select; administración: insert y update | todo |
| `fichas_obra` | nada | select | select | todo |
| `cupos_caso`, `consumo_ia` | nada | nada | nada | todo |

"Sensible" significa `via in ('emergencia', 'denuncia') or marca is not null` (FR-028).
