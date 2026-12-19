# Research: Preguntas con código de caso (006)

Las decisiones siguen la numeración del proyecto (005 terminó en D-71). Cada una dice qué se
eligió, por qué y qué se descartó. Las que Marco aprobó el 2026-12-18 están marcadas con
**[aprobada]**.

## D-72. Código de caso: mismo patrón que 005

- **Decision**: Nuevo módulo `packages/domain/src/codigo-caso.ts` que reusa `ALFABETO_CODIGO`,
  `normalizarCodigoPropuesta` y `formatearCodigoPropuesta` de `codigo-propuesta.ts` (sin 0, 1, I,
  L, O ni U; 12 caracteres; unos 59 bits; se muestra como `XXXX-XXXX-XXXX`). El servidor genera
  el código con `generarCodigoPropuesta()` (Web Crypto, sin sesgo), lo devuelve **una sola vez**
  en el cuerpo de la respuesta `201` y la base guarda solo
  `hashCodigoCaso = base64url(sha256("codigo-caso\0" ‖ código))`. El prefijo separa los dominios:
  el hash de un caso nunca coincide con el de una propuesta. La consulta va siempre en el cuerpo
  de un `POST` (`/api/v1/casos/estado`), nunca en la URL ni en los registros
  (`sinRegistroDeCuerpo`).
- **Rationale**: Cumple SC-006 con margen. Con 30¹² ≈ 5,3·10¹⁷ códigos, 10⁵ casos vivos y 10⁶
  intentos, se esperan 1,9·10⁻⁷ aciertos. No hace falta el "secreto de subida" de 005 (D-62):
  allí el código se derivaba porque la propuesta tiene dos pasos; aquí el caso se crea en un solo
  `POST`.
- **Alternatives considered**: 8 caracteres como el ejemplo de la especificación (`K7QM-4R9X`,
  unos 39 bits): se descartó porque deja poco margen con muchos casos. UUID en la URL: se
  descartó porque queda en el historial y en los registros. **[aprobada]** El ejemplo de la
  especificación pasa a 12 caracteres (`K7QM-4R9X-2HTB`), ya corregido en `spec.md`.

## D-73. Intentos de adivinar códigos (FR-003)

- **Decision**: Igual que 005: como máximo 20 códigos por pedido, y un código inexistente,
  borrado o mal escrito responde lo mismo (`{ "estado": "no_encontrado" }`). La lista de
  "Mis casos" del teléfono cabe en un solo pedido. El servidor no registra el cuerpo ni la IP
  (middleware `sin-ip-en-registros` y `sin-registro-de-cuerpo`).
- **Rationale**: Con 59 bits, el límite que importa es la entropía (D-72). Un contador por
  teléfono o por red pediría una clave nueva del catálogo (el pedido fija solo dos) y otro
  identificador anónimo, sin mejorar SC-006 de forma medible.
- **Alternatives considered**: contador `caso.consultas_por_telefono_dia` con
  `identificadorRotativo`, o un límite en el WAF de la instalación. **[aprobada]** Se deja para el
  piloto.

## D-74. Límite de preguntas por teléfono (FR-014)

- **Decision**: Reusar `identificadorRotativo(clave, tokenDispositivo, 'caso_dia', periodoDia(ahora,
  'America/Lima'))` con un ámbito nuevo, `caso_dia`, en `AmbitoIdentificador` (dominio) y en
  `AmbitoClave` (puertos). La migración amplía el `check` de `claves_rotativas.ambito`. La tabla
  `cupos_caso (id_anonimo_dia, dia, usados)` cuenta hasta `caso.preguntas_por_telefono_dia`, no
  guarda el token ni ningún vínculo con el caso, y el cron borra los días pasados y sus claves.
- **Rationale**: Es el mismo mecanismo de 001, 003 y 005. Los ids de días distintos no se pueden
  unir cuando el cron borra la clave del periodo.
- **Alternatives considered**: guardar `id_anonimo` en el caso. Se descartó porque uniría casos
  de un mismo teléfono.

## D-75. Detección de temas sensibles y peligros sin IA (FR-008, FR-020, FR-021)

