# Research: Puntos propuestos por vecinos

**Feature**: [spec.md](./spec.md) | **Base**: [001/research.md](../001-captura-guiada/research.md)
(D-01 a D-26), [002/research.md](../002-difuminado-telefono/research.md) (D-30 a D-39),
[003/research.md](../003-opinion-rapida/research.md) (D-40 a D-49) y
[004/research.md](../004-panel-municipal/research.md) (D-50 a D-58).

Decisiones propias: D-59 a D-71. Lo que ya decidieron 001 a 004 no se repite: escrituras de
vecinos por el servidor (D-04), geometría en el dominio sin PostGIS (D-06), identificadores que
rotan (D-07), catálogo de parámetros (D-17), cola sin conexión (D-24), filtro de datos personales
(D-42), tres roles (D-50), cambios con la credencial del funcionario (D-55) y auditoría
solo-agregar (D-56).

## D-59. La propuesta es una tabla propia; su foto se vuelve captura al decidir

- **Decision**: `propuestas_punto` guarda la propuesta. Su primera foto sigue el mismo camino que
  una captura en el almacén (`cuarentena/` → revisión del servidor de la 002 → `revisadas/`), pero
  no es una fila de `capturas` mientras no hay punto. Al aprobar o fusionar, el servidor inserta
  una fila en `capturas` con el mismo `objeto`, estado `revisada`, `origen = 'propuesta'` y el
  punto nuevo o el elegido. Desde ahí entra a la cola de moderación normal de la 004 (FR-007,
  FR-008). Al rechazar, `AlmacenFotos.borrar` borra el objeto antes de confirmar, como en D-52
  (FR-009).
  - `capturas` recibe dos columnas compatibles con la versión anterior: `origen`
    (`vecino` \| `propuesta`, por defecto `vecino`) y `propuesta_id` (nullable). `id_anonimo_dia`
    pasa a admitir `null` solo cuando `origen = 'propuesta'`: la foto de una propuesta no trae el
    identificador diario del teléfono (FR-014) y no gasta el límite diario de capturas de la 001.
  - El plazo de la cuarentena sigue contando desde la subida de la foto de la propuesta, no desde
    la decisión, para que aprobar no alargue la vida de una foto sin moderar (D-70).
- **Rationale**: `capturas.punto_id` es obligatorio y el límite diario depende de
  `id_anonimo_dia`. Hacer nullable el punto rompería las consultas y las políticas de la 001 a la
  004. Reutilizar el almacén y la revisión del servidor cumple FR-002 sin una segunda tubería.
- **Alternatives considered**: `capturas.punto_id` nullable (toca todas las vistas de la 004);
  crear el punto como `inactivo` al proponer (aparecería en el conteo y en la auditoría de puntos
  antes de una decisión humana).

## D-60. Distancia y área en el dominio, con el margen de la precisión

- **Decision**: `packages/domain/src/geo.ts` suma `dentroDelArea(coordenada, area)` y
  `distanciaAlBordeM(coordenada, area)`. El área es el GeoJSON `Polygon` o `MultiPolygon` que ya
  guarda `obras.area`; los huecos cuentan como "fuera", como manda GeoJSON. La distancia al borde
  usa la distancia a cada segmento sobre una proyección local equirectangular, suficiente a menos
  de 1 km, y se contrasta con `distanciaM` (haversine) en pruebas de propiedades (fast-check).
  `packages/domain/src/propuestas.ts` combina las dos con la precisión del GPS:
  - `fuera_seguro` solo si el punto queda fuera del área aun restando la precisión;
  - `cerca_seguro` solo si `distanciaAlBorde + precision ≤ propuesta.distancia_max_m`;
  - si no se cumplen las dos, el resultado es `impreciso` y no se puede proponer desde ahí (caso
    borde de la señal de ubicación, con la espera `captura.espera_gps_s` de la 001).
  - Una obra sin área (`obras.area` nulo) no acepta propuestas: la app no muestra el botón y la
    API responde `obra_sin_area`.
- **Rationale**: D-06 ya fija la geometría en el dominio porque el stack local no tiene PostGIS.
  El margen por precisión aplica la regla de seguridad del lado conservador: ante la duda, no se
  acepta un lugar que podría estar dentro de la obra.
- **Alternatives considered**: PostGIS `ST_Distance` (rompe el stack local, D-06); ignorar la
  precisión (aceptaría puntos dentro de la obra con un GPS impreciso).

## D-61. Cupo semanal en un registro aparte y sin hora

