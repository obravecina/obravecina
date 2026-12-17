# Research: Panel municipal y moderación

**Feature**: [spec.md](./spec.md) | **Plan**: [plan.md](./plan.md) | **Fecha**: 2026-12-17

Usa las decisiones comunes D-01 a D-19 de [001/research.md](../001-captura-guiada/research.md)
y las de la opinión D-40 a D-49. Aquí van las propias del panel (D-50 en adelante).

## D-50. Tres roles, sin aprobador

- **Decision**: Los roles siguen siendo los tres que ya admite `roles_funcionario.rol`:
  `administracion`, `moderacion` y `lectura`. No se agrega `aprobador`. Se consultan en cada
  acción con `roles_funcionario`, nunca desde la credencial (FR-017, FR-018).
  - Lectura ve el panel, las colas y la advertencia de grupos. No modera, no publica, no decide
    grupos y no abre la auditoría.
  - Moderación modera fotos y comentarios, decide grupos y guarda, publica, edita o retira
    respuestas.
  - Administración hace lo de moderación y, además, invita, da de baja, asigna roles, configura
    temas y la municipalidad, y consulta la auditoría.
  - La sesión del botón de demostración no es un cuarto rol: es la cuenta marcada de esa
    municipalidad, con el recorte de FR-025 (modera, publica y lee la auditoría; no invita, no
    da de baja, no cambia roles y no envía correos).
- **Rationale**: El spec ya nombraba estos tres papeles. Un cuarto rol partiría la moderación y
  la publicación, que el principio IV cierra con la misma persona que publica.
- **Alternatives considered**: Administración sin poder moderar (obliga a tener dos cuentas para
  un equipo chico). Un rol `aprobador` con publicación en dos pasos (el usuario lo descartó).

## D-51. Sesión de 12 horas, sin alargar, y sin IP en la auditoría

- **Decision**: En `amplify.jsonc`, `backend.auth.session.expiresIn` y `session.updateAge` quedan
  en 43200 segundos (12 horas). El mismo par se configura en Better Auth propio
  (`platform/docker`). `updateAge` igual a `expiresIn` evita que el uso empuje el vencimiento
  más allá de 12 horas (FR-034). Hoy el backend deja 7 días (ADR 0004).
  - El panel aplica además el valor de la municipalidad (`panel.sesion_max_horas`, de 1 a 12) y
    `panel.sesion_inactividad_min`. Eso vive en `actividad_panel` (`inicio`, `ultimo_uso`), sin
    columnas de IP ni de navegador.
  - `IdentidadFuncionarios` gana `inicio` en la sesión, `cerrarSesion` y
    `purgarSesionesVencidas`. La purga corre en `/api/cron`. Borra la fila de sesión, y con ella
    la IP y el navegador, a más tardar en la siguiente pasada (FR-035).
  - Esas columnas no se copian a `auditoria`, ni a registros, ni a analítica. El middleware
    `sin-ip-en-registros` sigue aplicando a las rutas del panel.
  - Las tablas de identidad de Amplify son de la plataforma: la purga entra por el adaptador, no
    por una migración de `public`. En Docker, el adaptador borra en el esquema `identidad`.
- **Rationale**: El primer despliegue mostró `ipAddress`, `userAgent` y un vencimiento de 7 días.
  FR-034 fija el máximo del rango. Borrar la fila cumple el borrado sin escribir en tablas que
  la plataforma no deja migrar.
- **Alternatives considered**: Dejar la IP hasta que la fila desaparezca sola (el usuario lo
  descartó). Anular las columnas y conservar la fila (el adaptador de Amplify no es dueño de esa
  tabla). Un tope distinto de 12 horas (queda fuera del rango del catálogo).

## D-52. Rechazo con borrado inmediato y cinco motivos

- **Decision**: El rechazo elige un código de `packages/domain/src/motivos-rechazo.ts`:
  `no_muestra_la_obra`, `datos_personales_visibles`, `contenido_inapropiado`, `duplicada`,
  `borrosa_o_mal_encuadrada`. El texto visible sale del catálogo. La nota interna es opcional,
  hasta `panel.nota_rechazo_max_caracteres`, y solo viaja al panel y a `auditoria`.
  - El objeto se borra con `AlmacenFotos.borrar` antes de confirmar. Sirve para la clave que esté
    en `cuarentena/` o en `revisadas/`. Si `borrar` falla, la fila no pasa a `rechazada` y no hay
    entrada de auditoría.
  - Si el objeto ya no está y el `update` aún no se confirmó, se puede reintentar: `borrar` es
    idempotente.
  - El cambio de estado corre con la credencial del funcionario (D-55), no con `service_role`.
