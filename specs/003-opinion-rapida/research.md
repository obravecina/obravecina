# Research: Opinión de 10 segundos

**Feature**: [spec.md](./spec.md) | **Plan**: [plan.md](./plan.md) | **Fecha**: 2026-12-14

Usa las decisiones comunes D-01 a D-16 de [001/research.md](../001-captura-guiada/research.md).
Aquí van las propias de la opinión (D-40 en adelante).

## D-40. La opinión se valida contra la captura, sin quedar unida a ella

- **Decision**: `POST /api/v1/opiniones` recibe el `capturaId` y el `tokenDispositivo`. El
  servidor comprueba que la captura existe, es de ese punto, tiene menos de `captura.envio_pendiente_max_horas` y que su
  `id_anonimo_dia` coincide con el que da ese token (D-07). Después guarda la opinión **sin el
  `capturaId`** (FR-001, FR-007).
- **Rationale**: Exige una captura real sin dejar en la base una unión entre el identificador
  diario de la foto y el semanal de la opinión.
- **Alternatives considered**: Una clave foránea a `capturas` (deja la unión guardada); no
  validar la captura (permite opinar sin ir al punto).

## D-41. Una opinión por teléfono, punto y semana

- **Decision**: `id_anonimo_semana = HMAC(clave opinion_semana, token ‖ punto ‖ semana)` (D-07),
  con `unique (id_anonimo_semana)`. La semana va de lunes a domingo en `America/Lima` y la define
  el momento de la **captura**, no el del envío (caso límite de la especificación). Un segundo
  intento responde 409 con el código `ya_opino_esta_semana`; la app salta el paso de la opinión y
  muestra el mensaje de FR-025.
- **Nota**: `packages/domain/src/opiniones.ts` hoy usa la semana ISO en UTC y una clave en texto
  plano. Se reemplaza por esta regla, con las pruebas actualizadas primero.

## D-42. Filtro de datos personales, sin IA

- **Decision**: `packages/domain/src/filtro-datos-personales.ts`, determinista, sobre el texto
  normalizado (sin tildes, minúsculas, dígitos sin separadores) y aplicado al texto original:
  - **DNI**: 8 dígitos seguidos o con separadores comunes, también precedidos de "DNI" o "D.N.I.".
  - **Teléfonos**: celulares peruanos (9 dígitos que empiezan con 9, con o sin `+51` y
    separadores) y fijos (`01` más 7 dígitos y códigos de provincia).
  - **Nombres**: una lista de nombres y apellidos frecuentes en Perú, de una fuente con licencia
    abierta, más una heurística de secuencias de palabras con mayúscula después de tratamientos
    ("ing.", "sr.", "sra.", "don", "doña", "el señor", "la señora") o de verbos de trato
    ("llamen a", "pregunten por").

  Cada coincidencia se reemplaza por el texto del catálogo `[dato oculto]` / `[hidden]`, según el
  idioma de la municipalidad. El original nunca se guarda (FR-008). La función la reutilizan 005
  (motivo) y 006 (pregunta).
- **Rationale**: Es predecible, rápido y no envía texto con datos personales a ningún modelo. La
  moderación humana es la segunda barrera.
- **Alternatives considered**: Un modelo de reconocimiento de entidades (más pesado y menos
  predecible); un LLM (enviaría datos personales a la IA).
- **Medición**: un conjunto de 200 comentarios de demostración con datos sembrados en
  `tools/evaluacion/comentarios.json`, con las metas de SC-004.

## D-43. Huella de red temporal

- **Decision**:
  - **Cálculo**: `huella_red = HMAC(clave huella_red_dia, dirección IP del cliente)`. La IP sale
    del encabezado que pone el borde de Amplify; el adaptador de cada nube sabe cuál es.
  - **Dónde se guarda**: en la tabla `huellas_opinion`, separada, con `opinion_id`,
    `huella_red`, `id_anonimo_semana` y `borrar_despues_de = creada + opinion.huella_red_horas`.
  - **Borrado**: el cron borra las huellas vencidas y las claves del día al cumplir `opinion.huella_red_horas` (FR-019).
  - **Registros**: un middleware quita la IP de todos los registros de la app. Los registros de
    acceso de la plataforma no se activan para estas rutas o se configuran sin IP (D-01,
    `logs-config`).
- **Rationale**: Permite contar orígenes durante el día sin guardar la IP y sin poder
  recalcularla después.