- **Decision**: `id_anonimo_semana = HMAC(clave propuesta_semana, token ‖ obra ‖ semana)` (D-07).
  El ámbito `propuesta_semana` ya existe en `claves_rotativas` y en
  `identificador-rotativo.ts`. Se guarda en `cupos_propuesta (id_anonimo_semana PK, obra_id,
  semana date)` y en ningún otro lugar (FR-019):
  - La tabla no tiene hora, número correlativo ni referencia a la propuesta. La fila de la
    propuesta tampoco guarda el identificador. Así no se pueden cruzar por hora de alta ni por
    orden de inserción.
  - La semana va de lunes a domingo en `America/Lima` (`semana-lima.ts`, como D-41) y la fija la
    hora de **captura** (FR-021).
  - El cron borra las filas con `semana` anterior a `propuesta.cupo_retencion_semanas` semanas. La
    clave semanal de `claves_rotativas` ya se borra al vencer su ventana (D-07).
  - Con `propuesta.por_telefono_obra_semana` mayor que 1, la clave primaria pasa a
    `(id_anonimo_semana, n)`, con `n` de 1 al máximo. Con el valor por defecto (1) basta la clave
    simple.
- **Cuándo se gasta (FR-020)**: la fila se inserta en la misma transacción que pasa la propuesta a
  `en_revision`, al confirmar la subida. Reservar solo **consulta** el cupo. Un rechazo automático
  (distancia, área, captura vencida) no llega a reservar. Una subida que falla deja la reserva sin
  confirmar, que vence sola y no gastó cupo. Dos reservas del mismo teléfono que confirman a la vez
  chocan en la clave primaria: la segunda responde 409 `ya_propuso_esta_semana`.
- **Rationale**: La especificación 003 guarda el identificador semanal dentro de `opiniones`
  (D-41). Aquí la propuesta trae una ubicación, y unirla a un identificador de teléfono, aunque
  rote, contradice FR-014. Un registro aparte, sin hora, rompe ese cruce.
- **Alternatives considered**: El identificador en la propuesta, como la 003 (une ubicación y
  teléfono); un contador en memoria (no sobrevive a varias instancias ni al reinicio).

## D-62. Código de propuesta y consulta sin exponerlo en la URL

- **Decision**: El código tiene 12 caracteres del alfabeto de D-25 (sin 0, 1, I, L, O ni U, unos
  59 bits) y se muestra en tres grupos (`XXXX-XXXX-XXXX`). La base guarda solo
  `sha256(código)`. La consulta es `POST /api/v1/propuestas/estado` con el código en el cuerpo, no
  en la ruta: así no queda en registros de acceso ni en el historial. La misma consulta acepta
  hasta 20 códigos, para "Mis propuestas" (FR-005). La respuesta trae solo estado, motivo de
  rechazo (clave del catálogo), enlace al punto si fue aprobada o fusionada, y si está archivada
  (FR-010, FR-025). Nunca trae foto, motivo del vecino ni ubicación.
  - El teléfono guarda los códigos en IndexedDB (`mis_propuestas`), sin el token del dispositivo.
  - Un código que no existe responde igual que uno archivado sin enlace, para no confirmar que un
    código fue válido. La ruta tiene límite de pedidos (429), como las demás rutas públicas.
  - La reserva entrega además un `secretoSubida` de un solo uso. La base guarda su hash y lo borra
    al confirmar. Así se confirma la subida sin guardar nada del teléfono.
- **Rationale**: El código es un secreto al portador: quien lo tiene ve el estado. Guardarlo con
  hash limita el daño de una filtración de la base. El secreto de subida reemplaza la comprobación
  por `id_anonimo_dia` que usa la 001, que aquí no se guarda.
- **Alternatives considered**: `GET /propuestas/{codigo}` (deja el código en los registros); el
  formato de 8 caracteres de los puntos (los puntos son públicos y los códigos no deben serlo).

## D-63. Posibles duplicados, en las dos direcciones

- **Decision**: Al confirmar, el servidor busca en la misma obra los puntos `activo` y las
  propuestas `en_revision` a menos de `propuesta.duplicado_distancia_m` con una diferencia de
  rumbo menor que `propuesta.duplicado_rumbo_grados` (`geo.distanciaM`, `geo.diferenciaAngulo`).
  Guarda el más cercano en `duplicado_punto_id` o `duplicado_propuesta_id`; un punto activo gana
  sobre una propuesta a la misma distancia (FR-004).
  - Si el parecido es con una propuesta pendiente sin marca, esa recibe la marca inversa (FR-023).
  - Al aprobar la propuesta A, toda propuesta que apuntaba a A pasa a apuntar al punto nuevo, en la
    misma transacción (FR-023).
  - Al rechazar A, las marcas que apuntaban a A se recalculan solo contra puntos activos y
    propuestas pendientes. Si no queda parecido, la marca se quita.
  - Fusionar solo acepta un punto `activo` de la misma obra. Si la propuesta tiene
    `duplicado_propuesta_id`, el panel ofrece decidir esa primero y la API responde 409
    `decidir_duplicado_primero` si se intenta fusionar con una propuesta (FR-008, FR-023).