- **Rationale**: La cola solo muestra capturas `revisada` (vista `cola_moderacion`). Un resto en
  `cuarentena/` se borra igual. El quinto motivo deja contar, en la auditoría, las fotos que no
  sirven por calidad.
- **Alternatives considered**: Esperar al ciclo de vida del bucket (la foto seguiría existiendo
  después del rechazo). Una lista abierta de motivos (no se puede contar). No guardar nota
  interna (el usuario pidió la nota).

## D-53. Borrador, publicación y `respuesta.publicada`

- **Decision**: `respuestas.estado` es `borrador`, `publicada` o `retirada`.
  - Guardar un borrador no es público y no escribe evento.
  - `borrador → publicada` es la aprobación (principio IV). En la misma transacción se inserta
    una fila en `eventos_salida` con `tipo = 'respuesta.publicada'` y
    `clave_idempotencia` única por respuesta. El cuerpo lleva el texto en español, la versión en
    inglés solo si `texto_en_estado = 'aprobada'`, el CUI, la fecha y un enlace. No lleva el
    nombre del funcionario.
  - Editar una publicada pone `editada` y guarda la versión anterior en `auditoria`. No inserta
    otro evento. La versión en inglés anterior pasa a `ausente` hasta una aprobación nueva
    (FR-030).
  - `publicada → retirada` guarda el motivo y no inserta evento. `retirada` no vuelve a
    `borrador`: una respuesta nueva es otra fila.
  - La entrega firmada del webhook queda en la especificación 008. Aquí solo se escribe la cola.
  - La propuesta en inglés usa `LlmProvider` cuando la municipalidad tiene la opción activa. No
    se llama al guardar un borrador sin pedir la traducción.
- **Rationale**: Un borrador deja corregir sin publicar. El evento único evita avisar dos veces
  por una edición. La 008 ya nombró `respuesta.publicada`.
- **Alternatives considered**: Publicar en el mismo paso, sin borrador. Un segundo rol que
  apruebe el borrador (el usuario lo descartó). Emitir el evento también al editar.

## D-54. Botón de demostración y funcionario de prueba

- **Decision**: Siguen los dos accesos, los dos en la municipalidad de demostración.
  - El botón crea una sesión con `demostracion = true` y sin segundo factor. El middleware que
    ya está en `server/src/middleware/segundo-factor.ts` solo la acepta si la base confirma que
    esa cuenta es la de la municipalidad marcada.
  - El funcionario de prueba es otra cuenta, con `roles_funcionario.rol = 'moderacion'`,
    contraseña y código TOTP. No lee la auditoría (eso queda para administración y para el
    botón, FR-015 y FR-025).
  - La contraseña, el secreto del código y los códigos de recuperación no se siembran en el
    repositorio. Las pruebas los generan en memoria. En un entorno desplegado los crea quien
    opera la instalación, fuera del repositorio.
  - El reinicio de cada `demo.reinicio_horas` borra y restaura los datos públicos de esa
    municipalidad, auditoría incluida, y no borra al usuario de identidad ni su fila de rol:
    forman parte del estado inicial (FR-026, FR-038).
- **Rationale**: El botón deja probar el panel en segundos (ADR 0008). La cuenta con código deja
  recorrer FR-001 sin abrir una excepción nueva en otra municipalidad.
- **Alternatives considered**: Solo el botón. Solo la cuenta con código, retirando el botón (chocaría
  con el principio II y el ADR 0008).

## D-55. Lectura solo ve los grupos

