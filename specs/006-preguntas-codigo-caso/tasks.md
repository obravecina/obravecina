---
description: "Lista de tareas de las preguntas con código de caso"
---

# Tasks: Preguntas con código de caso

**Input**: Documentos de diseño en `specs/006-preguntas-codigo-caso/`

**Prerequisites**: [plan.md](./plan.md), [spec.md](./spec.md), [research.md](./research.md),
[data-model.md](./data-model.md), [contracts/casos.openapi.yaml](./contracts/casos.openapi.yaml),
[contracts/pantallas.md](./contracts/pantallas.md), [quickstart.md](./quickstart.md). Requiere la
001 a la 005 ya unidas a `main`.

**Tests**: Código de caso, detección de temas sensibles, límite diario, permisos, borrado y
webhooks de IA son críticos (principio VIII, FR-017). Sus pruebas van primero y deben fallar.
Cada FR-### y SC-### tiene al menos una prueba con su ID en el nombre.

**Organization**: Por historia, en el orden de dependencias: P1 (US1, US2, US4) y después P2 (US3,
US5, US6).

## Format: `[ID] [P?] [Story] Descripción`

- **[P]**: puede correr en paralelo (archivos distintos, sin dependencias pendientes).
- **[Story]**: historia de la especificación (US1 a US6). La historia 7 no tiene tareas aquí.

## Reglas para quien implemente

- **Hexagonal**: `packages/domain` no importa SDK de nube, `fetch`, React ni nada de `apps/web`.
  Los SDK de nube solo van en `packages/adapters-*` (principio VI).
- **Migraciones** (D-91): nuevas y aditivas, con prefijo fijo `20261219004000` en adelante, en el
  orden de [plan.md](./plan.md) (`…4000` a `…4800`). **No** se usa `local migration create`: ese
  comando pondría la hora real, que quedaría antes de las de 005 (hasta `20261219003000`) y
  rompería el orden. No se edita una migración ya aplicada. Compatibles hacia atrás (tablas
  nuevas, `CHECK` ampliados).
- **RLS y auditoría**: en cada tabla nueva, una política por operación y rol, con
  `(select auth.uid())` y sin `SECURITY DEFINER`. `anon` no tiene acceso a nada. Cada decisión
  escribe en `auditoria` sin el texto de la pregunta ni de la respuesta (D-84, D-87).
- Los números salen de `parametro_vigente` (D-17), nunca de literales.
- Los textos de `apps/web` solo entran por `apps/web/src/i18n/es.ts` y `en.ts`.
- Los repositorios usan las rutas reales: `packages/ports/src/index.ts`, `packages/adapters-local/src/`,
  `packages/adapters-aws/src/backend.ts` y las pruebas de base en `tests/db/`.
- Ningún secreto en el repositorio. Solo datos de demostración y teléfonos nacionales públicos de
  Perú, sin municipalidades reales (principio X).
- **Fuera de alcance**: no se edita `specs/009`. La historia 7 (agrupar preguntas parecidas,
  FR-015, D-90) y el backlog diferido de UI/UX con sus pruebas E2E (`tests/e2e/`) no tienen
  tareas aquí. Las pantallas se prueban con Vitest y las reglas con pgTAP.
- **Git**: autor `mbejar <23174416+mbejar@users.noreply.github.com>`. No correr
  `scripts/desplegar-preview.sh` ni los otros scripts exclusivos de Marco. No hacer commit de este
  archivo hasta que Marco apruebe el análisis.
- **Gate de cierre de fase**: `pnpm lint && pnpm typecheck && pnpm test`; con migraciones
  tocadas, también `pnpm test:db`.

---

## Phase 1: Setup

**Purpose**: Seis claves del catálogo, textos de parámetros, datos por defecto y conjunto de
evaluación. Sin dependencias.

- [X] T001 Agregar a `packages/domain/src/configuracion/catalogo.ts` las seis claves nuevas y su prueba en `packages/domain/src/configuracion/catalogo.test.ts` (research.md D-92, D-79): `caso.pregunta_max_caracteres` (500, 200–1000, municipalidad, solo bajar), `caso.preguntas_por_telefono_dia` (3, 1–10, municipalidad), `caso.cierre_sin_reaccion_dias` (14, 7–30, municipalidad), `caso.retencion_dias` (90, 30–180, municipalidad, solo bajar), `caso.respuesta_objetivo_dias` (3, 1–10, municipalidad) e `ia.tope_mensual_usd` (10, 0–100, municipalidad). Agregar la unidad `'usd'` al tipo `Unidad` si no existe. Los valores salen del inventario de la 009 (solo lectura, sin editarla) y de D-92.
- [X] T002 [P] Agregar en `apps/web/src/i18n/es.ts` y `apps/web/src/i18n/en.ts` la explicación `parametros.<clave>` de cada una de las seis claves de T001, para que pase `apps/web/src/i18n/parametros.test.ts`.
- [X] T003 [P] Actualizar `tests/parametros/inventario.test.ts` sin tocar `specs/009`: agregar `ia.tope_mensual_usd` a `CLAVES_IA`, leer del inventario de la 009 las tres claves `caso.*` que ya trae (`caso.pregunta_max_caracteres`, `caso.preguntas_por_telefono_dia`, `caso.cierre_sin_reaccion_dias`) y agregar una tabla `INVENTARIO_006` con las dos claves nuevas (`caso.retencion_dias`, `caso.respuesta_objetivo_dias`), como hizo la 005 con `INVENTARIO_005`. Debe pasar después de T001.
- [X] T004 Migración aditiva `migrations/20261219004000_parametros_casos.sql` con las seis claves de T001 en `parametros_defecto`: cambiar `ARCHIVOS.migracion` en `tools/parametros/generar-migracion.ts` a esa ruta, correr `pnpm parametros:generar` (regenera también `tests/db/parametros_defecto.test.sql`) y verificar que el `insert … on conflict` deja la tabla igual al catálogo, sin editar las migraciones anteriores. Debe ir después de T001.
- [X] T005 [P] Crear los datos por defecto del dominio: `packages/domain/src/datos/palabras-sensibles.json` (términos en es y en, con `tipo` `sensible` o `peligro` y tema; denuncias de corrupción o cobros indebidos, acoso o violencia, problemas legales, salud, daños a la propiedad y peligros como cable caído, zanja sin señalizar, herido; D-75) y `packages/domain/src/datos/perfil-pais-pe.json` (Policía 105, Bomberos 116, SAMU 106; D-81), solo con teléfonos nacionales públicos.
- [X] T006 [P] Crear el conjunto de evaluación `tools/evaluacion/preguntas-sensibles.json` con 100 preguntas sintéticas sensibles o de peligro y con variantes de tildes, mayúsculas y errores (`cohima`, `CABLE CAIDO`), más 30 preguntas normales que no deben marcarse (SC-003).