- **Decision**: Función pura `detectarSensible(texto, listas)` en
  `packages/domain/src/deteccion-sensible.ts`:
  1. Normaliza: NFD sin marcas diacríticas, minúsculas, todo lo que no es letra ni dígito pasa a
     espacio, y las letras repetidas se colapsan (`caaable` → `cable`).
  2. Pliegue fonético del español: `h` muda fuera, `qu`/`k`/`c(a,o,u)` → `k`, `z`/`c(e,i)` → `s`,
     `v` → `b`, `ll`/`y` → `y`. Así `cohima` y `coima` coinciden.
  3. Compara palabras y frases (n-gramas de hasta 4 palabras) con la lista plegada de la misma
     forma. Tolera una edición (Damerau-Levenshtein) en palabras de 5 a 8 letras y dos en las de
     9 o más; las de 4 letras o menos solo coinciden exactas.
  4. Devuelve `peligro`, `sensible`, `ninguno` o `indeterminado`. Peligro gana a sensible.
     Cualquier excepción, lista vacía o texto sin normalizar da `indeterminado`, y el servidor lo
     trata como sensible (falla cerrada).
  La lista por defecto (español e inglés, con su tipo) vive en
  `packages/domain/src/datos/palabras-sensibles.json`. La tabla `palabras_clave` guarda lo que
  agrega cada municipalidad. El servidor decide. El teléfono corre la misma función solo para
  mostrar al instante los teléfonos de emergencia; su resultado no se envía ni se cree.
- **Rationale**: Es determinista, se prueba primero (FR-017) con un conjunto fijo de 100 preguntas
  de demostración para medir SC-003 (≥ 95%), y no depende de ninguna nube. Ante la duda, se va a
  una persona, igual que el difuminado.
- **Alternatives considered**: expresiones regulares a mano (frágiles ante errores de escritura);
  clasificador con IA (prohibido por FR-008).
- **[aprobada]** Una municipalidad solo puede **agregar** palabras, no quitar ni desactivar las
  de la lista por defecto. Quitar una palabra de peligro debilitaría una protección (principio
  XIII: ningún ajuste debilita I a V). Si una palabra por defecto da muchos falsos positivos, se
  corrige por pull request.

## D-76. Idioma de la pregunta (FR-005, SC-004)

- **Decision**: Función pura `detectarIdioma(texto)` → `es | en | otro`. Puntúa palabras
  frecuentes de cada idioma y suma las letras propias del español (`ñ`, `¿`, `¡`). Si ninguno
  pasa el umbral o empatan, devuelve `otro`. Con `otro`, el borrador se pide en español y el
  panel muestra "idioma no soportado". El modelo recibe el idioma como parámetro y el dominio
  valida que el borrador vuelva en ese idioma (con la misma función); si no, lo descarta y el
  caso queda sin borrador.
- **Rationale**: Sin dependencias ni red. El valor se guarda en el caso, porque el borrador
  común de un grupo (piloto) responde en el idioma de cada pregunta.
- **Alternatives considered**: pedir el idioma al modelo (gasta tokens y mezcla decisión con
  borrador); librería de detección (pesa en el teléfono y no hace falta).

## D-77. Cuándo se prepara el borrador **[aprobada]**