- **Decision**: La migración ya aplicada
  (`migrations/20261217161000_huellas_y_grupos.sql`) deja que cualquier rol de la municipalidad
  actualice `grupos_sospechosos` y `opiniones.estado`. No se edita. Una migración nueva reemplaza
  esas políticas:
  - `SELECT` de `grupos_sospechosos` sigue valiendo para los tres roles de la municipalidad de la
    obra, con `(select auth.uid())`.
  - `UPDATE` exige `rol in ('moderacion', 'administracion')`, `estado` final
    `reintegrado` o `mantenido_fuera`, y `decidido_por = (select auth.uid())`.
  - El `UPDATE` de `opiniones` sobre `estado` y `grupo_id` exige los mismos dos roles. Si no, lectura
    cambiaría las opiniones sin tocar el grupo.
  - `INSERT` y `DELETE` de grupos siguen cerrados para `authenticated`. El alta del grupo la hace
    la detección con `service_role`.
  - El `GRANT UPDATE` a `authenticated` se queda: en PostgreSQL el funcionario entra como un solo
    rol de base. Quien no puede actualizar es la política, no un grant distinto por persona.
  - La decisión y el cambio de estado de la foto o de la respuesta corren con la credencial del
    funcionario, para que la política se aplique en el pedido. `service_role` inserta la
    auditoría, borra el objeto y purga sesiones. No se usa para saltarse el rol.
- **Rationale**: FR-037 pide que la separación esté en la base. Hoy no lo está: la prueba de la
  003 solo exige ser funcionario de la municipalidad.
- **Alternatives considered**: Reescribir la migración aplicada (el siguiente despliegue falla por
  checksum, ADR 0004). Quitar el `GRANT UPDATE` a `authenticated` (también le quitaría el update a
  moderación). Filtrar el rol solo en la ruta (una credencial que llegue a PostgREST lo saltaría).

## D-56. Auditoría solo-agregar

- **Decision**: `auditoria` no tiene política de `UPDATE` ni de `DELETE` para `anon` ni para
  `authenticated`. `SELECT` lo tienen administración de la municipalidad y la cuenta del botón de
  demostración. La nota interna cabe en la entrada y no sale por la API pública.
  - `service_role` inserta. Al vencer `anonimizar_en`, el cron anula `persona_id` y
    `persona_nombre` y deja acción, elemento, motivo y hora (FR-032). Un disparador rechaza
    cualquier otro cambio. No es `SECURITY DEFINER`.
  - El reinicio de demostración, también `service_role`, borra filas solo donde
    `municipalidades.es_demostracion` es verdadero.
  - Nadie del panel edita ni borra una entrada (FR-015).
- **Rationale**: El principio III pide cuentas que no se puedan reescribir. La excepción del
  reinicio ya está en FR-026 y solo toca la municipalidad marcada.
- **Alternatives considered**: Dejar el `UPDATE` abierto a administración. Guardar la auditoría en
  un archivo fuera de la base (no viaja con el reinicio ni con las políticas).

## D-57. Contrato del panel

- **Decision**: Las rutas de la API viven en `contracts/panel.openapi.yaml`, bajo `/api/v1/panel`.
  Las pantallas, en `contracts/pantallas.md`. Los errores usan el mismo `Problema` que la 001.
  Los textos de error del panel son claves `errores.panel.<codigo>` en los dos catálogos.
  - Preguntas y puntos propuestos: el panel muestra el contador y el enlace. La acción de
    revisión no se implementa aquí (especificaciones 006 y 005). El enlace responde con la lista
    pendiente y dice que la decisión llega con esa especificación.
- **Rationale**: El mismo corte que la 003: el contrato que el panel expone queda en OpenAPI, y
  la 008 agrega después la entrega de webhooks.
- **Alternatives considered**: Un contrato solo de pantallas, sin OpenAPI (las pruebas de permiso
  de la API no tendrían esquema). Meter las acciones de 005 y 006 en este plan (son otras
  especificaciones).

## D-58. Catálogo de los números nuevos

- **Decision**: Dos claves nuevas, además de las que la 009 ya lista para el panel:
  - `panel.nota_rechazo_max_caracteres`: 280, rango 0–500, nivel municipalidad, solo hacia abajo.
  - `panel.respuesta_max_caracteres`: 1000, rango 280–2000, nivel municipalidad, solo hacia abajo.
  - Van al catálogo de `packages/domain` por el generador de parámetros (001 D-17). El inventario
    legible de la especificación 009 se actualiza en la misma implementación. No se edita en este
    plan: este cambio es solo de diseño.
  - `panel.sesion_max_horas` no se mueve: el servicio usa el máximo del rango (12) y la
    municipalidad solo puede bajarlo.
- **Rationale**: El principio XIII no deja un largo fijo fuera del catálogo. Bajar el largo no
  debilita los principios I a V.
- **Alternatives considered**: Fijar 280 y 1000 en la tabla (un número de comportamiento fuera
  del catálogo).