- **Rationale**: SC-003 pide al menos el 95% de los duplicados reales marcados. Con decenas de
  puntos por obra, recorrerlos en memoria cuesta poco (D-06). Mantener las marcas al decidir evita
  que el funcionario vea referencias a propuestas cerradas.
- **Alternatives considered**: Marcar solo la propuesta nueva (la especificación pide las dos);
  calcular los duplicados al abrir el panel (depende de cuándo se abre y no deja rastro).

## D-64. Decidir con la credencial del funcionario, con el máximo garantizado en la base

- **Decision**: Las cuatro decisiones (aprobar, ajustar y aprobar, fusionar, rechazar) corren con
  la credencial del funcionario, como D-55, a través de funciones SQL `SECURITY INVOKER`.
  `service_role` solo borra el objeto, inserta la auditoría y genera el QR.
  - Políticas nuevas y estrechas: `UPDATE` de `propuestas_punto` para moderación y administración
    de la municipalidad de la obra; `INSERT` de `puntos_foto` para esos roles solo con
    `estado = 'activo'` y obra de su municipalidad; `INSERT` de `capturas` solo con
    `origen = 'propuesta'`, `estado = 'revisada'` y una `propuesta_id` de su municipalidad. Lectura
    solo ve.
  - **Máximo de puntos (SC-006)**: un disparador sobre `puntos_foto` (alta como `activo` o paso a
    `activo`) bloquea la obra con `select … for update` y cuenta los activos contra
    `parametro_vigente('obra.puntos_max_activos', …)`. Dos aprobaciones simultáneas no pueden pasar
    el máximo. La API traduce el error a 409 `obra_en_maximo` y el panel ofrece fusionar o
    desactivar (FR-012).
  - **Ajustar** (FR-006): la ubicación y el rumbo corregidos pasan por las mismas reglas de
    distancia y área que la propuesta (D-60). Un ajuste no puede llevar el punto dentro de la obra.
  - **Nombre público** (FR-018): obligatorio al aprobar, de 1 a `punto.nombre_max_caracteres`
    caracteres. `puntos_foto.nombre_publico` ya tiene ese tope (60). El texto pasa por el filtro de
    datos personales (D-42), porque es público.
  - **Punto nuevo**: código QR de 8 caracteres (D-25), `radio_m` con el valor vigente de
    `captura.radio_validacion_m`, `rumbo_ref` de la propuesta o del ajuste. `inclinacion_ref` toma
    la inclinación medida al proponer o 0 si no hubo sensor. La guía de inclinación no cambia en
    esta especificación: está en el backlog diferido.
  - Cada decisión se decide una sola vez: la función exige `estado = 'en_revision'` y responde 409
    `ya_decidida` a la segunda persona (como FR-010 de la 004).
- **Rationale**: D-55 fija que la política se aplica en el pedido. Un disparador con bloqueo es la
  única forma de que SC-006 valga también con dos funcionarios a la vez.
- **Alternatives considered**: Hacer todo con `service_role` y comprobar el rol en Hono (se salta
  la base como garantía); contar en la aplicación (carrera entre dos aprobaciones).

## D-65. Desactivar y reactivar puntos

- **Decision**: `POST /api/v1/panel/puntos/{puntoId}/desactivar` y `/reactivar`, para moderación y
  administración. Desactivar pasa `puntos_foto.estado` a `inactivo`, el estado que ya define la
  001 (FR-022). No se borra nada: las fotos aprobadas y el time-lapse siguen públicos, el punto
  sale de `/v1/mapa/puntos` y el QR muestra el aviso de punto inactivo de la 001, que ya rechaza
  capturas nuevas con 422. Reactivar pasa por el mismo disparador del máximo (D-64). Las dos
  acciones escriben en la auditoría `punto.desactivado` y `punto.reactivado`.
  - Las capturas en la cola de un punto que se desactiva siguen moderándose.
- **Rationale**: La 001 ya modela el estado inactivo y su aviso. Reutilizarlo evita un tercer
  estado.
- **Alternatives considered**: Borrar el punto (pierde el time-lapse); un estado `archivado` nuevo
  (repite `inactivo`).