- **Alternatives considered**: Truncar la IP (sigue siendo un dato de red guardado); no detectar
  (lo descartó la aclaración).

## D-44. Detección de grupos coordinados

- **Decision**: Después de cada opinión aceptada, una consulta revisa el punto en el día actual.
  Agrupa las opiniones iguales (misma calificación y mismo conjunto de temas) y, para cada grupo
  de 20 o más, cuenta las `huella_red` y los `id_anonimo_semana` distintos. Si hay 3 redes o
  menos **y** 5 teléfonos o menos, crea o actualiza un `grupo_sospechoso` y marca esas opiniones
  `separada` (FR-011, FR-020). Muchos teléfonos distintos detrás de una red no disparan nada (red
  compartida). La detección nunca rechaza el envío ni cambia la respuesta al vecino. Los umbrales
  son constantes del dominio, probadas con fast-check y con escenarios de redes compartidas
  (SC-007).
- **Rationale**: Es barato (un punto, un día) y cumple "el mismo día" de SC-006 sin depender del
  cron.

## D-45. Resultados con la regla de 10

- **Decision**: Funciones SQL de solo lectura, sin `SECURITY DEFINER`, expuestas en vistas
  públicas:
  - `v_resultado_punto` y `v_resultado_obra`: últimas `opinion.ventana_semanas` semanas en
    ventana móvil;
  - `v_tendencia_semanal`: por semana.

  Solo cuentan las opiniones `valida` y los grupos reintegrados. Cuando la base es menor que `opinion.minimo_publicar` (leído con
  `parametro_vigente`, 001/research.md D-17),
  las vistas devuelven `pocas_opiniones = true` y las cifras en nulo, así que la regla vale en
  la base, la API y la página (FR-010, FR-022, FR-023, SC-005). El dominio
  (`puedePublicarResultado`, que ya existe) se prueba igual.
- **Rationale**: La regla en la base impide que un cliente nuevo la salte por error.

## D-46. Comentarios solo para la municipalidad

- **Decision**: El comentario filtrado vive en `opiniones.comentario` con `estado_comentario`
  (`pendiente | aprobado | rechazado`). Ninguna vista pública ni ruta `v1` pública lo expone
  (FR-009). La RLS permite `select` del comentario solo a funcionarios de la municipalidad de la
  obra (004). Las citas de 004 copian el texto a la respuesta; no guardan un vínculo visible.

## D-47. Temas configurables

- **Decision**: Tabla `temas` por municipalidad, con `texto_es`, `texto_en`, `orden` y `estado`
  (`activo | retirado`), con 8 activos como máximo (una restricción con un disparador de
  validación, sin `SECURITY DEFINER`). La lista base de demostración va en una migración de
  semillas. Las opiniones guardan los ids de los temas, así que un tema retirado sigue en el
  histórico.

## D-48. Adopción de puntos (fuera del MVP: piloto)

- **Decision**: La tabla `adopciones` no tiene ninguna relación con `opiniones`. Guarda el correo
  **cifrado en la app** con AES-256-GCM: clave en el secreto `CLAVE_CORREOS` del entorno, un
  nonce por registro y la versión de la clave para rotarla. También guarda un `hash_correo`
  (HMAC con otra clave), solo para evitar duplicados. Confirmación por enlace (7 días); el cron
  envía un recordatorio cada 14 días por el puerto `Notificador` (D-12) y borra al instante con
  el enlace de baja. Es el diseño para el piloto: en el MVP no se crea la tabla, no hay rutas de
  adopción y no se guarda ningún correo de vecinos.
- **Rationale**: El cifrado en la app mantiene la clave fuera de la base; si la base se filtra,
  los correos no se leen.
- **Alternatives considered**: `pgcrypto` con la clave en la consulta (la clave pasa por la base y
  puede quedar en registros).

## D-49. Pantalla de opinión en 10 segundos

- **Decision**: Pantalla única después del envío de la captura. Cinco botones grandes con número
  y etiqueta ("1 · Muy mal" a "5 · Muy bien") en un `radiogroup` accesible. Los temas como
  casillas en forma de chips, con 3 como máximo. Un comentario plegado por defecto, con el aviso
  "Solo lo lee la municipalidad". "Enviar" se activa al elegir la calificación; "Ahora no" siempre
  está visible. Sin conexión, la opinión se encola con la captura (D-24). El tiempo hasta enviar
  se mide en Playwright (SC-001).