- **Decision**: El borrador se prepara **al abrir el caso en el panel** (o con "Preparar
  borrador"), una sola vez por respuesta pendiente, y queda guardado en `borradores_caso`. Solo
  se pide para casos de vía `consulta`, sin marca de sensible ni de peligro y sin "atención
  personal" (un disparador de la base lo impide además en el servidor). Si la IA falla o pasa
  `ia.tiempo_max_s`, el caso queda sin borrador y el funcionario escribe (FR-018).
- **Rationale**: La instalación corre en Amplify, Cloud Run y Docker. En ninguno hay trabajo
  confiable después de responder al vecino, y el cron de 6 horas (ADR 0009) es lento para esto.
  Prepararlo al abrir el caso cumple FR-005 y SC-001 (el `POST` del vecino no espera a la IA), no
  necesita colas y gasta IA solo en los casos que alguien revisa. Es el mismo corte que la
  traducción de 004.
- **Alternatives considered**: prepararlo dentro del `POST` del vecino (rompe SC-001 con hasta 30
  s); un segundo pedido del teléfono después del código (deja a un anónimo disparar gasto de IA);
  una cola, como SQS (es otro servicio por nube y otro puerto).
- **Impacto en la especificación**: la frase "Mientras el vecino lee la ficha, la IA prepara un
  borrador" de la historia 2 describe el resultado, no el momento. No cambia ningún FR.

## D-78. Pedido a la IA y defensa contra instrucciones inyectadas (FR-005, FR-007)

- **Decision**: `armarPedidoBorrador()` (dominio) arma un `PedidoLlm` con instrucciones fijas
  (versionadas con un `promptVersion`) y, aparte, en `datos`: (1) la pregunta ya filtrada,
  (2) la ficha oficial como JSON, (3) hasta 5 preguntas frecuentes publicadas de la obra. Pide un
  `esquemaJson` `{ respuesta, idioma, fueraDeTema }`. `validarBorrador()` (dominio) rechaza lo que
  no cumple el esquema, pasa `panel.respuesta_max_caracteres`, no está en el idioma pedido o
  trae una URL que no sale de la ficha ni de los canales. Se guardan el `modelo`, el
  `promptVersion` y la lista de fuentes usadas; nunca la respuesta cruda del modelo.
- **Rationale**: El principio IV pide que el texto del vecino sea dato. El puerto `LlmProvider` ya
  separa `instrucciones` y `datos` (001 D-10), y la validación es determinista y se puede probar.
- **Alternatives considered**: concatenar la pregunta en el prompt (abre la inyección).

## D-79. Tope mensual de gasto en IA **[aprobada]**

- **Decision**: 006 es la primera función que llama a la IA por cada pregunta. El
  principio VII pide un tope mensual por municipalidad (`ia.tope_mensual_usd` ya está en el
  inventario de la 009, con 10 USD por defecto y rango 0–100), pero no existe en el código ni hay
  tabla de precios. Se propone que 006 agregue: la clave `ia.tope_mensual_usd` al catálogo (con
  los valores del inventario, así que 009 no cambia), una tabla de precios por modelo en el
  núcleo (`packages/domain/src/ia/precios.ts`, solo `us.amazon.nova-2-lite-v1:0` y
  `gemini-3.1-flash-lite`) y la tabla `consumo_ia (municipalidad_id, mes, usd_estimado)`. Si el
  tope se alcanza, no se piden borradores: el caso queda sin borrador, como en FR-018.
- **Rationale**: Sin tope, un spam de preguntas que se abren en el panel gasta sin límite.
- **Alternatives considered**: dejar el tope para la 009. Es posible si Marco lo prefiere, porque
  los borradores solo se piden al abrir un caso (D-77) y cada teléfono tiene un límite diario.
  Pero el principio VII queda abierto hasta la 009.

## D-80. Ficha oficial de la obra (FR-004) **[aprobada]**

- **Decision**: Tabla aditiva `fichas_obra (obra_id, que_se_construye, ejecutor, monto, moneda,
  plazo_inicio, plazo_fin, avance_pct, fuente, datos_al)`, de lectura pública por el servidor, con
  datos de demostración en las semillas. La 008 la llenará después desde los datos públicos del
  CUI y no tendrá que cambiar el contrato. El `POST /api/v1/casos` devuelve la ficha junto con el
  código (un solo viaje para SC-001), y `GET /api/v1/obras/{cui}/ficha` la sirve en caché para
  "Ver mi caso". Si no hay ficha, se responde `ficha: null` y la app muestra "La ficha oficial no
  está disponible ahora". Si hay una versión guardada, se muestra con su `datos_al`.
- **Rationale**: Hoy `obras` solo tiene nombre, CUI, área y estado. La 008 aún no existe.
- **Alternatives considered**: esperar a la 008 (bloquea la historia 1); añadir columnas a `obras`
  (mezcla datos oficiales con los de la instalación).

## D-81. Canales oficiales y teléfonos de emergencia (FR-009, FR-019) **[aprobada]**

- **Decision**: Tabla `canales_oficiales (municipalidad_id, tipo, tema, nombre_es, nombre_en,
  telefono, enlace, orden, activo)` con `tipo in ('emergencia', 'denuncia', 'tema_sensible',
  'general')`. Mientras no exista el perfil de país de la 009, los teléfonos por defecto de Perú
  (Policía 105, Bomberos 116, SAMU 106) viven en `packages/domain/src/datos/perfil-pais-pe.json`
  y la app los trae empaquetados. Así la pantalla "Emergencia" se ve **sin red y sin esperar** al
  servidor. Lo que agrega la municipalidad (por ejemplo, serenazgo) llega por
  `GET /api/v1/municipalidades/{id}/canales` y el service worker lo guarda en caché. Los textos
  fijos de la pantalla salen del catálogo es/en; los nombres de los canales son datos de la
  municipalidad en es/en.
- **Rationale**: Ante un peligro no se puede depender de la red. La 009 absorberá el JSON en su
  perfil de país sin cambiar el contrato.
- **Alternatives considered**: esperar a la 009 (bloquea la historia 4); teléfonos en el
  catálogo de mensajes (son datos del país, no textos de la interfaz).

## D-82. Estados del caso y "No me sirvió" (FR-010, FR-012)

- **Decision**: `casos.estado` toma `abierto`, `en_revision`, `respondido`, `atencion_personal`,
  `cerrado` o `archivado`. Las transiciones están en [data-model.md](./data-model.md) y un
  disparador las impone. `cerrado` y `archivado` son finales. `requiere_persona` se vuelve `true`
  con una marca o con "No me sirvió", y nunca vuelve a `false`: desde ese momento no se crean
  borradores. "No me sirvió" se acepta en cada respuesta mientras el caso esté `respondido`.
  `respuestas_caso` guarda cada respuesta aprobada (historial, sin sobrescribir).
- **Rationale**: Es la máquina de estados de la sesión de clarificación 2026-12-18 (4A), con
  impuesto doble: en el dominio y en la base.

## D-83. Vencimiento y prioridad de la cola (FR-029)

- **Decision**: "Vencido" no se guarda: la vista del panel lo calcula como estado abierto,
  `en_revision` o `atencion_personal` con
  `now() - ultima_actualizacion_en > caso.respuesta_objetivo_dias` (días corridos). Orden de la
  cola: emergencia → denuncia o sensible → peligro → vencido → más antiguo. No hay avisos ni cierre
  por esto.
- **Rationale**: Calcularlo evita un cron y siempre está al día. El parámetro es en días
  corridos, como los demás del catálogo. SC-007 (3 días hábiles) se mide aparte, en el piloto.
- **Alternatives considered**: días hábiles con un calendario de feriados (otro dato por país; se
  deja para el piloto).

## D-84. Retención y borrado (FR-026)

- **Decision**: Al pasar a `cerrado` o `archivado`, el disparador fija
  `borrar_en = cerrado_en + caso.retencion_dias`, con el valor vigente en ese momento (principio
  XIII: no es retroactivo). Una tarea nueva del cron (`casos`) cierra los `respondido` sin reacción
  pasado `caso.cierre_sin_reaccion_dias` y borra en cascada los casos con `borrar_en < now()`
  (respuestas, borradores, reacciones). La auditoría conserva el id del caso y la acción, pero
  **nunca** el texto de la pregunta ni el de la respuesta. En el teléfono, un código que pasa a
  `no_encontrado` se ofrece quitar de "Mis casos".
- **Rationale**: Ley 29733 y principio I: el texto puede traer datos que el filtro no detectó.

## D-85. Archivar preguntas abusivas o fuera de tema (FR-027)

- **Decision**: Motivos cerrados: `abusiva`, `spam`, `fuera_de_tema` u `otro`. Nota interna
  opcional, con largo máximo `panel.nota_rechazo_max_caracteres`. El vecino ve "No podemos
  responder esta pregunta" y el canal municipal `general`. Un caso archivado no puede volverse
  pregunta frecuente (lo impide un disparador).

## D-86. Permisos de casos sensibles (FR-028)

- **Decision**: Doble barrera, igual que en 004 y 005:
  1. **RLS** en `casos`, `respuestas_caso` y `borradores_caso` para `authenticated`: los tres roles
     leen los casos sin marca de su municipalidad, y solo `moderacion` y `administracion` leen los
     que tienen `via in ('emergencia', 'denuncia')` o `marca is not null`. `anon` no tiene acceso a
     nada.
  2. **Servidor** (que lee con `service_role` por vistas, como en 005): `puedeVerCasoSensible(rol)`
     en `panel-roles.ts`. Para `lectura`, la cola pide `v_panel_casos` filtrada sin sensibles y los
     totales salen de `v_panel_casos_totales`, que solo tiene conteos por obra, vía, barrera y
     estado, sin texto ni ids.
  Las pruebas de permisos (`tests/db` y `server/src/rutas/v1/panel.casos.test.ts`) se escriben
  antes (principio VIII).
- **Rationale**: Sin `SECURITY DEFINER` (principio XI). Los totales sin texto no exponen a quien
  denuncia.

## D-87. Pregunta frecuente sin vínculo con el caso (FR-023 a FR-025)

- **Decision**: `preguntas_frecuentes` no tiene `caso_id`. La acción "Publicar como pregunta
  frecuente" escribe dos entradas de auditoría independientes: la del caso (`elemento_tipo =
  'caso'`, sin el id de la pregunta frecuente) y la de la pregunta frecuente (`elemento_tipo =
  'pregunta_frecuente'`, sin el id del caso). El inglés reusa el flujo de 004 (FR-028 a FR-030):
  `texto_en_estado in ('ausente', 'propuesta', 'aprobada')`, propuesta de la IA a pedido y
  aprobación humana. Retirar una pregunta frecuente la saca de la página y queda en la auditoría.
- **Rationale**: SC-008 y FR-024. Un vínculo en la auditoría desharía la separación.

## D-88. Ningún contacto (FR-011)

- **Decision**: El validador del `POST /api/v1/casos` acepta exactamente `obraCui`, `via`,
  `pregunta`, `tokenDispositivo` y, opcional, `casoAnteriorCodigo`. Cualquier otra clave
  responde `400 campo_no_permitido` y no se guarda nada. No existe ninguna columna de contacto,
  y una prueba de esquema de la base lo verifica (SC-005).

## D-89. Pregunta anterior (FR-012)

- **Decision**: `casoAnteriorCodigo` opcional. El servidor guarda solo
  `caso_anterior_id` si ese código existe y está cerrado o archivado. Si no, lo ignora en
  silencio y responde igual, para no revelar si el código existe.

## D-90. Agrupar preguntas parecidas (historia 7, FR-015) **[aprobada]**

- **Decision**: Queda para el piloto. El modelo de datos no reserva nada; el `idioma` por caso
  ya permite responder a cada uno en su idioma cuando llegue.
- **Rationale**: La especificación lo permite ("si no alcanza, queda para el piloto") y quita
  del MVP otra llamada a la IA y su prueba de calidad.

## D-91. Migraciones y orden **[aprobada]**

- **Decision**: Las migraciones de 006 usan prefijos `20261219004000` en adelante. Las de 005
  llegan hasta `20261219003000`, que ya es posterior a la hora UTC real de hoy (2026-12-18). Una
  marca con la hora real quedaría **antes** de las de 005 y rompería el orden de aplicación. Todas
  son aditivas: tablas nuevas, ampliación de los `check` de `auditoria.elemento_tipo` y
  `claves_rotativas.ambito`, parámetros nuevos (generados con `tools/parametros/generar-migracion.ts`)
  y semillas de demostración.
- **Alternatives considered**: hora real (rompe el orden); renombrar las de 005 (no es aditivo y
  ya están en `main`).

## D-92. Parámetros

- **Decision**: Se agregan al catálogo, con los valores del inventario de la 009, las tres
  claves que la 009 ya lista para la 006: `caso.pregunta_max_caracteres` (500; 200–1000;
  municipalidad; solo bajar), `caso.preguntas_por_telefono_dia` (3; 1–10; municipalidad) y
  `caso.cierre_sin_reaccion_dias` (14; 7–30; municipalidad). Y dos claves **nuevas** de la
  clarificación:
  - `caso.retencion_dias`: 90; 30–180; municipalidad; **solo bajar** (privacidad). Mismo rango
    que `propuesta.codigo_consulta_dias`.
  - `caso.respuesta_objetivo_dias`: 3; 1–10; municipalidad.
  Las dos nuevas se anotan en `checklists/requirements.md` para sumarlas al inventario de la 009
  después. Esta especificación no edita la 009. Por D-79 entra también
  `ia.tope_mensual_usd`, que ya está en el inventario.