## D-66. Máximo de puntos por obra: valor por obra antes de la 009

- **Decision**: FR-026 necesita un valor por obra, y la tabla de valores por nivel llega con la
  009 (D-17). Esta especificación crea `valores_parametro` con la forma que usará la 009
  (`nivel`, `municipalidad_id`, `obra_id`, `punto_id`, `clave`, `valor`, `cambiado_por`,
  `cambiado_en`), limitada por un `CHECK` a `clave = 'obra.puntos_max_activos'` y
  `nivel = 'obra'`. `parametro_vigente` lee ese valor antes del defecto. La 009 quita el `CHECK`
  con una migración nueva, sin cambiar a quien llama.
  - `PUT /api/v1/panel/obras/{obraId}/puntos-max-activos`: solo administración, valor dentro del
    rango del catálogo (3 a 30) y nunca menor que los puntos activos (409
    `maximo_bajo_activos`). El cambio escribe en la auditoría el valor anterior y el nuevo, como
    exige el principio XIII.
  - La especificación 009 no se edita en este plan. Su inventario suma las dos claves nuevas en la
    implementación (como D-58).
- **Rationale**: Sin un valor por obra, FR-026 no se puede probar y el máximo sería siempre 12.
  Darle la forma final evita una segunda migración de datos cuando llegue la 009.
- **Alternatives considered**: Una columna `obras.puntos_max_activos` (la 009 la tendría que
  migrar); esperar a la 009 (deja FR-026 sin implementar).
- **Estado**: aprobado por Marco el 2026-12-18.

## D-67. Revalidación al llegar y cola sin conexión

- **Decision**: La propuesta entra a la misma cola del teléfono que las capturas (D-24): la foto ya
  difuminada, la ubicación, la precisión, el rumbo, la inclinación, el motivo y la hora de captura,
  en una entrada de tipo `propuesta` de `cola_envio`. La ubicación se borra del teléfono al
  enviarse, al vencer o al borrar la entrada (principio I).
  - `POST /api/v1/propuestas` revisa otra vez distancia, área, hora de captura (dentro de
    `captura.envio_pendiente_max_horas`) y cupo (FR-021). Si algo no cumple, responde 422 o 409 sin
    crear nada en la base. La app borra la foto de la cola y guarda en "Mis propuestas" un registro
    local con el motivo (clave del catálogo), sin código.
  - La app no deja empezar una propuesta si ya ve en `mis_propuestas` una de esa obra y semana. Es
    solo una ayuda: el servidor es quien decide.
- **Rationale**: Es el mismo patrón que D-22 y D-24: el teléfono guía, el servidor decide, y una
  propuesta rechazada al llegar no deja rastro en la base.
- **Alternatives considered**: Guardar en la base la propuesta rechazada al llegar (dato sin uso
  y con ubicación).

## D-68. Cambio de área: marcar, no rechazar

- **Decision**: Un disparador sobre `obras` (cambio de `area`) pone `area_revisar = true` en las
  propuestas `en_revision` de esa obra. Hoy el área solo cambia por semillas o por el servidor; la
  edición desde el panel no está en esta especificación. El servidor recalcula con
  `propuestas.ts` (D-60) antes de responder la cola del panel y en cada pasada del cron. Guarda
  `area_no_cumple` (`null` \| `dentro` \| `lejos`) y pone `area_revisar = false` (FR-024).
  - El panel muestra "No cumple el área nueva" y sugiere el motivo de rechazo según la regla:
    `dentro` → "El lugar no es seguro"; `lejos` → "No muestra la obra".
  - La consulta del vecino no muestra esa marca, solo el estado final.
- **Rationale**: La geometría vive en el dominio (D-06). Un disparador SQL solo marca, no calcula.
  Recalcular al pedir la cola garantiza que el funcionario nunca vea una marca vieja.
- **Alternatives considered**: Calcular en SQL (duplica `geo.ts`, D-06); rechazar automáticamente
  (la especificación lo prohíbe).

## D-69. Archivo de la propuesta y minimización

- **Decision**: El cron archiva las propuestas decididas hace más de
  `propuesta.codigo_consulta_dias` días: pone `archivada_en` y anula `motivo_vecino`, `lat`, `lng`,
  `rumbo` e `inclinacion`. Si fue aprobada, esa ubicación ya vive como ubicación del punto. Se
  conservan estado, motivo de rechazo, `punto_id` y fecha de decisión, para la consulta "Propuesta
  archivada" con enlace (FR-025) y para la auditoría. Mientras está `en_revision`, no vence.
  - Las reservas sin confirmar vencen con el POST firmado (D-08) o, a más tardar, a las
    `captura.envio_pendiente_max_horas`. El cron las borra con su objeto, si llegó.
  - El reinicio de la municipalidad de demostración (004 FR-026) borra también
    `propuestas_punto`, `cupos_propuesta` y `valores_parametro` de esa municipalidad.