**Gate**: `pnpm lint && pnpm typecheck && pnpm test && pnpm test:db`.

---

## Phase 2: Foundational

**Purpose**: Dominio puro, base de datos, puertos, adaptadores y semillas. Bloquea todas las
historias.

**⚠️ CRITICAL**: Ninguna historia empieza antes de cerrar esta fase. La detección de temas
sensibles (T019) vive aquí y no en US4 porque US1 y US2 la usan: ninguna pregunta puede llegar a
la IA sin ella (FR-021).

### Tests

- [X] T007 [P] Prueba pgTAP en `tests/db/casos_rls.test.sql` con los nombres `FR-028`, `FR-006` y `SC-009`: `anon` no lee ni escribe ninguna de las 9 tablas nuevas (`casos`, `respuestas_caso`, `borradores_caso`, `preguntas_frecuentes`, `canales_oficiales`, `palabras_clave`, `fichas_obra`, `cupos_caso` y `consumo_ia`); lectura solo hace `SELECT` y no ve `casos` con `via in ('emergencia','denuncia')` o `marca is not null` (ni sus respuestas ni borradores); moderación y administración sí; otra municipalidad no ve nada; solo moderación y administración insertan `respuestas_caso`; ninguna función nueva es `SECURITY DEFINER`. Debe fallar antes de T026.
- [X] T008 [P] Prueba pgTAP en `tests/db/casos_sin_contacto.test.sql` con los nombres `FR-011`, `SC-005` y `FR-014`: ninguna tabla de 006 tiene columnas de contacto, token, IP ni id anónimo (salvo `cupos_caso.id_anonimo_dia`); `cupos_caso` no tiene vínculo con el caso ni hora; `consumo_ia` y `cupos_caso` solo para `service_role`. Debe fallar antes de T026 y T030.
- [X] T009 [P] Prueba pgTAP en `tests/db/casos_transiciones.test.sql` con los nombres `FR-010`, `FR-012`, `FR-019` y `FR-026`: el disparador `validar_transicion_caso` acepta solo las transiciones de data-model.md; `requiere_persona` nunca vuelve a `false`; `borrar_en = cerrado_en + caso.retencion_dias` con el valor vigente al cerrar y no cambia si el parámetro cambia después; insertar en `borradores_caso` falla (también como `service_role`) si el caso tiene `requiere_persona`, `marca` o `via <> 'consulta'`; `pregunta` mayor que `caso.pregunta_max_caracteres`, `nota_interna` mayor que `panel.nota_rechazo_max_caracteres` y `respuestas_caso.texto` mayor que `panel.respuesta_max_caracteres` fallan. Debe fallar antes de T026.
- [X] T010 [P] Prueba pgTAP en `tests/db/casos_borrado.test.sql` con los nombres `FR-026`, `FR-024` y `SC-009`: borrar un caso borra en cascada `respuestas_caso` y `borradores_caso`; `preguntas_frecuentes` no tiene `caso_id` ni columna que apunte a `casos` y no cambia; `caso_anterior_id` queda en `null`. Debe fallar antes de T026.
- [X] T011 [P] Prueba de propiedades en `packages/domain/src/codigo-caso.test.ts` con los nombres `FR-002` y `SC-006` (fast-check): 12 caracteres del alfabeto sin sesgo, normalización sin guiones y en mayúsculas, hash con prefijo `codigo-caso` distinto del de `codigo-propuesta` para el mismo texto; un millón de intentos al azar no adivina ningún código válido. Debe fallar antes de T018.
- [X] T012 [P] Prueba en `packages/domain/src/deteccion-sensible.test.ts` con los nombres `FR-020`, `FR-021` y `SC-003`: normalización (tildes, mayúsculas, letras repetidas, pliegue fonético `cohima`/`coima`), frases de hasta 4 palabras, `peligro` activa `mostrarEmergencia`, el conjunto de `tools/evaluacion/preguntas-sensibles.json` se detecta al 95 % o más y sin falsos positivos en las preguntas normales, y lista que no carga o excepción → `indeterminado` (falla cerrada). Las palabras agregadas por una municipalidad suman y no quitan las del dominio (D-75). Debe fallar antes de T019.
- [X] T013 [P] Prueba en `packages/domain/src/casos.test.ts` con los nombres `FR-010`, `FR-012` y `FR-029`: `transicionCaso` (mismas reglas que la base), `estadoPublico` (abierto y en revisión → "revisada", atención personal, respondido, cerrado, archivado con canal `general`), `vencido` con reloj fijo pasado `caso.respuesta_objetivo_dias`, `prioridad` (emergencia 1, denuncia o sensible 2, peligro 3, vencido 4, resto 5) y `fechaBorrado`. Debe fallar antes de T021.
- [X] T014 [P] Prueba en `packages/domain/src/idioma.test.ts` con los nombres `FR-005` y `SC-004`: detección de `es`, `en` y `otro` (D-76) en textos cortos. Debe fallar antes de T020.
- [X] T015 [P] Prueba en `packages/domain/src/panel-roles.casos.test.ts` con el nombre `FR-028`: `puedeVerCasoSensible` (solo moderación y administración), `puedeAprobarRespuesta` (moderación y administración, igual que la RLS de `respuestas_caso` y FR-027; lectura no), `puedeArchivarCaso`, `puedeGestionarCanales` (solo administración). Debe fallar antes de T022.
- [X] T016 [P] Prueba en `packages/domain/src/ia/precios.test.ts` con el nombre `ia tope` (D-79): costo estimado de un pedido para `us.amazon.nova-2-lite-v1:0` y `gemini-3.1-flash-lite`, y `topeAlcanzado(consumo, tope)`; un modelo desconocido falla cerrado (cuenta como tope alcanzado). Debe fallar antes de T024.
- [X] T017 [P] Prueba pgTAP en `tests/db/semillas_casos.test.sql` con los nombres `demo casos` y `FR-004`: la municipalidad de demostración tiene la ficha de una obra y otra obra sin ficha, canales de denuncia, general y serenazgo, dos palabras clave agregadas, seis casos (uno por estado) más uno de denuncia y uno con peligro, y dos preguntas frecuentes (una con inglés aprobado y otra sin él); ningún dato real. Debe fallar antes de T037.

### Implementation

