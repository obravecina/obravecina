# Data Model: Panel municipal y moderación

**Feature**: [spec.md](./spec.md) | **Base**: [001/data-model.md](../001-captura-guiada/data-model.md), [002/data-model.md](../002-difuminado-telefono/data-model.md), [003/data-model.md](../003-opinion-rapida/data-model.md)

Misma regla que la 001: RLS activo, grants explícitos y una política por operación y rol. `anon`
no escribe. Las políticas usan `(select auth.uid())`. Sin `SECURITY DEFINER`. La migración de
grupos ya aplicada no se edita (research.md D-55).

## `funcionarios`

La identidad (correo, contraseña, código) vive en el servicio de inicio de sesión. Esta tabla es
lo que el panel necesita de esa persona.

| Campo | Tipo | Reglas |
|---|---|---|
| `id` | `text` PK | 1 a 128 caracteres; el mismo valor que `auth.uid()` |
| `municipalidad_id` | `uuid` FK | `municipalidades`; obligatorio |
| `correo` | `text` | obligatorio; único por municipalidad |
| `nombre` | `text` | 1 a 120 caracteres |
| `estado` | `text` | `invitado` \| `activo` \| `de_baja` |
| `es_cuenta_demostracion` | `boolean` | verdadero solo en la cuenta del botón; una por municipalidad marcada |
| `es_funcionario_prueba` | `boolean` | verdadero solo en el funcionario de prueba de la municipalidad de demostración (FR-038) |
| `creado_en` | `timestamptz` | |

`SELECT`: el propio funcionario, o administración de su municipalidad. `INSERT`, `UPDATE` y
`DELETE` de `authenticated` cerrados: invita y da de baja el servidor después de comprobar el
rol, y la baja solo pasa `estado` a `de_baja`. No se borra la fila (la auditoría conserva el
vínculo hasta FR-032).

## `roles_funcionario` (columnas nuevas)

La tabla y `rol` (`administracion` \| `moderacion` \| `lectura`) ya existen. Se agregan:

| Campo | Tipo | Reglas |
|---|---|---|
| `asignado_por` | `text` nullable | 1 a 128 caracteres cuando viene; quién asignó el rol |
| `asignado_en` | `timestamptz` nullable | cuándo |

Sigue habiendo una fila por funcionario y municipalidad. La credencial no trae `rol`.

## `actividad_panel`

| Campo | Tipo | Reglas |
|---|---|---|
| `funcionario_id` | `text` PK | el de `funcionarios.id` |
| `inicio` | `timestamptz` | alta de la sesión; no se mueve si el servicio renueva la cookie |
| `ultimo_uso` | `timestamptz` | cada pedido del panel |

No tiene columnas de IP, de navegador ni de ubicación. Una prueba pgTAP falla si aparece alguna.
El panel cierra la sesión cuando `ultimo_uso` supera `panel.sesion_inactividad_min` o cuando
`inicio` supera el `panel.sesion_max_horas` de la municipalidad (FR-004, FR-034).

## Sesión en el servicio de inicio de sesión

No es una tabla de `public`. La describe el puerto `IdentidadFuncionarios` (D-51).

| Dato | Regla |
|---|---|
| Vencimiento guardado | 12 horas desde el alta; el uso no lo alarga |
| IP y navegador | los guarda el servicio; se borran con la fila al cerrar o vencer |
| Copia | no entran a `auditoria`, ni a registros, ni a `actividad_panel` |

## `capturas` (columnas nuevas)

| Campo | Tipo | Reglas |
|---|---|---|
| `motivo_rechazo` | `text` nullable | nulo, o uno de `no_muestra_la_obra`, `datos_personales_visibles`, `contenido_inapropiado`, `duplicada`, `borrosa_o_mal_encuadrada` |
| `nota_interna` | `text` nullable | hasta `panel.nota_rechazo_max_caracteres`; solo panel y auditoría |
| `moderada_por` | `text` nullable | `(select auth.uid())` de quien decidió |
| `moderada_en` | `timestamptz` nullable | |

Transiciones que agrega este panel a las de la 002:

- `revisada → aprobada`: moderación o administración; el objeto pasa a `aprobadas/`;
- `revisada → rechazada`: motivo obligatorio, objeto borrado antes de confirmar;
- `aprobada → retirada`: sale del time-lapse con motivo; la fila y la auditoría se quedan.

`SELECT` de la cola: los tres roles de la municipalidad, solo si `estado = 'revisada'` y
`revisada_en` no es nulo (la vista `cola_moderacion` sigue igual). `UPDATE` de moderación: solo
`moderacion` y `administracion`. Lectura no actualiza.

## `grupos_sospechosos` y `opiniones` (políticas, no columnas)

Sin columnas nuevas. La política nueva (D-55):