- **Rationale**: El principio I pide guardar lo mínimo. Tras el plazo de consulta, la ubicación y
  el motivo de una propuesta cerrada no le sirven a nadie. El estado sí, para que el código siga
  respondiendo.
- **Alternatives considered**: Conservar la propuesta completa (ubicación sin uso); borrar la fila
  entera (el código dejaría de responder y la auditoría perdería el vínculo).

## D-70. Plazo de la foto pendiente frente a `propuesta.atrasada_dias`

- **Decision**: La foto de una propuesta pendiente sigue la regla de la 009 FR-019: se borra al
  cumplir `fotos.cuarentena_max_dias` (14 días por defecto) sin decisión. El panel la muestra
  "Por vencer" a `fotos.aviso_por_vencer_dias` días, igual que la cola de fotos. Si la foto vence:
  - la propuesta sigue `en_revision`, con `foto_vencida = true`;
  - al aprobarla, el punto se crea sin foto en la moderación, y su primera captura aprobada será la
    silueta;
  - al fusionarla, no entra ninguna captura.
  - El borrado por plazo queda en la auditoría (009 FR-020).
- **Ajuste del catálogo (aprobado el 2026-12-18)**: `propuesta.atrasada_dias` era de 30 días
  (rango 7 a 90), más que `fotos.cuarentena_max_dias` (14): la foto se borraba antes de que la
  propuesta se marcara como atrasada. Baja a **7 días, rango 3 a 14**, nivel municipalidad. El
  tope de 14 coincide con el máximo de `fotos.cuarentena_max_dias`. Como esa clave también puede
  bajar hasta 7, una municipalidad que acorte la cuarentena puede quedar con la foto vencida antes
  de "Atrasada"; el aviso "Por vencer" cubre ese caso. Queda en la 005 (spec.md, Clarifications y
  Assumptions). El inventario de la 009 se actualiza fuera de esta rama, junto con las dos claves
  nuevas (checklist).
- **Rationale**: Ningún parámetro puede debilitar el principio I (principio XIII). La foto sin
  moderar no puede vivir más que en la cola de fotos.
- **Alternatives considered**: Pausar el plazo de la foto mientras la propuesta espera (debilita
  el principio I); cerrar sola la propuesta al vencer la foto (la especificación no lo prevé).

## D-71. Contrato, catálogo y pantallas

- **Decision**:
  - Las rutas públicas (`/api/v1/propuestas…`) y las del panel
    (`/api/v1/panel/…propuestas…`, puntos y máximo) van en
    [contracts/propuestas.openapi.yaml](./contracts/propuestas.openapi.yaml), con el mismo
    `Problema` de la 001. Las pantallas van en [contracts/pantallas.md](./contracts/pantallas.md).
  - La entrada "Proponer un punto" vive en `/obras/:cui/proponer`. Mientras la página pública de la
    obra no existe (especificación 007), se enlaza desde la pantalla del punto (`/p/:codigo`) y
    desde el mapa. La 007 solo agrega el botón.
  - Claves del catálogo que entran al código en esta implementación: las seis de `propuesta.*`,
    `obra.puntos_max_activos` y `punto.nombre_max_caracteres`, que ya están en el inventario de la
    009 (con `propuesta.atrasada_dias` en 7 días, rango 3 a 14, D-70), más las dos nuevas `propuesta.cupo_retencion_semanas` (2 semanas, rango 1 a 2,
    instalación, solo bajar) y `propuesta.codigo_consulta_dias` (90 días, rango 30 a 180,
    municipalidad, solo bajar). Van por el generador de parámetros (D-17).
  - Motivos de rechazo de propuestas: lista cerrada aparte de la de fotos (D-52), en
    `packages/domain/src/motivos-rechazo-propuesta.ts`: `no_muestra_la_obra`, `ya_existe_punto`,
    `lugar_no_seguro`, `lugar_privado`, `otro`. Los textos salen de `es.ts` y `en.ts`.
- **Rationale**: El mismo corte que la 004 (D-57). La ruta propia de proponer no depende de que
  exista la 007.
- **Alternatives considered**: Ampliar los motivos de foto de la 004 (otra lista y otro
  significado); esperar a la 007 para la entrada (bloquea la historia 1).