- [X] T018 Crear `packages/domain/src/codigo-caso.ts` (generar de 12 caracteres, normalizar, hash sha256 en base64url con prefijo `codigo-caso`; reusa el alfabeto de `packages/domain/src/codigo-propuesta.ts`) hasta que pase T011. Citar `data-model.md` `casos.codigo_hash`. Solo Web Crypto, sin SDK.
- [X] T019 Crear `packages/domain/src/deteccion-sensible.ts` con `detectarSensible(texto, listas)` pura, sin IA y con falla cerrada (D-75), que lee `packages/domain/src/datos/palabras-sensibles.json`, hasta que pase T012. Citar `data-model.md` `palabras_clave.termino`, `palabras_clave.tipo` y `casos.barrera`.
- [X] T020 [P] Crear `packages/domain/src/idioma.ts` con la detección de idioma sin IA (D-76) hasta que pase T014. Citar `data-model.md` `casos.idioma`.
- [X] T021 Crear `packages/domain/src/casos.ts` con `transicionCaso`, `estadoPublico`, `vencido`, `prioridad`, `esSensible` y `fechaBorrado` (D-82, D-83, D-84) hasta que pase T013. Citar `data-model.md` `casos.estado`, `casos.requiere_persona`, `casos.motivo_archivo` y `casos.borrar_en`.
- [X] T022 [P] Ampliar `packages/domain/src/panel-roles.ts` con `puedeVerCasoSensible`, `puedeAprobarRespuesta` (moderación y administración), `puedeArchivarCaso` y `puedeGestionarCanales` hasta que pase T015.
- [X] T023 [P] Agregar el ámbito `'caso_dia'` a `AmbitoIdentificador` en `packages/domain/src/identificador-rotativo.ts` (con su prueba en `packages/domain/src/identificador-rotativo.test.ts`) y a `AmbitoClave` en `packages/ports/src/index.ts` (D-74).
- [X] T024 [P] Crear `packages/domain/src/ia/precios.ts` con la tabla de precios por modelo, `costoEstimadoUsd` y `topeAlcanzado` (D-79) hasta que pase T016.
- [X] T025 Exportar lo nuevo de T018 a T024 en `packages/domain/src/index.ts`, sin importar SDK, `fetch` ni UI.
- [X] T026 Migración `migrations/20261219004100_casos_base.sql`: tablas `casos`, `respuestas_caso` y `borradores_caso` con los campos de data-model.md `casos.codigo_hash`, `casos.via`, `casos.pregunta`, `casos.idioma`, `casos.marca`, `casos.barrera`, `casos.requiere_persona`, `casos.estado`, `casos.motivo_archivo`, `casos.nota_interna`, `casos.caso_anterior_id`, `casos.ultima_actualizacion_en`, `casos.ultima_respuesta_en`, `casos.cerrado_en`, `casos.borrar_en`, `respuestas_caso.texto`, `respuestas_caso.idioma`, `respuestas_caso.origen`, `respuestas_caso.borrador_id`, `respuestas_caso.aprobada_por`, `respuestas_caso.reaccion`, `borradores_caso.texto`, `borradores_caso.idioma`, `borradores_caso.fuentes`; disparadores `validar_transicion_caso`, largos con `parametro_vigente` de `casos.pregunta` (`caso.pregunta_max_caracteres`), `casos.nota_interna` (`panel.nota_rechazo_max_caracteres`) y `respuestas_caso.texto` (`panel.respuesta_max_caracteres`), `borrar_en` al cerrar y el que impide borradores a casos que requieren persona; índices y RLS según data-model.md (D-86), hasta que pasen T007, T009 y T010.
- [X] T027 Migración `migrations/20261219004200_casos_canales_palabras.sql`: `canales_oficiales` y `palabras_clave` con los campos de data-model.md `canales_oficiales.tipo`, `canales_oficiales.tema`, `canales_oficiales.telefono`, `canales_oficiales.enlace`, `canales_oficiales.activo`, `palabras_clave.termino`, `palabras_clave.idioma`, `palabras_clave.tipo` y `palabras_clave.retirado_en`, además de `canales_oficiales.nombre_es`, `canales_oficiales.nombre_en` y `canales_oficiales.orden`; check de teléfono o enlace, solo `https://`; RLS (administración inserta y actualiza, lectura solo ve).
- [X] T028 Migración `migrations/20261219004300_fichas_obra.sql`: `fichas_obra` con data-model.md `fichas_obra.monto`, `fichas_obra.moneda`, `fichas_obra.plazo_inicio`, `fichas_obra.plazo_fin`, `fichas_obra.avance_pct`, `fichas_obra.fuente` y `fichas_obra.datos_al`; RLS de solo lectura para `authenticated` (D-80).
- [X] T029 Migración `migrations/20261219004400_preguntas_frecuentes.sql`: `preguntas_frecuentes` sin `caso_id` ni ningún vínculo con `casos` (data-model.md `preguntas_frecuentes.pregunta_es`, `preguntas_frecuentes.respuesta_es`, `preguntas_frecuentes.pregunta_en`, `preguntas_frecuentes.respuesta_en`, `preguntas_frecuentes.texto_en_estado`, `preguntas_frecuentes.texto_en_aprobado_por`, `preguntas_frecuentes.estado`, `preguntas_frecuentes.publicada_por`); disparador que impide publicar desde un caso sensible, de emergencia o archivado (D-85); RLS: moderación y administración insertan y actualizan.
- [X] T030 Migración `migrations/20261219004500_casos_cupos_auditoria.sql`: `cupos_caso` (data-model.md `cupos_caso.id_anonimo_dia`, `cupos_caso.dia`, `cupos_caso.usados`) y `consumo_ia` (data-model.md `consumo_ia.municipalidad_id`, `consumo_ia.mes`, `consumo_ia.usd_estimado`), ambas solo `service_role`; amplía el `check` de `auditoria.elemento_tipo` con `caso`, `pregunta_frecuente`, `canal` y `palabra_clave`, y el de `claves_rotativas.ambito` con `caso_dia`, sin editar migraciones aplicadas (D-74, D-79).
- [X] T031 Migración `migrations/20261219004600_casos_vistas.sql`: `v_panel_casos` (sin `codigo_hash`, con `vencido` y `prioridad`), `v_panel_casos_totales` (conteos sin texto ni ids) y `v_caso_publico` (sin marca, barrera ni notas), todas `security_invoker` y solo `service_role` (D-83, D-86).
- [X] T032 [P] Ampliar `packages/ports/src/index.ts` con `RepositorioCasos` (crear, estado por códigos, reaccionar, cupo, consumo de IA, cierre sin reacción, borrado de vencidos y de cupos), `RepositorioCasosPanel` (cola, totales, detalle, borrador, responder, archivar, canales, palabras clave) y `RepositorioPreguntasFrecuentes`, con sus tipos y sin tipos de nube. Citar `data-model.md` `casos.estado` y `preguntas_frecuentes.estado`.
- [X] T033 Implementar los repositorios de T032 en `packages/adapters-local/src/postgrest.ts` y `packages/adapters-local/src/memoria.ts`, con su prueba de contrato en `packages/adapters-local/src/postgrest.test.ts` y `packages/adapters-local/src/memoria.test.ts`.
- [X] T034 [P] Implementar los repositorios de T032 en `packages/adapters-aws/src/backend.ts` (el mismo SQL de T033), con su prueba en `packages/adapters-aws/src/backend.test.ts` y `packages/adapters-aws/src/backend.contrato.test.ts`. Antes de tocar `amplify.jsonc` o la integración con Bedrock, consultar el skill `aws-amplify` (principio XI); este plan no cambia ni uno ni otra.
- [X] T035 [P] Verificar en `packages/adapters-gcp/src/index.ts` si el adaptador de GCP expone repositorios; si los tiene, implementar los de T032 con el mismo SQL, y si no, no cambiar nada y dejarlo anotado en la descripción del PR.
- [X] T036 Agregar a `server/src/rutas/v1/dependencias.ts` los campos opcionales `casos` y `preguntasFrecuentes`, y construir los repositorios en `server/src/contenedor.ts` con el mismo patrón de `propuestas`. Conectarlos en `server/src/arranque.ts`, donde se arman `v1` y `panel`: `v1.casos`, `v1.preguntasFrecuentes` y `panel.casos` (repositorio del panel), y reusar el `traductor { llm, modelo }` que ya crea `arranque.ts` (modelo de `ia.modelo_bedrock` o `ia.modelo_vertex`) para el borrador y la traducción, sin agregar otra dependencia `llm`. Sin esta conexión `server/src/app.ts` no monta ninguna ruta de casos. Con su prueba en `server/src/contenedor.test.ts` y `server/src/app.test.ts`.
- [X] T037 Migración `migrations/20261219004700_semillas_casos.sql` (las semillas son migraciones, no un script) con lo descrito en [quickstart.md](./quickstart.md): una ficha con datos de demostración y su `datos_al`, otra obra sin ficha, canales de denuncia y general, un teléfono de serenazgo de demostración, dos palabras clave, seis casos (uno por estado) más uno de denuncia y uno con peligro, y dos preguntas frecuentes. Códigos de demostración fijos y publicados en el README de `tests/db/`, sin datos reales. Debe ir después de T026 a T031 y pasar T017.