- `SELECT` de grupos: los tres roles de la municipalidad de la obra.
- `UPDATE` de grupos: solo `moderacion` y `administracion`; estado final `reintegrado` o
  `mantenido_fuera`; `decidido_por = (select auth.uid())`.
- `UPDATE` de `opiniones.estado` y `opiniones.grupo_id`: los mismos dos roles. Lectura no cambia
  el estado de las opiniones del grupo.
- `INSERT` y `DELETE` de grupos: cerrados para `authenticated`.

## `respuestas`

| Campo | Tipo | Reglas |
|---|---|---|
| `id` | `uuid` PK | |
| `obra_id` | `uuid` FK | obligatorio |
| `texto_es` | `text` | 1 a `panel.respuesta_max_caracteres` |
| `texto_en` | `text` nullable | mismo largo máximo; nulo si no hay propuesta |
| `texto_en_estado` | `text` | `ausente` \| `propuesta` \| `aprobada` |
| `texto_en_aprobada_por` | `text` nullable | obligatorio si `texto_en_estado = 'aprobada'` |
| `estado` | `text` | `borrador` \| `publicada` \| `retirada` |
| `editada` | `boolean` | verdadero tras editar una publicada |
| `publicada_en` | `timestamptz` nullable | se llena al publicar; no se mueve al editar |
| `retirada_en` | `timestamptz` nullable | |
| `motivo_retiro` | `text` nullable | 1 a 280 caracteres si el estado es `retirada` |
| `creada_por` | `text` | no se muestra en la página pública |
| `cita_opinion_id` | `uuid` nullable | comentario con `estado_comentario = 'aprobado'` |
| `cita_fragmento` | `text` nullable | hasta `opinion.comentario_max_caracteres`; sin hora ni calificación |
| `captura_id` | `uuid` nullable | captura `aprobada` de la misma obra |
| `creada_en` | `timestamptz` | |

Transiciones: `borrador → publicada` (escribe el evento), `publicada → publicada` con `editada`
(no escribe evento; `texto_en_estado` vuelve a `ausente`), `publicada → retirada` (no escribe
evento). `retirada` no vuelve atrás.

`SELECT`: los tres roles de la municipalidad, y la página pública solo si `estado = 'publicada'`.
`INSERT` y `UPDATE`: `moderacion` y `administracion`. Lectura no escribe.

## `eventos_salida`

| Campo | Tipo | Reglas |
|---|---|---|
| `id` | `uuid` PK | |
| `municipalidad_id` | `uuid` FK | |
| `tipo` | `text` | `captura.aprobada` \| `punto.actualizado` \| `resumen.semanal` \| `respuesta.publicada` \| `punto.sin_fotos` |
| `clave_idempotencia` | `text` | única; para una respuesta, `respuesta:{id}:publicada` |
| `cuerpo` | `jsonb` | solo datos públicos; `schema_version` 1; sin nombre de funcionario |
| `creado_en` | `timestamptz` | |

Este panel solo inserta `respuesta.publicada`, y solo en la transición a `publicada` (FR-036).
No hay `UPDATE` ni `DELETE` para `authenticated`. La entrega al receptor es la especificación 008.

## `auditoria`

| Campo | Tipo | Reglas |
|---|---|---|
| `id` | `uuid` PK | |
| `municipalidad_id` | `uuid` FK | |
| `persona_id` | `text` nullable | se anula al vencer el plazo |
| `persona_nombre` | `text` nullable | se anula junto con `persona_id` |
| `accion` | `text` | 1 a 80 caracteres; la lista de la 004 está en el dominio |
| `elemento_tipo` | `text` | `foto` \| `comentario` \| `grupo` \| `respuesta` \| `rol` \| `funcionario` \| `configuracion` |
| `elemento_id` | `text` nullable | |
| `motivo` | `text` nullable | el de la foto, el del retiro o el de la decisión |
| `nota_interna` | `text` nullable | hasta `panel.nota_rechazo_max_caracteres` |
| `detalle` | `jsonb` | la versión anterior del texto, cuando se edita una respuesta |
| `creada_en` | `timestamptz` | |
| `anonimizar_en` | `timestamptz` | `creada_en` más `auditoria.conservacion_anios` de esa municipalidad |

`anon` no la ve. `authenticated` solo tiene `SELECT`, y solo administración de la municipalidad
o la cuenta del botón de demostración. No hay política de `UPDATE` ni de `DELETE` para esos
roles. El cron, como `service_role`, anula el nombre al vencer y, en el reinicio, borra solo las
filas de la municipalidad de demostración. Un disparador sin `SECURITY DEFINER` rechaza cualquier
otro cambio de una fila ya escrita.

## Teléfono

Sin almacén nuevo. El panel no corre en el flujo del vecino.