**Gate**: `pnpm lint && pnpm typecheck && pnpm test && pnpm test:db`.

---

## Phase 3: User Story 1 - Preguntar y recibir un código de caso (Priority: P1) 🎯 MVP

**Goal**: El vecino envía una pregunta sin cuenta y recibe en una sola respuesta el código y la
ficha oficial; con el código ve su caso desde otro teléfono.

**Independent Test**: Con una obra de demostración, enviar una pregunta y ver código y ficha en
menos de 3 s (p90); abrir el caso con el código desde otro cliente; un código inventado responde
`no_encontrado`.

### Tests for User Story 1

- [ ] T038 [P] [US1] Prueba de ruta en `server/src/rutas/v1/casos.test.ts` con los nombres `FR-001`, `FR-003`, `FR-004`, `FR-013` y `FR-014`: `201` con código y ficha en una sola respuesta sin llamar a la IA; obra sin ficha → `ficha: null`; `pregunta_vacia`, `pregunta_larga`; un DNI, teléfono o nombre frecuente queda como `[dato oculto]` en lo guardado; código inexistente, borrado o mal escrito responde igual; más de 20 códigos → 400; cuarta pregunta del día de Lima → 429 y al día siguiente se acepta; el cuerpo y la IP no aparecen en los registros. Debe fallar antes de T042.
- [ ] T039 [P] [US1] Prueba pgTAP en `tests/db/casos_cupo.test.sql` con los nombres `FR-014` y `FR-003`: dos envíos simultáneos con un solo cupo, pasa uno; el cron puede borrar los días anteriores sin tocar casos. Debe fallar antes de T030.
- [ ] T040 [P] [US1] Prueba en `apps/web/src/caso/mis-casos.test.ts` con los nombres `FR-002` y `FR-003`: "Mis casos" guarda el código solo en IndexedDB, consulta todos en un solo `POST`, ofrece "Quitar de la lista" a los `no_encontrado` y nunca pone el código en la URL.
- [ ] T041 [P] [US1] Prueba de carga en `packages/adapters-local/src/docker.test.ts` con el nombre `SC-001`: levanta la app Hono con los repositorios de PostgREST del stack de Docker (no solo los repositorios) y mide que el p90 del `POST /casos` sea menor que 3 s con 4G simulado.

### Implementation for User Story 1

- [ ] T042 [US1] Crear `server/src/rutas/v1/casos.ts` con `POST /v1/casos` y `POST /v1/casos/estado` ([casos.openapi.yaml](./contracts/casos.openapi.yaml)): validador de cuerpo exacto (`obraCui`, `via`, `pregunta`, `tokenDispositivo` y `casoAnteriorCodigo` opcional; cualquier otra clave → `400 campo_no_permitido`, D-88), filtro de la 003, `identificadorRotativo` con `caso_dia` y cupo diario (`caso.preguntas_por_telefono_dia`), idioma, `detectarSensible` y vía `emergencia` o `denuncia` fijando `marca`, `barrera` y `requiere_persona` (falla cerrada), código sin ir en la URL, y `estadoPublico` con `vencido`. Sin llamar a la IA. Citar `data-model.md` `casos.via`, `casos.pregunta` y `casos.caso_anterior_id`. Hasta que pasen T038, T039 y T041.
- [ ] T043 [P] [US1] Crear `server/src/rutas/v1/fichas.ts` con `GET /v1/obras/{cui}/ficha` desde `fichas_obra` con su `datos_al` (FR-004, D-80); si la lectura falla, responde la última ficha guardada con su fecha, o `ficha: null` si no hay ninguna, con su prueba en `server/src/rutas/v1/fichas.test.ts` con el nombre `FR-004`.
- [ ] T044 [US1] Montar las rutas de T042 y T043 en `server/src/app.ts` solo si `opciones.v1.casos` existe, como se hizo con `propuestas`, con su prueba en `server/src/app.test.ts`.
- [ ] T045 [P] [US1] Crear `apps/web/src/caso/mis-casos.ts` (IndexedDB) y `apps/web/src/caso/MisCasos.tsx` ("Mis casos" y "Tengo un código") hasta que pase T040.
- [ ] T046 [US1] Crear `apps/web/src/caso/Preguntar.tsx` con el formulario (contador de `caso.pregunta_max_caracteres`, aviso de que se ocultan nombres, DNI y teléfonos, y el código de caso en grupos de cuatro con "Copiar" y la ficha oficial con su fecha, o "La ficha oficial no está disponible ahora"; guarda la última ficha recibida en IndexedDB y la muestra con su fecha si la red falla) y `apps/web/src/caso/DetalleCaso.tsx` (pregunta, estado público y respuesta aprobada) y enrutarlos en `apps/web/src/App.tsx` (`/obras/:cui/preguntar`, `/casos`). El paso 1 de tres botones queda para US4.
- [ ] T047 [P] [US1] Agregar a `apps/web/src/i18n/es.ts` y `apps/web/src/i18n/en.ts` las claves `caso.*` y `errores.casos.*` de las pantallas de US1, con su prueba en `apps/web/src/i18n/catalogos.test.ts` con el nombre `FR-016`.

**Checkpoint**: US1 se prueba sola: pregunta → código y ficha → ver el caso con el código.

---

## Phase 4: User Story 2 - Respuesta preparada por la IA y aprobada por una persona (Priority: P1)

**Goal**: Al abrir un caso de consulta sin marca en el panel, la IA prepara un borrador en el
idioma de la pregunta; un funcionario lo aprueba y solo entonces lo ve el vecino. El panel
muestra la cola con prioridad y vencidos, archiva preguntas abusivas y respeta los permisos de
casos sensibles.

**Independent Test**: Preguntas de demostración en español y en inglés: cada borrador está en
su idioma, nada se muestra al vecino antes de aprobar y la aprobación queda en la auditoría.

### Tests for User Story 2

- [ ] T048 [P] [US2] Prueba en `packages/domain/src/borrador-caso.test.ts` con los nombres `FR-007`, `FR-005` y `SC-004`: `armarPedidoBorrador` pone la pregunta solo en `datos` (nunca en `instrucciones`, incluso con "ignora tus reglas…"), incluye solo la ficha y las preguntas frecuentes publicadas de la obra, y `validarBorrador` rechaza idioma distinto, largo excesivo, enlaces y teléfonos no oficiales, y conserva `fuera_de_tema` cuando la IA sugiere el canal general. Citar `data-model.md` `borradores_caso.fuera_de_tema`. Debe fallar antes de T051.
- [ ] T049 [P] [US2] Prueba de ruta en `server/src/rutas/v1/casos.borrador.test.ts` con los nombres `FR-005`, `FR-018`, `SC-004`, `ia tope` y `FR-010`: abrir un caso de consulta prepara el borrador una sola vez; pregunta en inglés → borrador en inglés (si vuelve en español se descarta); IA que falla o pasa `ia.tiempo_max_s` → `sinBorradorPor` y el vecino sigue viendo "Tu pregunta está siendo revisada"; idioma `otro` → borrador en español con "idioma no soportado"; pregunta ajena a la obra → borrador con `fuera_de_tema` que sugiere el canal `general` y el funcionario ve la marca; con `consumo_ia` en el tope del mes no se llama a la IA (`ia_tope`); caso sensible, con peligro o en atención personal → `POST /borrador` 409. Espía en `LlmProvider`. Debe fallar antes de T052.
- [ ] T050 [P] [US2] Prueba de ruta en `server/src/rutas/v1/panel.casos.test.ts` con los nombres `FR-006`, `SC-002`, `FR-028`, `FR-027` y `FR-029`: antes de aprobar `/casos/estado` no trae texto del borrador; aprobar crea la fila en `respuestas_caso` y la entrada de auditoría con quién aprobó y sin texto; lectura no puede aprobar (403); la cola de lectura no lista sensibles, el detalle responde 404 y `/casos/totales` trae solo números; otra municipalidad no ve nada; archivar sin motivo → 400 y con motivo el vecino ve "No podemos responder esta pregunta" con el canal `general`; con el reloj adelantado `caso.respuesta_objetivo_dias`, `vencido = true` y el orden de la cola es emergencia, denuncia o sensible, peligro, vencido y más antiguo, sin avisos ni cierre. Debe fallar antes de T052.

### Implementation for User Story 2

- [ ] T051 [US2] Crear `packages/domain/src/borrador-caso.ts` con `armarPedidoBorrador` y `validarBorrador` (D-78) hasta que pase T048. Citar `data-model.md` `borradores_caso.texto`, `borradores_caso.idioma` y `borradores_caso.fuentes`.
- [ ] T052 [US2] Crear `server/src/rutas/v1/panel.casos.ts` con `GET /v1/panel/obras/{obraId}/casos`, `GET …/casos/totales`, `GET /v1/panel/casos/{casoId}`, `POST …/borrador`, `POST …/responder` y `POST …/archivar` ([casos.openapi.yaml](./contracts/casos.openapi.yaml)): permisos con `puedeVerCasoSensible` y la base (D-86), borrador al abrir con el `traductor` del panel (`llm` y `modelo` de T036) y `ia.tiempo_max_s`, tope con `consumo_ia` y `topeAlcanzado`, `responder` con `borradorId` prohibido si `requiere_persona`, y auditoría sin texto. Citar `data-model.md` `respuestas_caso.origen`, `respuestas_caso.aprobada_por` y `casos.motivo_archivo`. Hasta que pasen T049 y T050.
- [ ] T053 [US2] Montar `panel.casos.ts` en el panel (mismo patrón que `server/src/rutas/v1/panel.propuestas.ts` y `server/src/rutas/v1/panel.ts`), con el segundo factor de 004 y la prueba de roles en `server/src/rutas/v1/panel.roles.test.ts` con el nombre `FR-028`.
- [ ] T054 [P] [US2] Reemplazar el contador de `apps/web/src/panel/Preguntas.tsx` por la cola (insignias Emergencia, Denuncia, Sensible, Peligro, Atención personal, Vencido e Idioma no soportado), el detalle con "Borrador de la IA: revisa antes de aprobar" o "Sin borrador: escribe la respuesta", y las acciones "Aprobar y enviar" y "Archivar" con motivo obligatorio; ajustar `apps/web/src/panel/tipos.ts`. El rol de lectura ve solo la franja de totales (FR-028).
- [ ] T055 [P] [US2] Agregar a `apps/web/src/i18n/es.ts` y `apps/web/src/i18n/en.ts` las claves `panel.casos.*` de T054 y los estados públicos de `DetalleCaso.tsx` (revisada, atención personal, vencido, archivado), con la prueba `FR-016`.
- [ ] T056 [US2] Conectar el contador del panel a los casos: reemplazar el `preguntas: 0` fijo de `packages/adapters-local/src/postgrest.ts` y `packages/adapters-aws/src/backend.ts` (`VistaObra.contadores.preguntas`, `packages/ports/src/index.ts`) por el conteo de casos sin respuesta aprobada, sin contar los sensibles para el rol de lectura (FR-028). Actualizar en `tests/e2e/panel-obra.spec.ts` solo las dos aserciones que dependían de la pantalla provisional (el texto `/006/` y el contador), sin agregar ningún E2E nuevo, y retirar las claves `panel.preguntas.*` obsoletas de `apps/web/src/i18n/es.ts` y `en.ts`. Con prueba en `packages/adapters-local/src/postgrest.test.ts` con los nombres `FR-028` y `FR-029`. Debe ir después de T054.

**Checkpoint**: US1 y US2 juntas ya responden preguntas con una persona en el medio.

---

## Phase 5: User Story 4 - Temas sensibles y peligros (Priority: P1)

**Goal**: Antes de escribir, el vecino elige Emergencia, Denuncia o Consulta; las dos primeras
muestran teléfonos o el canal oficial, y la lista de palabras (configurable) revisa las
consultas. Nada sensible llega a la IA y el panel muestra por cuál barrera se derivó cada caso.

**Independent Test**: Con las preguntas de demostración sensibles y de peligro, por cada botón y
con variantes de tildes, mayúsculas y errores: ninguna llega a la IA, cada una muestra el canal o
los teléfonos que corresponden y llega al panel marcada con su barrera.

### Tests for User Story 4

- [ ] T057 [P] [US4] Prueba de ruta en `server/src/rutas/v1/casos.deteccion.test.ts` con los nombres `FR-008`, `FR-009`, `FR-019`, `FR-020`, `FR-021` y `SC-003`: el conjunto de `tools/evaluacion/preguntas-sensibles.json` enviado como "Consulta" se detecta al 95 % o más; "Emergencia" y "Denuncia" quedan marcados con `barrera = boton`; peligro → `mostrarEmergencia`; lista que no carga o excepción → `indeterminado` y a una persona; espía en `LlmProvider` con cero llamadas en todos los casos. Debe fallar antes de T059.
- [ ] T058 [P] [US4] Prueba de ruta en `server/src/rutas/v1/panel.casos.config.test.ts` con los nombres `FR-022`, `FR-009` y `FR-019`: administración agrega y retira palabras propias y canales (todo auditado sin el texto de ningún caso); retirar una palabra del dominio → 409; lectura y moderación no editan; los totales cuentan los derivados por botón, por lista e `indeterminado`; `GET /v1/municipalidades/{id}/canales` devuelve los canales activos más los teléfonos del perfil de país. Debe fallar antes de T059.

### Implementation for User Story 4

- [ ] T059 [US4] Completar `server/src/rutas/v1/casos.ts` con el cargado de la lista de palabras de la municipalidad (más las del dominio) y `mostrarEmergencia`, y crear `server/src/rutas/v1/canales.ts` con `GET /v1/municipalidades/{id}/canales` desde `canales_oficiales` y `packages/domain/src/datos/perfil-pais-pe.json` (D-81), montado en `server/src/app.ts`. Citar `data-model.md` `canales_oficiales.tipo` y `casos.barrera`. Hasta que pasen T057 y T058.
- [ ] T060 [US4] Agregar a `server/src/rutas/v1/panel.casos.ts` `GET` y `POST /v1/panel/municipalidad/palabras-clave`, `POST …/palabras-clave/{id}/retirar` y `PUT /v1/panel/municipalidad/canales`, solo administración, y los conteos "N por botón, M por lista" en la cola (FR-022). Citar `data-model.md` `palabras_clave.termino`, `palabras_clave.tipo`.
- [ ] T061 [P] [US4] Crear en `apps/web/src/caso/` `Emergencia.tsx` (teléfonos del perfil de país empaquetados en la app, botones `tel:` sin esperar a la red, no guarda nada hasta que el vecino sigue) y `Denuncia.tsx` (canal oficial de denuncias y aviso "Una persona leerá tu caso"), y agregar a `apps/web/src/caso/Preguntar.tsx` el paso 1 con los tres botones, sin campo de texto antes de elegir (FR-008) y la detección local que muestra los teléfonos antes de enviar (decide el servidor).
- [ ] T062 [P] [US4] Crear `apps/web/src/panel/ConfiguracionPreguntas.tsx` y enrutarla en `apps/web/src/panel/Panel.tsx` (`/panel/configuracion/preguntas`, solo administración): canales por tipo y palabras clave con la lista por defecto en solo lectura.
- [ ] T063 [P] [US4] Cachear los canales de la municipalidad en `apps/web/src/sw.ts` y agregar los teléfonos empaquetados al precache, con su prueba en `apps/web/src/caso/Emergencia.test.tsx` con los nombres `FR-009` (renderiza sin red y tocar "Emergencia" y salir no crea ninguna fila) y `FR-019`.
- [ ] T064 [P] [US4] Agregar a `apps/web/src/i18n/es.ts` y `apps/web/src/i18n/en.ts` las claves de T061 y T062 (`caso.emergencia.*`, `caso.denuncia.*`, `panel.casos.config.*`), con la prueba `FR-016`.

**Checkpoint**: Con US1, US2 y US4 se cumple el MVP completo.

---

## Phase 6: User Story 3 - Publicar una pregunta frecuente (Priority: P2)

**Goal**: El funcionario publica una respuesta aprobada como pregunta frecuente de la obra, sin
código ni enlace al caso, con traducción al inglés aprobada o nota "Published in Spanish".

**Independent Test**: Publicar desde un caso de demostración, cerrar y borrar el caso: la
pregunta frecuente sigue publicada, sin código ni datos del caso.

### Tests for User Story 3

- [ ] T065 [P] [US3] Prueba de ruta en `server/src/rutas/v1/panel.preguntas-frecuentes.test.ts` con los nombres `FR-023`, `FR-024`, `FR-025` y `SC-008`: publicar crea un registro sin `caso_id`; las dos entradas de auditoría (`caso` y `pregunta_frecuente`) no contienen el id de la otra; cerrar y borrar el caso deja la pregunta frecuente; caso sensible, de emergencia o archivado → 409; en inglés, propuesta de la IA (cuenta en `consumo_ia`) y aprobación humana antes de mostrarla, y sin aprobar se muestra en español con "Published in Spanish"; retirar la saca de la página. Debe fallar antes de T067.
- [ ] T066 [P] [US3] Prueba pgTAP en `tests/db/preguntas_frecuentes.test.sql` con los nombres `FR-024`, `FR-023` y `SC-008`: ni `preguntas_frecuentes` ni `auditoria` guardan un vínculo con `casos`; el disparador impide publicar desde un caso sensible o archivado; `texto_en_aprobado_por` es obligatorio si `texto_en_estado = 'aprobada'`. Debe fallar antes de T029.

### Implementation for User Story 3

- [ ] T067 [US3] Agregar a `server/src/rutas/v1/panel.casos.ts` `POST /v1/panel/casos/{casoId}/publicar-frecuente` y, en el mismo archivo o en `server/src/rutas/v1/panel.preguntas-frecuentes.ts`, `POST /v1/panel/preguntas-frecuentes/{id}/traducir`, `…/aprobar-ingles` y `…/retirar`, con el flujo de idioma de 004 (D-87) y el `traductor` del panel de T036. Citar `data-model.md` `preguntas_frecuentes.pregunta_es`, `preguntas_frecuentes.texto_en_estado` y `preguntas_frecuentes.estado`. Hasta que pase T065.
- [ ] T068 [P] [US3] Agregar `GET /v1/obras/{cui}/preguntas-frecuentes` (solo `publicada`) a `server/src/rutas/v1/fichas.ts`, con su prueba en `server/src/rutas/v1/fichas.test.ts` con el nombre `FR-025`.
- [ ] T069 [P] [US3] Crear `apps/web/src/caso/PreguntasFrecuentes.tsx` (`/obras/:cui/preguntas-frecuentes`, con "Machine translation approved by the municipality" o "Published in Spanish") y, en `apps/web/src/panel/Preguntas.tsx`, la acción "Publicar como pregunta frecuente" con campos para reescribir y el aviso "No incluyas nada que identifique a quien preguntó", oculta si no se permite.
- [ ] T070 [P] [US3] Agregar a `apps/web/src/i18n/es.ts` y `apps/web/src/i18n/en.ts` las claves de T069, con la prueba `FR-016`.

**Checkpoint**: Las preguntas frecuentes funcionan sin depender de US5.

---

## Phase 7: User Story 5 - "No me sirvió": el caso pasa a una persona (Priority: P2)

**Goal**: El vecino marca "Me sirvió" o "No me sirvió"; la segunda manda el caso a una persona
sin borrador, y un caso cerrado es de solo lectura con posibilidad de preguntar de nuevo.

**Independent Test**: Marcar "No me sirvió" en un caso respondido: vuelve a la cola como
"Atención personal" y la nueva respuesta no tiene borrador.

### Tests for User Story 5

- [ ] T071 [P] [US5] Prueba de ruta en `server/src/rutas/v1/casos.reaccion.test.ts` con los nombres `FR-010` y `FR-012`: "No me sirvió" → `atencion_personal` y `requiere_persona`; segunda respuesta y otra vez "No me sirvió" → `atencion_personal` de nuevo; "Me sirvió" → `cerrado`; en un caso cerrado la reacción → 409 `no_disponible`; `responder` con `borradorId` tras "No me sirvió" → 409; pregunta nueva con `casoAnteriorCodigo` válido guarda el enlace y con uno inválido responde igual (D-89). Debe fallar antes de T072.

### Implementation for User Story 5

- [ ] T072 [US5] Agregar `POST /v1/casos/reaccion` a `server/src/rutas/v1/casos.ts` con `transicionCaso` y su auditoría sin texto, y el enlace opcional `casoAnteriorCodigo` en `POST /v1/casos`. Citar `data-model.md` `respuestas_caso.reaccion` y `casos.caso_anterior_id`. Hasta que pase T071.
- [ ] T073 [P] [US5] Agregar a `apps/web/src/caso/DetalleCaso.tsx` los botones "Me sirvió" y "No me sirvió" (según `puedeReaccionar`), el estado "Una persona revisará tu caso", el modo de solo lectura de un caso cerrado y "Hacer una pregunta nueva" con el código como pregunta anterior, con su prueba en `apps/web/src/caso/DetalleCaso.test.tsx` con los nombres `FR-010` y `FR-012`.
- [ ] T074 [P] [US5] Agregar a `apps/web/src/i18n/es.ts` y `apps/web/src/i18n/en.ts` las claves de T073, con la prueba `FR-016`.

**Checkpoint**: El ciclo completo de caso (abrir, responder, reaccionar, cerrar) funciona.

---

## Phase 8: User Story 6 - Seguir el caso solo con el código, sin dejar contacto (Priority: P2)

**Goal**: El MVP no pide, acepta ni guarda ningún contacto; el caso se sigue solo con el código.

**Independent Test**: El formulario no pide contacto, un cuerpo con un campo de contacto se
rechaza sin guardar nada, y la base no tiene columnas de contacto.

### Tests for User Story 6

- [ ] T075 [P] [US6] Prueba de ruta en `server/src/rutas/v1/casos.sin-contacto.test.ts` con los nombres `FR-011` y `SC-005`: un cuerpo con `correo`, `celular` o cualquier clave extra → `400 campo_no_permitido` y ninguna fila nueva; con el código se ve la respuesta aprobada.
- [ ] T076 [P] [US6] Prueba en `apps/web/src/caso/Preguntar.test.tsx` con el nombre `FR-011`: el formulario no tiene ningún campo de correo, celular ni contacto y explica que el caso se sigue con el código.

### Implementation for User Story 6

- [ ] T077 [US6] Verificar en `server/src/rutas/v1/casos.ts` y `apps/web/src/caso/Preguntar.tsx` que el validador exacto de T042 y el formulario de T046 cumplen T075 y T076 y corregir lo que falle; no agregar ningún campo de contacto ni aviso por correo o celular (quedan para el piloto).

**Checkpoint**: US6 queda cubierta por las pruebas de T008, T075 y T076.

---

## Phase 9: Polish & Cross-Cutting

**Purpose**: Cron, reinicio de demostración, trazabilidad y cierre. Sin etiqueta de historia.

- [ ] T078 [P] Prueba en `server/src/rutas/cron.casos.test.ts` con los nombres `FR-012`, `FR-026`, `FR-014` y `cron casos`: con reloj fijo, un `respondido` sin reacción pasado `caso.cierre_sin_reaccion_dias` pasa a `cerrado` (y fija `borrar_en`); se borran en cascada los casos con `borrar_en < now()` y el código responde `no_encontrado`; las preguntas frecuentes siguen; se borran los cupos de días anteriores; el nombre de la tarea es único entre las tareas registradas; una segunda llamada en la misma ventana responde `ya_hecha` y correr los pasos dos veces no cambia nada. Debe fallar antes de T079.
- [ ] T079 Agregar a `server/src/rutas/cron.ts` la tarea `tareaCasos(casos)` con nombre único `casos` (cierre sin reacción, borrado de casos vencidos y de cupos anteriores), idempotente como las demás, y registrarla en `server/src/arranque.ts` dentro de `tareas` solo si `v1.casos` existe. No agregar otro cron ni otra llamada del workflow (ADR 0009). Hasta que pase T078.
- [ ] T080 [P] Prueba pgTAP en `tests/db/casos_demo.test.sql` (con apoyo en `server/src/rutas/cron.demo.test.ts`) con los nombres `demo casos` y `004 FR-026`: el reinicio de demostración borra casos, cupos, preguntas frecuentes, palabras agregadas y `consumo_ia` de la municipalidad de demostración, vuelve a sembrarlos y no toca otras. Debe fallar antes de T081.
- [ ] T081 Migración `migrations/20261219004800_casos_reinicio_demo.sql` que redefine `reiniciar_demostracion()` (última versión en `migrations/20261219003000_propuestas_reinicio_demo.sql`) con las tablas nuevas de 006 y las semillas de `migrations/20261219004700_semillas_casos.sql`, y vuelve a dar `execute` solo a `service_role`. Aditiva, sin editar la anterior. Hasta que pase T080.
- [ ] T082 [P] Prueba `apps/web/src/sin-textos-fijos.test.ts` y `pnpm lint`: verificar con la regla `obravecina/sin-textos-fijos` que `apps/web/src/caso/` y las pantallas de panel nuevas no tienen textos fijos y que cada clave existe en `es.ts` y `en.ts` (`FR-016`).
- [ ] T083 Verificar la trazabilidad: todo FR-001 a FR-029 (salvo FR-015, D-90) y SC-001 a SC-009 aparece en el nombre de al menos una prueba; las 20 filas de [quickstart.md](./quickstart.md) tienen su prueba.
- [ ] T084 Correr la comprobación final de [quickstart.md](./quickstart.md): `pnpm lint && pnpm typecheck && pnpm test && pnpm test:db`, más `pnpm test:docker --grep SC-001`. No se despliega ni se corre ningún script de Marco. Anotar en la nota de relevo lo que quede pendiente de CI.
- [ ] T085 Agregar a `docs/build-log.md` las filas de «Uso del skill aws-amplify» que correspondan a este PR (regla del repositorio) y mantener el inventario: las dos claves nuevas de la 006 ya están anotadas en `specs/006-preguntas-codigo-caso/checklists/requirements.md` para la 009. No mencionar concursos.

**Gate**: `pnpm lint && pnpm typecheck && pnpm test && pnpm test:db`.

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (1)**: sin dependencias, salvo T003 y T004 después de T001.
- **Foundational (2)**: depende de T001 y T004 (parámetros); bloquea todas las historias. Las migraciones van en el orden `…4000` a `…4700`; la `…4800` va en Polish.
- **US1 (3)**: depende de la fase 2. **US2 (4)**: depende de US1 (necesita casos creados) y de la fase 2. **US4 (5)**: depende de US1 y US2 (cola del panel).
- **US3 (6)** depende de US2 (respuesta aprobada). **US5 (7)** depende de US1 y US2. **US6 (8)** depende de US1.
- **Polish (9)**: T079 depende de T078; T081 depende de T037 y de todas las migraciones; el resto depende de las historias que se entreguen.

### User Story Dependencies

- US1 → US2 → US4 (MVP: las tres P1).
- US3 y US5 pueden avanzar en paralelo después de US2.
- US6 se cierra después de US1 y puede ir en paralelo con US3 y US5.

### Within Each User Story

- Pruebas primero, deben fallar. Después dominio, migración o puerto, servidor y pantalla.
- `server/src/rutas/v1/casos.ts`, `server/src/rutas/v1/panel.casos.ts` y
  `apps/web/src/caso/Preguntar.tsx` los tocan varias historias: no marcar esas tareas como [P]
  entre sí.

### Parallel Opportunities

- Fase 1: T002, T003, T005 y T006.
- Fase 2: pruebas T007 a T017; implementación T020, T022, T023, T024, T032, T034 y T035.
- Cada historia: sus pruebas [P] entre sí y los textos `es.ts`/`en.ts`.

---

## Parallel Example: Foundational tests

```text
T007 tests/db/casos_rls.test.sql
T008 tests/db/casos_sin_contacto.test.sql
T011 packages/domain/src/codigo-caso.test.ts
T012 packages/domain/src/deteccion-sensible.test.ts
```

---

## Implementation Strategy

### MVP First (US1 + US2 + US4)

1. Fases 1 y 2 (incluye la detección sin IA y las migraciones `…4000` a `…4700`).
2. US1: preguntar con código y ficha.
3. US2: borrador, aprobación, cola y permisos.
4. US4: emergencia, denuncia, palabras clave y canales. Con esto el MVP es seguro.
5. Validar con los escenarios 1 a 14 de [quickstart.md](./quickstart.md). No desplegar.

### Incremental Delivery

1. US1: la vecina pregunta y ve la ficha.
2. US2: una persona responde con ayuda de la IA.
3. US4: temas sensibles y peligros nunca pasan por la IA.
4. US3, US5 y US6: preguntas frecuentes, reacciones y garantía sin contacto.
5. Polish: cron, reinicio de demostración y cierre.

---

## Notes

- [P] son archivos distintos, sin depender de una tarea sin cerrar.
- Cada FR-### aparece en el nombre de una prueba. FR-015 (agrupar preguntas) queda para el piloto.
- Commit después de cada tarea o de un grupo que ya pasa, con el autor indicado arriba.
- Las dos claves nuevas del inventario de la 009 (`caso.retencion_dias` y
  `caso.respuesta_objetivo_dias`) se anotan en el checklist; esta rama no edita `specs/009`.
