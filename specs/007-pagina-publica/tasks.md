---
description: "Lista de tareas de la página pública y el time-lapse"
---

# Tasks: Página pública y time-lapse

**Input**: Documentos de diseño en `specs/007-pagina-publica/`

**Prerequisites**: [plan.md](./plan.md), [spec.md](./spec.md), [research.md](./research.md)
(D-93 a D-108), [data-model.md](./data-model.md),
[contracts/publica.openapi.yaml](./contracts/publica.openapi.yaml),
[contracts/insertar.md](./contracts/insertar.md), [quickstart.md](./quickstart.md). Requiere la 001
a la 006 ya unidas a `main`.

**Tests**: Difuminado de lo público (regla de 10), permisos (RLS y retiro de fotos), límites de
carga (SC-002) y aislamiento del marco son críticos (principio VIII). Sus pruebas van primero y
deben fallar. Cada FR-001 a FR-018 y SC-001 a SC-006 tiene al menos una prueba con su ID en el
nombre (las mediciones con personas o con Lighthouse quedan como anotación manual: SC-001).

**Organization**: Por historia, en el orden de dependencias: P1 (US1, US2, US4) y después P2 (US3,
US5). Las historias comparten `armarInstantanea`, así que sus tareas en `pagina-publica.ts` no son
paralelas entre sí.

## Format: `[ID] [P?] [Story] Descripción`

- **[P]**: puede correr en paralelo (archivos distintos, sin dependencias pendientes).
- **[Story]**: historia de la especificación (US1 a US5).

## Reglas para quien implemente

- **Hexagonal**: `packages/domain` no importa SDK de nube, `fetch`, Node, React ni nada de
  `apps/web`. `sharp` solo va en `server/src/publica/` (principio VI). Los SDK de nube solo van en
  `packages/adapters-*`. `packages/adapters-gcp` hoy solo tiene IA: no recibe repositorios.
- **Migraciones** (D-107): cinco, nuevas y aditivas, con prefijo fijo `20261219005000` a
  `20261219005400`, en ese orden. **No** se usa `local migration create` (pondría la hora real y
  rompería el orden). No se edita una migración ya aplicada. Fechas en UTC (`timestamptz`).
  Sin `SECURITY DEFINER`, con `(select auth.uid())`. Una política por operación y rol; las
  prohibidas con `(select auth.uid()) is not null and false` y `revoke all` + `grant` mínimos.
- **RLS** (D-93): `anon` solo `SELECT` en `instantaneas_publicas`, y solo de obras `activa` o
  `terminada`. `authenticated` y `anon` sin nada en `versiones_reducidas`. Escribe solo
  `service_role`.
- **Parámetros**: los números salen del catálogo (`numeroVigente`), nunca de literales (principio
  XIII). Las seis claves `publica.*` son las de D-108 (`publica.actualizacion_max_min`, ya en el
  inventario de la 009, más cinco nuevas). **No se edita `specs/009`**: las cinco nuevas se
  comparan con una tabla local en la prueba de inventario (como `INVENTARIO_005` y
  `INVENTARIO_006`) hasta que la 009 las traiga.
- **Cron**: las tareas nuevas se llaman `pagina_publica` y `reducidas` (únicas, minúsculas, según
  `cron_tareas.tarea ~ '^[a-z][a-z0-9_]{0,62}$'`), son idempotentes y no agregan otro workflow ni
  otra llamada (ADR 0009). Se registran en `server/src/rutas/cron.ts` y se conectan en
  `server/src/arranque.ts`.
- **Textos**: todo texto de `apps/web` pasa por `apps/web/src/i18n/es.ts` y `en.ts`
  (`obravecina/sin-textos-fijos`). El marco usa un extracto generado de esos catálogos (D-102).
- Los repositorios usan las rutas reales: `packages/ports/src/index.ts`,
  `packages/adapters-local/src/`, `packages/adapters-aws/src/backend.ts` y pruebas de base en
  `tests/db/`.
- Ningún secreto. Solo datos de demostración, imágenes sintéticas sin personas y la obra
  `DEMO-0001` (principio X).
- **Fuera de alcance**: no se agrega apagar la página pública de una obra desde el panel (queda
  diferido; hoy solo `inactiva` la oculta). El backlog diferido de UI/UX con pruebas E2E no tiene
  tareas; solo hay pruebas de **contrato** del marco (cabeceras, pedidos, cookies, aislamiento) en
  `tests/e2e/insertar.contrato.spec.ts`. No hay lista de dominios permitidos por municipalidad
  (D-103). No hay AVIF ni video.
- **Git**: autor `mbejar <23174416+mbejar@users.noreply.github.com>`. No correr
  `scripts/desplegar-preview.sh` ni los otros scripts exclusivos de Marco. No hacer commit de este
  archivo hasta que Marco apruebe el análisis.
- **Gate de cierre de fase**: `pnpm lint && pnpm typecheck && pnpm test`; con migraciones tocadas,
  también `pnpm test:db`.

---

## Phase 1: Setup

**Purpose**: Las seis claves del catálogo, sus textos y la migración generada. Sin dependencias.

- [x] T001 Agregar a `packages/domain/src/configuracion/catalogo.ts` las seis claves de research.md D-108 y sus pruebas en `packages/domain/src/configuracion/catalogo.test.ts` (FR-009, FR-010, FR-018): `publica.actualizacion_max_min` (5, 1–15, instalación), `publica.racha_min_semanas` (2, 2–12, municipalidad), `publica.reducida_ancho_px` (480, 480–480, solo código), `publica.ampliada_ancho_px` (1280, 1280–1280, solo código), `publica.webp_calidad` (70, 70–70, solo código) y `publica.reducidas_por_corrida` (200, 50–500, instalación). Usar las unidades que ya existen (`minutos`, `semanas`, `pixeles`, `cantidad`); `webp_calidad` va como `cantidad`. Sin sentido de privacidad en ninguna. La prueba verifica que las de solo código no aceptan otro valor.
- [x] T002 [P] Agregar a `apps/web/src/i18n/es.ts` y `apps/web/src/i18n/en.ts` la explicación `parametros.publica.*` de las seis claves (la prueba `apps/web/src/i18n/parametros.test.ts` exige las dos lenguas para cada clave del catálogo).
- [x] T003 [P] Actualizar `tests/parametros/inventario.test.ts`: sumar `publica.actualizacion_max_min` a una lista `CLAVES_PUBLICA_009` (la 009 ya la trae en su spec, fila de `publica.actualizacion_max_min`, y se compara contra ella) y las cinco claves nuevas a una tabla `INVENTARIO_007` (D-108; mismo trato que `INVENTARIO_005`), con la lista de claves esperadas del catálogo ampliada. No tocar `specs/009-configuracion-instalacion/`.
- [x] T004 Cambiar `ARCHIVOS.migracion` de `tools/parametros/generar-migracion.ts` a `migrations/20261219005000_parametros_publica.sql`, agregar el modo `--check` (sale con error si la migración o `tests/db/parametros_defecto.test.sql` generados difieren de los del disco, sin escribir) con su prueba en `tests/parametros/generador.test.ts`, y correr `pnpm parametros:generar` para crear `migrations/20261219005000_parametros_publica.sql` y actualizar `tests/db/parametros_defecto.test.sql`. Migración 1 de 5 (D-107).
- [x] T005 [P] Anotar en `checklists/requirements.md` de la 007 (`specs/007-pagina-publica/checklists/requirements.md`) que las cinco claves nuevas quedan pendientes para el inventario de la 009 (ya está la tabla; solo confirmar que coincide con T001) y anotar en `docs/build-log.md` la fila de la 007 en «Uso del skill aws-amplify» al abrir el PR (sin mencionar el concurso).

**Checkpoint**: `pnpm test --grep "catalogo|inventario"` y `pnpm parametros:generar --check` pasan.

---

## Phase 2: Foundational (bloquea todas las historias)

**Purpose**: Tablas, tipos, puertos, adaptadores, reductor, regeneración y cableado base. Ninguna
historia puede empezar antes.

### Pruebas primero (deben fallar)

- [x] T006 [P] Escribir `tests/db/versiones_reducidas.test.sql` (pgTAP; FR-018, principio III): existe la tabla con RLS; `anon` y `authenticated` sin privilegios ni políticas que permitan nada (una política prohibida por operación y rol); `service_role` inserta; el insert falla si la captura no está `aprobada` (disparador `validar_version_reducida`, `data-model.md` `versiones_reducidas.captura_id`); `data-model.md` `versiones_reducidas.clave` rechaza lo que no sea `^[A-Za-z0-9_-]{22}$` y repetidos; `data-model.md` `versiones_reducidas.anchos` guarda `{480,1280}`; se borra la fila al borrar su captura.
- [x] T007 [P] Escribir `tests/db/instantaneas_publicas.test.sql` (pgTAP; FR-008, FR-009, principio III): `anon` lee la fila de una obra `activa` y `terminada`, ve cero filas de una `inactiva`, no ve la columna `sucia` ni `sucia_desde` (`data-model.md` `instantaneas_publicas.sucia`), y sus `INSERT`/`UPDATE`/`DELETE` fallan; `authenticated` no lee ni escribe; `service_role` hace todo; `data-model.md` `instantaneas_publicas.datos` rechaza un `jsonb` que no sea objeto; `data-model.md` `instantaneas_publicas.sucia_desde` es coherente con `sucia` (check); `data-model.md` `instantaneas_publicas.cui` es único; actualización condicional por `data-model.md` `instantaneas_publicas.version` (el segundo `update … where version = $2` no cambia nada). Sin `SECURITY DEFINER` en ninguna función nueva.
- [x] T008 [P] Escribir `packages/domain/src/reducidas.test.ts` (D-96, FR-018): `claveReducida()` da 22 caracteres base64url de 128 bits distintos entre llamadas (Web Crypto, sin Node); `objetoReducido(clave, ancho)` da `reducidas/v-{clave}-{ancho}.webp`; el resultado pasa `esObjetoFotoValido` de `packages/ports/src/index.ts` y no choca con `reducidas/{uuid}-silueta.webp`.
- [x] T009 [P] Escribir `packages/domain/src/pagina-publica.tipos.test.ts` (FR-008): prueba de tipo con `expectTypeOf` que falla si `EntradaInstantanea` o `InstantaneaPublica` tienen un campo de comentario, código de caso, motivo de propuesta, `creada_por`, `cita_opinion_id`, `cita_fragmento`, `captura_id`, id anónimo o dato de funcionario (D-93; `data-model.md` formato de `datos`).

### Implementación

- [x] T010 Crear `migrations/20261219005100_versiones_reducidas.sql` (migración 2 de 5, D-95, D-96): tabla `versiones_reducidas` con `data-model.md` `versiones_reducidas.captura_id` (PK, FK `capturas(id)` con borrado en cascada), `versiones_reducidas.clave` (único, check `^[A-Za-z0-9_-]{22}$`), `versiones_reducidas.anchos` (`smallint[]`), `versiones_reducidas.creada_en` (`default now()`); disparador `validar_version_reducida` sin `SECURITY DEFINER` que falla si la captura no está `aprobada`; RLS con una política prohibida por operación para `anon` y `authenticated`; `revoke all` y `grant select, insert, delete` solo a `service_role`. Hace pasar T006.
- [x] T011 Crear `migrations/20261219005200_instantaneas_publicas.sql` (migración 3 de 5, D-93, D-94): tabla `instantaneas_publicas` con `data-model.md` `instantaneas_publicas.obra_id` (PK, FK `obras(id)` en cascada), `.cui` (único), `.esquema` (`smallint`, 1), `.version` (`bigint`), `.datos` (`jsonb`, `jsonb_typeof = 'object'`), `.generada_en`, `.sucia` (`default false`) y `.sucia_desde` (check coherente con `sucia`); RLS: `anon` `SELECT` con `using (exists (select 1 from public.obras o where o.id = obra_id and o.estado in ('activa','terminada')))` y `grant select (obra_id, cui, esquema, version, datos, generada_en)` sin `sucia`; `anon` insert/update/delete y `authenticated` las cuatro prohibidas por política y sin `grant`; `service_role` todo. Hace pasar T007.
- [x] T012 [P] Crear `packages/domain/src/reducidas.ts` con `claveReducida()` y `objetoReducido(clave, ancho)` (D-96, Web Crypto, sin Node) y exportarlos desde `packages/domain/src/index.ts`. Hace pasar T008.
- [x] T013 Crear `packages/domain/src/pagina-publica.ts` con los tipos `EntradaInstantanea` (obra, ficha, resultados de obra y puntos, temas activos, puntos, fotos aprobadas con clave reducida `puntoId`/`clave`/`capturadaEn`, respuestas publicadas y preguntas frecuentes publicadas), `InstantaneaPublica` (esquema 1, `data-model.md` formato de `datos`), `PuntoPublico`, `MetaBarrio`, y la base de `armarInstantanea(entrada, ahora, parametros)`: `obra` (con `estado: 'activa' | 'terminada'`, D-105), `ficha` con `datosAl` (FR-006) y `puntos` con su estado, sin cuadros, resultados, respuestas ni metas todavía. Exportar desde `packages/domain/src/index.ts`. Hace pasar T009.
- [x] T014 Agregar en `packages/ports/src/index.ts` los puertos `RepositorioPaginaPublica` (`leer`, `entradaInstantanea`, `guardar` con versión anterior, `marcarSucia`, `porRegenerar`, `obraDeCaptura`, `obraDePunto`), `RepositorioReducidas` (`guardar`, `porClave`, `deCaptura`, `borrar`, `aprobadasSinReducida`, `clavesDeDemostracion`) y `ReductorImagenes` (`reducir(bytes, anchoPx, calidad)` → WebP), con los tipos de `data-model.md` «Puertos nuevos»; y `retirarCaptura(actor, capturaId, datos)` en `RepositorioPanel` junto a `aprobarCaptura` (D-104). `RepositorioPaginaPublica.leer` es lo único que lee la ruta pública y solo toca `instantaneas_publicas`.
- [x] T015 [P] Implementar `RepositorioPaginaPublica` y `RepositorioReducidas` en memoria en `packages/adapters-local/src/memoria-publica.ts` (exportar desde `packages/adapters-local/src/index.ts`), con la misma semántica de versión (CAS) y de obra visible que la RLS, y `retirarCaptura` en `packages/adapters-local/src/memoria.ts`. Pruebas en `packages/adapters-local/src/memoria-publica.test.ts`. *(Nota: `memoria.ts` no tiene repositorio del panel en memoria —las pruebas del panel usan dobles propios—, así que `retirarCaptura` solo está en los adaptadores PostgREST y Amplify, y en esos dobles.)*
- [x] T016 [P] Implementar los dos repositorios sobre PostgREST en `packages/adapters-local/src/postgrest.ts` (`RepositorioPaginaPublicaPostgrest`, `RepositorioReducidasPostgrest`) y `retirarCaptura` en el panel, con prueba en `packages/adapters-local/src/postgrest.test.ts`. `entradaInstantanea` lee solo las columnas que `EntradaInstantanea` admite (nunca comentarios, casos ni propuestas).
- [x] T017 [P] Implementar los dos repositorios en `packages/adapters-aws/src/backend.ts` (`RepositorioPaginaPublicaAmplify`, `RepositorioReducidasAmplify`, mismo SQL que T016) y `retirarCaptura`, con prueba en `packages/adapters-aws/src/backend.test.ts`. El adaptador habla como `service_role`: la ruta pública solo usa `leer`.
- [x] T018 [P] Escribir `tests/contrato/publica.puertos.test.ts` (D-93, FR-008): un doble de `RepositorioPaginaPublica` que registra cada método llamado; la ruta pública (cuando exista, T036) solo llama `leer` y, si hay que regenerar, `entradaInstantanea`/`guardar`; el tipo de dependencias de la ruta pública no tiene ningún puerto de fuente oficial ni de otras lecturas. *(Nota: la parte de la ruta queda como `it.todo` hasta T036.)*
- [x] T019 [P] Crear `server/src/publica/reductor-sharp.ts` con `ReductorImagenes` sobre `sharp` (WebP; quita todo metadato; sin copiar EXIF, principio I) y un `ReductorImagenesFalso` en memoria para las pruebas, con `server/src/publica/reductor-sharp.test.ts`: genera 480 y 1280 px, mantiene la proporción, no agranda, y el resultado no trae EXIF.
- [x] T020 Agregar a `server/src/contenedor.ts` las fábricas opcionales `repositorioPaginaPublica?()`, `repositorioReducidas?()` y `reductorImagenes?()` (postgrest o Amplify, como `repositorioPreguntasFrecuentes`) y su prueba en `server/src/contenedor.test.ts`.
- [x] T021 Agregar `paginaPublica?`, `reducidas?` y `reductor?` a `DependenciasV1` en `server/src/rutas/v1/dependencias.ts`, y `paginaPublica?`, `reducidas?` y `reductor?` a `OpcionesPanel` en `server/src/rutas/v1/panel.ts` (D-94, D-96).
- [x] T022 Crear `server/src/publica/regenerar.ts` con `regenerarInstantanea(deps, obraId)` (D-94): lee `entradaInstantanea`, arma con `armarInstantanea`, guarda con la versión anterior (si otra instancia ganó, devuelve la suya); ante cualquier error deja `sucia = true` (`marcarSucia`) y devuelve la instantánea anterior sin lanzar; una obra `inactiva` no se regenera. Prueba en `server/src/publica/regenerar.test.ts` (FR-010, caso límite «falla la regeneración»).

**Checkpoint**: `pnpm test` y `pnpm test:db` pasan; ninguna ruta nueva todavía.

---

## Phase 3: User Story 1 - Ver cómo avanza la obra en el time-lapse (Priority: P1) 🎯 MVP

**Goal**: Cada obra tiene página pública con el time-lapse de cada punto, solo con fotos aprobadas,
reproducible, pausable y cuadro por cuadro.

**Independent Test**: Con `DEMO-0001` (3 puntos, 10 semanas de fotos aprobadas), abrir
`/obras/DEMO-0001` y verificar orden, fechas, controles y reducción de movimiento (quickstart
filas 1, 2, 3, 12, 13).

### Pruebas primero (deben fallar)

- [x] T023 [P] [US1] Escribir `packages/domain/src/pagina-publica.cuadros.test.ts` (FR-002, FR-017): con capturas `en_cuarentena`, `revisada`, `rechazada` y `retirada` mezcladas con 10 aprobadas, `armarInstantanea` solo trae las 10, de la más reciente a la más antigua; `cuadrosDePunto(inst, codigo)` devuelve los de ese punto o `undefined`; un punto sin fotos queda con lista vacía; punto `inactivo` conserva sus cuadros.
- [x] T024 [P] [US1] Escribir `server/src/rutas/v1/panel.reducidas.test.ts` (FR-018, SC-003): al aprobar una foto se crean `reducidas/v-{clave}-480.webp` y `-1280.webp` una sola vez con la clave de 22 caracteres y la fila en `versiones_reducidas`; aprobar dos veces no duplica; si falla el reductor la aprobación igual queda hecha y la instantánea queda `sucia`; la foto de `aprobadas/` no se publica.
- [x] T025 [P] [US1] Escribir `server/src/rutas/v1/panel.retirar-foto.test.ts` (D-104, FR-010, principio III): `POST /panel/fotos/{id}/retirar` con rol de moderación o administración → 200, auditoría `foto.retirada` con motivo, los dos objetos reducidos borrados, fila borrada, `GET /publica/imagenes/{clave}-480.webp` → 404 y el cuadro fuera de la instantánea; rol de lectura → 403; sin motivo o motivo de más de `panel.nota_rechazo_max_caracteres` caracteres → 400; captura no aprobada → 409 `ya_moderado`; foto de otra municipalidad → 404; si falla el borrado del objeto la ruta igual responde 404 (la fila ya no está).
- [x] T026 [P] [US1] Escribir `server/src/rutas/v1/publica.test.ts` (FR-001, FR-002, FR-018): `GET /api/v1/publica/obras/DEMO-0001?lang=es` → 200 sin cookie ni sesión; CUI inexistente u obra `inactiva` → 404 `obra_no_encontrada`; `…/puntos/{codigo}/cuadros` trae los cuadros del punto con fecha y `total`; código de otra obra → 404; `GET /api/v1/publica/imagenes/{clave}-480.webp` sirve la imagen con `Cache-Control` y `Cross-Origin-Resource-Policy: cross-origin`, una clave que no está en `versiones_reducidas` → 404, un nombre fuera de `^[A-Za-z0-9_-]{22}-(480|1280)\.webp$` → 404; ninguna respuesta lleva `Set-Cookie`.
- [x] T027 [P] [US1] Escribir `apps/web/src/publica/Timelapse.test.tsx` (FR-003, FR-015, Testing Library): con `prefers-reduced-motion: reduce` no arranca y muestra el último cuadro; botones reproducir, pausar, anterior y siguiente siempre presentes; ← y → mueven un cuadro con el foco en el reproductor; `aria-live="polite"` anuncia la fecha; cada `img` tiene `alt` con punto y fecha, `width`/`height`, el primero sin `lazy` y los demás con `loading="lazy"`; punto sin fotos muestra «Todavía no hay fotos de este punto» con enlace a `/p/{codigo}`.
- [x] T028 [P] [US1] Escribir `server/src/rutas/cron.reducidas.test.ts` (D-96, FR-018): la tarea `reducidas` genera las que faltan de fotos aprobadas antes de la 007, de a `publica.reducidas_por_corrida` por ventana; es idempotente (una segunda corrida sin pendientes devuelve 0); una foto cuyo objeto falta no frena a las demás; regenera la instantánea de cada obra tocada una sola vez.
- [x] T029 [P] [US1] Escribir `tests/db/publica_reinicio.test.sql` (pgTAP; quickstart fila 22, D-107): tras `reiniciar_demostracion()` no quedan `instantaneas_publicas` ni `versiones_reducidas` de capturas de la demostración y se vuelven a sembrar 10 semanas de capturas aprobadas en los puntos `K7MPQ2RX` y `H4TWN8CE` y 4 en `Z3VFB6JY` (inactivo) con claves fijas; no toca otras municipalidades ni borra lo que sembró la 006.

### Implementación

- [x] T030 [US1] Extender `armarInstantanea` en `packages/domain/src/pagina-publica.ts` con los cuadros por punto (`clave`, `capturadaEn`, más reciente primero), `cuadrosDePunto`, y `vistaPublica(inst, lang)` base que quita los cuadros salvo el último y trae el total por punto (D-99, D-106). Hace pasar T023.
- [x] T031 [US1] En `server/src/rutas/v1/panel.ts`, en `POST /fotos/:capturaId/aprobar`: después de `datos.aprobarCaptura`, generar las dos versiones con `reductor`, guardarlas con `almacen.guardar`, registrar `reducidas.guardar` y llamar `regenerarInstantanea`; cualquier fallo no revierte la aprobación y deja la instantánea `sucia`. Hace pasar T024.
- [x] T032 [US1] En `server/src/rutas/v1/panel.ts`, agregar `POST /fotos/:capturaId/retirar` (D-104; moderación y administración, motivo obligatorio de hasta `panel.nota_rechazo_max_caracteres` caracteres, tomado de `numeroVigente`, auditoría `foto.retirada`): usa `datos.retirarCaptura`, borra fila y objetos reducidos, y regenera la instantánea; la foto de `aprobadas/` se conserva para auditoría (D-08). Hace pasar T025.
- [x] T033 [P] [US1] Agregar el botón «Retirar» con campo de motivo en `apps/web/src/panel/Fotos.tsx` (solo para rol de moderación o administración y solo en fotos aprobadas) y las claves `panel.fotos.retirar.*` en `apps/web/src/i18n/es.ts` y `en.ts`; prueba en `apps/web/src/panel/Fotos.test.tsx`.
- [x] T034 [P] [US1] Mostrar en `apps/web/src/panel/Obra.tsx` el código de inserción listo para copiar (una caja de texto, `contracts/insertar.md`, con el `title` en el idioma de la interfaz) y las claves `panel.obra.insertar.*` en `es.ts` y `en.ts`; prueba en `apps/web/src/panel/Obra.test.tsx`.
- [x] T035 [P] [US1] Agregar a `apps/web/src/i18n/es.ts` y `en.ts` las claves `publica.*` de la página (título, ficha, estados «Obra terminada» y «Punto inactivo», «Todavía no hay fotos de este punto», «No encontramos esta obra», reproductor, alt de cuadro «{punto}, {fecha}») con una prueba de paridad ES/EN en `apps/web/src/i18n/catalogos.test.ts`.
- [x] T036 [US1] Crear `server/src/rutas/v1/publica.ts` con `GET /publica/obras/:cui` (vista sin cuadros, `?lang` obligatorio `es|en`), `GET /publica/obras/:cui/puntos/:codigo/cuadros` y `GET /publica/imagenes/:nombre` (comprueba la clave en `reducidas.porClave`; 404 si no está; lee el objeto con `almacen.leer`; `Cross-Origin-Resource-Policy: cross-origin`). Errores RFC 9457 con `problema()`. Sin sesión ni cookies. Hace pasar T026 y T018.
- [x] T037 [US1] En `server/src/app.ts` montar `app.route('/v1/publica', crearRutasPublica(opciones.v1))` solo si `opciones.v1.paginaPublica` y `opciones.v1.reducidas` existen.
- [x] T038 [US1] Conectar en `server/src/arranque.ts` (D-104, D-96): agregar `paginaPublica`, `reducidas` y `reductor` a `v1` y a `panel` cuando el contenedor los ofrece (con `...(contenedor.repositorioPaginaPublica && { … })`), de modo que queden montadas las rutas públicas, las imágenes y el retiro de fotos del panel; prueba en `server/src/arranque.publica.test.ts` (con y sin los repositorios; sin ellos la API sigue sin esas rutas).
- [x] T039 [US1] Registrar la tarea `reducidas` en `server/src/rutas/cron.ts` (`tareaReducidas({ reducidas, paginaPublica, almacen, reductor, reloj })`, nombre `reducidas`, cantidad = fotos procesadas) y conectarla en `server/src/arranque.ts` solo si existen `v1.reducidas` y `v1.paginaPublica`. Hace pasar T028.
- [x] T040 [US1] Cambiar `tareaReinicioDemostracion` en `server/src/rutas/cron.ts` (nombre real `reinicio_demostracion`) para que, antes de llamar `datos.reiniciarDemostracion()`, pida `reducidas.clavesDeDemostracion()` y borre los objetos `reducidas/v-*` con `almacen.borrar` (D-107); `arranque.ts` le pasa `reducidas` y `almacen` cuando existen. Actualizar `server/src/rutas/cron.demo.test.ts`.
- [x] T041 [US1] Crear `migrations/20261219005300_semillas_publica.sql` (migración 4 de 5, D-107, principio X): 10 semanas de capturas `aprobada` en los puntos `K7MPQ2RX` y `H4TWN8CE` de `DEMO-0001` y 4 en el inactivo `Z3VFB6JY`, con sus `versiones_reducidas` de claves fijas (22 caracteres) y los objetos que apuntan a imágenes sintéticas; sin datos de personas ni municipalidades reales.
- [x] T042 [US1] Crear `migrations/20261219005400_publica_reinicio_demo.sql` (migración 5 de 5, D-107): `create or replace function public.reiniciar_demostracion()` con el cuerpo de `20261219004800_casos_reinicio_demo.sql` más el borrado de `instantaneas_publicas` y `versiones_reducidas` de la demostración antes de `capturas` y las semillas de la `…5300`; sin `SECURITY DEFINER`, mismo `set search_path = ''`. Hace pasar T029.
- [x] T043 [P] [US1] Crear `tools/demo/generar-fotos-demo.ts` y el script `demo:fotos` en `package.json` (D-107): genera con `sharp` imágenes sintéticas (colores lisos con la fecha, sin personas) en los objetos `reducidas/v-{clave}-{480|1280}.webp` de las claves fijas de T041, **solo contra el almacén local** (SeaweedFS o memoria); se niega a correr si el almacén no es local. Prueba en `tools/demo/generar-fotos-demo.test.ts`. Nunca se ejecuta contra AWS.
- [x] T044 [P] [US1] Crear `apps/web/src/publica/Timelapse.tsx` (FR-002, FR-003, FR-015, FR-017; D-99): secuencia de imágenes `/api/v1/publica/imagenes/{clave}-480.webp`, carga primero las más recientes y precarga los dos siguientes, ampliada `-1280.webp` al abrir a tamaño completo, fecha en zona de Lima con `Intl.DateTimeFormat`, sin video. Hace pasar T027.
- [x] T045 [US1] Crear `apps/web/src/publica/PaginaObra.tsx` (carga diferida; FR-001, FR-006, FR-014): pide `GET /api/v1/publica/obras/{cui}?lang=…`, muestra la ficha oficial con su fecha, estado «Obra terminada» o invitación a participar, y un `Timelapse` por punto que pide los cuadros al abrirlo; selector ES/EN visible; pantalla «No encontramos esta obra» ante 404. Agregar la ruta `/obras/:cui` en `apps/web/src/App.tsx` con `lazy()`, sin arrastrar el mapa, ONNX ni el panel; prueba en `apps/web/src/publica/PaginaObra.test.tsx` (quickstart filas 1 y 15 de UI: estados terminada, punto inactivo, obra sin puntos).

**Checkpoint**: US1 funciona sola: página con time-lapse de la obra de demostración.

---

## Phase 4: User Story 2 - Ánimo del barrio, temas y respuestas (Priority: P1)

**Goal**: Misma página con ánimo y temas (regla de 10), respuestas «nos dijeron, hicimos» y
preguntas frecuentes, en el idioma pedido y sin nada privado.

**Independent Test**: Con la obra de demostración con 25 opiniones y con otra de 6, abrir la página
en ES y EN y verificar contra las reglas de la 003, 004 y 006 (quickstart filas 4, 5, 6).

### Pruebas primero (deben fallar)

- [ ] T046 [P] [US2] Escribir `packages/domain/src/pagina-publica.resultado.test.ts` (FR-004, SC-006): con 25 opiniones, promedio, distribución, temas y base 25; con 6, `pocasOpiniones = true` y cifras `null`; propiedad con `fast-check` sobre `armarInstantanea`: ninguna entrada con base < `opinion.minimo_publicar` produce cifras ni temas, aunque la entrada traiga cifras (se vuelve a aplicar `puedePublicarResultado`), tanto para la obra como para cada punto.
- [ ] T047 [P] [US2] Escribir `packages/domain/src/pagina-publica.idioma.test.ts` (FR-005, FR-014): respuestas de la más reciente a la más antigua, firmadas por `obra.municipalidad` y nunca por quien las escribió; `vistaPublica(inst, 'en')` sin inglés aprobado devuelve el español con `etiqueta = 'publicado_en_espanol'` (con `textoPublicoRespuesta`); preguntas frecuentes con la misma regla; temas con `texto_es`/`texto_en`.
- [ ] T048 [P] [US2] Escribir `server/src/rutas/v1/publica.privacidad.test.ts` (FR-008, principio I): con comentarios, códigos `DMX…`, motivos de propuesta y `creada_por` sembrados, el JSON de `GET /publica/obras/{cui}` y el de cuadros no contiene ninguno de esos textos, ni `cita_opinion_id`, `cita_fragmento` ni `captura_id`; solo hay fotos aprobadas.
- [ ] T049 [P] [US2] Escribir `apps/web/src/publica/bloques.test.tsx` (FR-004, FR-005, FR-014, SC-005): con 25 opiniones muestra promedio, distribución, temas y «25 opiniones en las últimas 4 semanas»; con 6 muestra «Todavía hay pocas opiniones» y ninguna cifra; respuestas ordenadas con firma de la municipalidad; nota «Published in Spanish» en inglés cuando corresponde; sin comentarios; axe sin violaciones críticas ni serias en ES y EN.

### Implementación

- [ ] T050 [US2] Extender `armarInstantanea` y `vistaPublica` en `packages/domain/src/pagina-publica.ts` con `resultado` de la obra y de cada punto (con `puedePublicarResultado` otra vez), `temas` activos que aparecen en `temasTop`, `respuestas` (sin `creada_por`, `cita_*` ni `captura_id`) y `preguntasFrecuentes`, y la elección de idioma con `textoPublicoRespuesta` (D-93, D-106). Hace pasar T046 y T047.
- [ ] T051 [US2] Completar `entradaInstantanea` en los tres adaptadores (`packages/adapters-local/src/memoria-publica.ts`, `packages/adapters-local/src/postgrest.ts`, `packages/adapters-aws/src/backend.ts`) con resultados de obra y puntos (vistas `v_resultado_*`), temas activos, respuestas `publicada` y preguntas frecuentes `publicada`, sin leer ninguna columna privada; las pruebas de T015, T016 y T017 se amplían para cubrirlo.
- [ ] T052 [US2] Hacer que `GET /publica/obras/:cui` en `server/src/rutas/v1/publica.ts` devuelva `resultado`, `temas`, `respuestas` y `preguntasFrecuentes` en el idioma de `?lang` (D-106). Hace pasar T048.
- [ ] T053 [P] [US2] Agregar a `apps/web/src/i18n/es.ts` y `en.ts` las claves `publica.animo.*`, `publica.temas.*`, `publica.respuestas.*`, `publica.preguntas.*` y `publica.firma` (incluida «Todavía hay pocas opiniones» y «Publicado en español»).
- [ ] T054 [P] [US2] Crear `apps/web/src/publica/Animo.tsx`, `apps/web/src/publica/Respuestas.tsx` y `apps/web/src/publica/PreguntasFrecuentes.tsx` (FR-004, FR-005, FR-015) y montarlos en `apps/web/src/publica/PaginaObra.tsx`, por obra y por punto. Hace pasar T049.

**Checkpoint**: US1 y US2 funcionan juntas en la misma página.

---

## Phase 5: User Story 4 - Página rápida y servida desde caché (Priority: P1)

**Goal**: La página sale de la instantánea, nunca consulta la fuente oficial por visita, y lo que
se publica o retira aparece en `publica.actualizacion_max_min` o menos.

**Independent Test**: 10 000 visitas simuladas a una obra de demostración sin llamadas fuera de la
instantánea; aprobar una foto sube `version` en la misma acción (quickstart filas 8, 9, 10, 11).

### Pruebas primero (deben fallar)

- [ ] T055 [P] [US4] Escribir `packages/domain/src/pagina-publica.cache.test.ts` (D-94, D-100): `cabecerasCachePublica(5)` da `max-age=60, s-maxage=240, stale-if-error=86400`; con `maxMin` 1 y 15 da `max-age = maxMin·12`, `s-maxage = maxMin·48` y `stale-if-error = maxMin·17280`, sin ninguna cifra fija (D-100, principio XIII), y `max-age + s-maxage` nunca pasa de `maxMin·60`; `debeRegenerarAlLeer(fila, ahora, maxMin)` es verdadero solo si está `sucia` y tiene más de `maxMin` minutos, y falso antes.
- [ ] T056 [P] [US4] Escribir `server/src/rutas/v1/publica.cache.test.ts` (FR-009, FR-010, FR-011, SC-003): las respuestas 200 llevan `Cache-Control`, `ETag` = `version` y responden 304 con `If-None-Match`; con el repositorio fallando la ruta responde la última instantánea con su `generadaEn` (sin error); sin instantánea para una obra visible, el primer pedido la crea; opinión nueva marca `sucia`; leer antes de `maxMin` no regenera y después sí, una sola vez; dos lecturas simultáneas suben `version` una sola vez (CAS).
- [ ] T057 [P] [US4] Escribir `server/src/rutas/v1/publica.frescura.test.ts` (FR-010, SC-003): aprobar una foto, publicar, editar o retirar una respuesta, aprobar el inglés de una respuesta, publicar o retirar una pregunta frecuente, y desactivar o reactivar un punto o aprobar una propuesta de punto suben `version` en la misma acción; si la regeneración falla la acción del funcionario igual queda hecha y la fila queda `sucia`.
- [ ] T058 [P] [US4] Escribir `server/src/rutas/cron.pagina-publica.test.ts` (D-94 camino 3): la tarea `pagina_publica` regenera las `sucias` y las de más de `cron.intervalo_horas` horas (las de la semana nueva de las metas), es idempotente, y una obra que falla no frena a las demás.
- [ ] T059 [P] [US4] Escribir `tests/carga/publica.test.ts` (SC-002, FR-009): 10 000 pedidos a `GET /publica/obras/DEMO-0001` en una hora simulada con el reloj fijo: la ruta nunca llama a ningún puerto de fuente oficial (la 008 aún no crea ese puerto: el doble de dependencias solo tiene los repositorios de la 007 y un centinela que lanza si se toca algo más), el repositorio recibe como mucho una lectura por pedido sin caché y ninguna regeneración si no hay cambios.

### Implementación

- [ ] T060 [US4] Agregar `cabecerasCachePublica(maxMin)` (todas las cifras derivadas de `maxMin`, D-100) y `debeRegenerarAlLeer(fila, ahora, maxMin)` a `packages/domain/src/pagina-publica.ts` (D-94, D-100). Hace pasar T055.
- [ ] T061 [US4] En `server/src/rutas/v1/publica.ts`: aplicar `cabecerasCachePublica(numeroVigente('publica.actualizacion_max_min'))` y `ETag` con 304 al JSON y a las imágenes, regenerar al leer cuando `debeRegenerarAlLeer` (una sola vez, CAS por `version`), crear la instantánea del primer pedido de una obra visible, y servir la última si el repositorio falla (FR-011). Hace pasar T056.
- [ ] T062 [US4] En `server/src/rutas/v1/opiniones.ts`, después de guardar una opinión, llamar `paginaPublica.marcarSucia(obraId, ahora)` (D-94 camino 2; la opinión nunca regenera); no cambia ningún dato que la ruta ya guarda ni registra. La prueba se agrega a `server/src/rutas/v1/opiniones.test.ts`.
- [ ] T063 [US4] Llamar `regenerarInstantanea` después de confirmar en la base en: `server/src/rutas/v1/panel.ts` (publicar, editar, retirar respuesta y aprobar inglés: `/respuestas/:respuestaId`, `/publicar`, `/retirar`, `/aprobar-ingles`), `server/src/rutas/v1/panel.preguntas-frecuentes.ts` (`publicar-frecuente`, `aprobar-ingles`, `retirar`) y `server/src/rutas/v1/panel.propuestas.ts` (aprobar propuesta, `/puntos/:puntoId/desactivar` y `/reactivar`). Un fallo no revierte la acción (D-94 camino 1). Hace pasar T057.
- [ ] T064 [US4] Registrar la tarea `pagina_publica` en `server/src/rutas/cron.ts` (`tareaPaginaPublica({ paginaPublica, reloj })`, nombre `pagina_publica`, cantidad = obras regeneradas, con `porRegenerar(ahora, numeroVigente('cron.intervalo_horas'))`, sin el 6 fijo) y conectarla en `server/src/arranque.ts` solo si existe `v1.paginaPublica`. Hace pasar T058.
- [ ] T065 [US4] Mostrar siempre en `apps/web/src/publica/PaginaObra.tsx` la fecha de última actualización de la ficha (`datosAl`) y la de `generadaEn` (texto `publica.datosAl` y `publica.generadaEn` en `es.ts` y `en.ts`), sin umbral ni factor de antigüedad: así un dato viejo servido por `stale-if-error` siempre se ve con su fecha y no hay otro número fuera del catálogo (FR-006, FR-011, principio XIII); prueba en `apps/web/src/publica/PaginaObra.test.tsx`. Hace pasar T059 junto con T061.

**Checkpoint**: P1 completo: US1, US2 y US4.

---

## Phase 6: User Story 3 - Metas del barrio (Priority: P2)

**Goal**: La página celebra logros de todo el barrio, nunca de una persona.

**Independent Test**: Con datos preparados para cumplir y romper cada meta, cada meta aparece solo
cuando se cumple y con el número correcto (quickstart fila 14).

- [ ] T066 [P] [US3] Escribir `packages/domain/src/metas-barrio.test.ts` (FR-007, Q4; quickstart fila 14): 12 semanas con foto → `racha_semanas = 12`; una semana vacía en medio → la racha empieza después; la semana en curso sin foto todavía no corta; una foto del domingo 23:30 en Lima (lunes 04:30 UTC) cuenta en esa semana (`lunesSemanaLima`); `racha_semanas` solo aparece si la racha ≥ `publica.racha_min_semanas`; `puntos_con_foto_semana` («Los N puntos tienen foto esta semana» o «M de N» con M ≥ 1, nada con M = 0, y el punto inactivo no cuenta); `respuestas_publicadas` solo con N ≥ 1 y sin las retiradas; `MetaBarrio` solo admite números y una clave del catálogo (prueba de tipo: ningún campo de persona ni teléfono).
- [ ] T067 [US3] Crear `packages/domain/src/metas-barrio.ts` con `rachaSemanas(lunesConFoto, lunesActual)` y `calcularMetas(fotos, puntos, respuestas, ahora, rachaMin)` sobre `lunesSemanaLima` sin cambios (D-97, D-98) y exportarlas desde `packages/domain/src/index.ts`. Hace pasar T066.
- [ ] T068 [US3] Usar `calcularMetas` en `armarInstantanea` de `packages/domain/src/pagina-publica.ts` (campo `metas`) y exponerlas en `GET /publica/obras/:cui` de `server/src/rutas/v1/publica.ts`; pruebas en `packages/domain/src/pagina-publica.resultado.test.ts` y `server/src/rutas/v1/publica.test.ts` (metas y semana de Lima).
- [ ] T069 [P] [US3] Agregar `publica.metas.racha_semanas`, `publica.metas.puntos_con_foto_semana` y `publica.metas.respuestas_publicadas` (con plurales) a `apps/web/src/i18n/es.ts` y `en.ts`, y crear `apps/web/src/publica/Metas.tsx` con carga diferida, montado en `PaginaObra.tsx`; prueba en `apps/web/src/publica/Metas.test.tsx` (cada meta solo cuando se cumple; ningún texto nombra a una persona).

**Checkpoint**: US3 se suma sin tocar US1, US2 ni US4.

---

## Phase 7: User Story 5 - Versión insertable para otras webs (Priority: P2)

**Goal**: Un marco aislado, de menos de 100 KB, sin cookies ni terceros, con selector de punto e
idioma.

**Independent Test**: Insertar el marco en una página anfitriona de otro origen y verificar datos,
idioma, 0 cookies, 0 pedidos a terceros, aislamiento y peso (quickstart filas 17, 18, 19).

### Pruebas primero (deben fallar)

- [ ] T070 [P] [US5] Escribir `packages/domain/src/pagina-publica.punto.test.ts` (FR-012, Q5): `puntoPorDefecto(inst, codigo?)` devuelve el pedido si existe; con `ZZZZZZZZ`, de otra obra o sin parámetro devuelve el de la foto más reciente; con obra sin puntos devuelve `undefined`.
- [ ] T071 [P] [US5] Escribir `apps/web/src/insertar/marco.test.ts` (FR-012, FR-013): sin `punto` abre el de la foto más reciente, con `punto=H4TWN8CE` ese, con uno inválido el por defecto; `lang=en` en inglés, `lang=es` en español, sin `lang` sigue a `navigator.language`; el selector es un `<select>` nativo; el enlace «Ver la obra completa» va a `/obras/{cui}?lang=…` con `target="_blank" rel="noopener"`; el texto se pinta antes que las imágenes; ningún texto fijo fuera del extracto generado.
- [ ] T072 [P] [US5] Escribir `tests/build/insertar-peso.test.ts` (SC-004, D-102): construye el marco con la API de Vite en un directorio temporal usando el mismo `configInsertar()` que el build real (T076, sin necesitar `pnpm build` previo) y falla si HTML + JS + CSS llega a 70 KB, si el JSON de `vistaPublica` del peor caso (`armarInstantanea` con 30 puntos y 300 cuadros en el punto principal) llega a 30 KB, o si la suma llega a 100 KB (límite estricto `< 100 KB`, SC-004), todo sin comprimir; falla si el build del marco contiene `react` o `i18next`, o si `insertar.html` contiene `type="module"`.
- [ ] T073 [P] [US5] Escribir `server/src/app.insertar.test.ts` (FR-012, FR-013, principio III): `GET /insertar/obras/{cui}` sirve `insertar.html` con `Content-Security-Policy: default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors *`, sin `X-Frame-Options`, con `Cross-Origin-Resource-Policy: cross-origin`, `Referrer-Policy: no-referrer`, `Cache-Control: public, max-age = publica.actualizacion_max_min·60`, sin COOP ni COEP ni `Set-Cookie`; `/obras/{cui}` y el resto de la app siguen con `frame-ancestors 'none'`; `/api/v1/publica/*` responde `Access-Control-Allow-Origin: *` sin `Access-Control-Allow-Credentials`. Además `insertar.html` sirve un `<script src>` clásico sin `type="module"` y su `<link rel="stylesheet">` apunta a un archivo propio (la CSP no admite estilos en línea).
- [ ] T074 [P] [US5] Escribir `tests/e2e/insertar.contrato.spec.ts` (Playwright, **solo contrato**, no UI/UX): en una página anfitriona de prueba en otro origen con el iframe de `contracts/insertar.md` (`sandbox` sin `allow-same-origin`): 0 cookies (`context.cookies()` vacío), 0 pedidos fuera del origen de la app (`page.on('request')`), el anfitrión no puede leer `contentDocument` y el marco no puede leer `window.parent.document`, cabeceras de `/insertar/*` correctas y la página completa con `frame-ancestors 'none'`. Más una prueba axe (SC-005) sobre el marco en ES y EN. **Verifica el script clásico (I1):** con `sandbox` sin `allow-same-origin` el marco carga `insertar.js` (IIFE) e `insertar.css` sin errores de CORS ni de CSP en consola, pinta el texto y pasa los pedidos a `/api/v1/publica/*` (con CORS `*`).

### Implementación

- [ ] T075 [US5] Agregar `puntoPorDefecto(inst, codigo?)` a `packages/domain/src/pagina-publica.ts`. Hace pasar T070.
- [ ] T076 [US5] Crear el build aparte del marco como **script clásico (IIFE)** con archivo CSS (D-102; compatible con `style-src 'self'` sin `unsafe-inline`): `apps/web/insertar.html` (HTML con `<link rel="stylesheet" href="/insertar.css">` y `<script src="/insertar.js" defer>`, sin `type="module"`) y `apps/web/vite.insertar.config.ts` que exporta `configInsertar(outDir?)` (modo biblioteca, `formats: ['iife']`, entrada `src/insertar/main.ts`, nombres fijos `insertar.js` e `insertar.css`, `emptyOutDir: false`, `copyPublicDir: false`, un plugin mínimo que copia `insertar.html` a la salida) y se usa con `vite build -c vite.insertar.config.ts`. En `apps/web/package.json` el `build` pasa a `tsc -p . && vite build && vite build -c vite.insertar.config.ts` (la segunda pasada va después, para que el marco no entre al precaché de la PWA). En `apps/web/vite.config.ts` agregar a `server.headers` y `preview.headers` la CSP del marco para las rutas `/insertar*` (middleware que reemplaza las cabeceras de la app solo ahí) y, en desarrollo, servir `insertar.html` con la fuente de `src/insertar/main.ts`. Sin React, sin i18next, sin service worker ni manifiesto.
- [ ] T077 [US5] En `apps/web/src/sw.ts` agregar `/^\/insertar\//` a `denylist` de `NavigationRoute`, para que una visita a `/insertar/*` nunca reciba `index.html`; comprobar con `apps/web/src/sw.test.ts` que `insertar.html`, `insertar.js` e `insertar.css` no están en el precaché (la segunda pasada de T076 corre después de `injectManifest`).
- [ ] T078 [P] [US5] Crear `tools/i18n/extraer-insertar.ts` y el script `i18n:insertar` en `package.json`: genera `apps/web/src/insertar/textos.generados.ts` desde las claves `insertar.*` de `es.ts` y `en.ts` (D-102) y se ejecuta antes de `vite build` en `apps/web/package.json` (`build` y `dev`); prueba en `tools/i18n/extraer-insertar.test.ts` (solo trae `insertar.*`, las dos lenguas, falla si falta una clave en una de ellas). Si el build usa `--watch`, regenerar antes de la pasada IIFE de T076.
- [ ] T079 [P] [US5] Agregar a `apps/web/src/i18n/es.ts` y `en.ts` las claves `insertar.*` (título del marco, selector de punto, ánimo, temas, última respuesta, «Ver la obra completa», «Todavía hay pocas opiniones», «Todavía no hay fotos de este punto», reproductor y alt de cuadro).
- [ ] T080 [US5] Crear `apps/web/src/insertar/main.ts`, `apps/web/src/insertar/reproductor.ts` y `apps/web/src/insertar/estilos.css` (TypeScript sin React ni i18next, fuentes del sistema, CSS propio): lee `lang` y `punto`, pide `GET /api/v1/publica/obras/{cui}?lang=…` y los cuadros del punto, pinta el texto primero y las imágenes después (`width`/`height`, `loading="lazy"`), selector `<select>`, reproductor con reproducir, pausar, anterior, siguiente, flechas y `prefers-reduced-motion`, y el enlace a la obra completa. Hace pasar T071.
- [ ] T081 [US5] En `server/src/rutas/v1/publica.ts` agregar CORS `*` sin credenciales (`Access-Control-Allow-Origin: *`, `Cross-Origin-Resource-Policy: cross-origin`) a todas las rutas públicas, y en `server/src/app.ts` servir `/insertar/*` con `insertar.html` y las cabeceras del marco (D-103) desde `conFallbackSpa`, con una función `leerIndiceInsertar` hermana de `leerIndiceSpa`; actualizar `server/src/main.ts` para leerlo y pasarlo. Hace pasar T073. Como el marco es un script clásico (T076), `/assets/*` no necesita CORS.
- [ ] T082 [US5] Vista previa en redes (FR-016, D-101): cambiar la firma de `conFallbackSpa` en `server/src/app.ts` a `conFallbackSpa(api, htmlSpa, opciones?: { paginaPublica?: RepositorioPaginaPublica; origenPublico?: string; htmlInsertar?: string })`; para `GET /obras/:cui` inserta `og:title`, `og:description`, `og:image` (URL absoluta a la ampliada del último cuadro, con `origenPublico`) y `twitter:card=summary_large_image` leídos de la instantánea, con escape HTML, en `server/src/publica/og.ts`. Actualizar `server/src/main.ts` para pasar `contenedor.repositorioPaginaPublica?.()` y el origen público (variable de entorno ya existente o la del pedido) y `server/src/arranque.ts` si expone el contenedor; sin instantánea, sin `paginaPublica` o con obra `inactiva` sirve el HTML normal sin metadatos y sin error. Pruebas en `server/src/publica/og.test.ts` y `server/src/app.insertar.test.ts` (nombre con `<script>` escapado; obra sin fotos sin `og:image`; obra inexistente; **sin instantánea el HTML es idéntico al de la SPA**).
- [ ] T083 [P] [US5] Documentar el código de inserción en `docs/insertar-marco.md` (una línea, parámetros `lang` y `punto`, cabeceras y presupuesto de `contracts/insertar.md`) y enlazarlo desde `docs/adaptadores.md` si lista las guías. Agregar el aviso explícito: **`pnpm demo:fotos` solo genera las imágenes sintéticas en el almacén local**; en un entorno desplegado el time-lapse de demostración mostrará cuadros sin imagen tras cada reinicio hasta que se suban imágenes de demostración por el camino normal de aprobación.

**Checkpoint**: Todas las historias funcionan por separado y juntas.

---

## Phase 8: Polish y transversal

- [ ] T084 [P] Completar la trazabilidad: `pnpm test --grep "FR-0"` muestra al menos una prueba con cada FR-001 a FR-018 y SC-002 a SC-006 en su nombre (agregar el ID a los `it(...)` que falten); SC-001 (LCP con Lighthouse, quickstart fila 20) se anota a mano en `docs/build-log.md`. Anotar también en `docs/build-log.md` el aviso de que `pnpm demo:fotos` es solo para entorno local (D-107): el time-lapse de demostración desplegado queda sin imágenes tras el reinicio.
- [ ] T085 [P] Escribir `apps/web/src/publica/a11y.test.tsx` (SC-005): axe sobre `PaginaObra` completa en ES y EN, sin violaciones críticas ni serias. Agregar una prueba que falla si `apps/web/src/publica/PaginaObra.tsx` o sus importaciones estáticas traen el mapa, ONNX (`onnxruntime`) o `apps/web/src/panel/` (deben entrar solo por carga diferida o no entrar), como comprobación automática del presupuesto de SC-001; la medición de LCP con Lighthouse (quickstart fila 20) sigue siendo manual y se anota en T084.
- [ ] T086 [P] Agregar a `tests/despliegue/humo-servidor.sh` la comprobación de que `GET /insertar/obras/DEMO-0001` y `GET /api/v1/publica/obras/DEMO-0001?lang=es` responden con el servidor compilado (`pnpm --filter @obravecina/server build`), sin desplegar nada.
- [ ] T087 Revisar `.github/workflows/ci.yml` y `package.json`: confirmar que `tests/build/insertar-peso.test.ts` corre dentro de `pnpm test` sin necesitar un `pnpm build` previo, que `pnpm test:e2e` incluye `insertar.contrato.spec.ts`, y que **no** se agrega ninguna llamada de cron nueva ni se toca `.github/workflows/cron.yml`.
- [ ] T088 Agregar una entrada «2026-12-19 — Fases de la 007» a `docs/build-log.md` con las tareas hechas, los desvíos (p. ej. el puerto de la fuente oficial de la 008 todavía no existe, SC-002 usa el centinela de T059) y las filas nuevas de «Uso del skill aws-amplify» (sin mencionar el concurso).
- [ ] T089 Correr el gate completo `pnpm lint && pnpm typecheck && pnpm test && pnpm test:db` y la validación de `quickstart.md` (filas 1 a 23 que aplican en local); `pnpm test:docker --grep "SC-002"` y `pnpm test:e2e` quedan para CI si esta máquina no tiene Docker o Chromium.

---

## Dependencias y orden de ejecución

### Entre fases

- **Setup (1)**: sin dependencias.
- **Foundational (2)**: depende de Setup. **Bloquea todas las historias.**
- **US1 (3)**: depende de Foundational. Es el MVP.
- **US2 (4)**: depende de Foundational y de `armarInstantanea`/`publica.ts`/`PaginaObra.tsx` de US1 (mismos archivos).
- **US4 (5)**: depende de US1 (ruta y cableado) y se prueba mejor con US2; sus tareas en `publica.ts` van después de US2.
- **US3 (6)**: depende de US1 (instantánea) y de las respuestas de US2 (`respuestas_publicadas`).
- **US5 (7)**: depende de US1 (rutas y cuadros) y de US2 (ánimo, temas y última respuesta); T081 es posterior a T061.
- **Polish (8)**: depende de las historias deseadas.

### Orden fino

- Pruebas de cada fase antes de su implementación; deben fallar primero (principio VIII).
- Migraciones en orden `…5000` (T004), `…5100` (T010), `…5200` (T011), `…5300` (T041), `…5400` (T042); la `…5400` va después de la `…5300` porque el reinicio vuelve a sembrar sus filas.
- T013 (tipos) antes de T014 (puertos) y de los adaptadores T015 a T017.
- T022 (`regenerar.ts`) antes de T031, T032, T039, T063 y T064.
- T036 (ruta) antes de T037, T038 y T052; T038 (cableado) antes de T039 y T064.
- Dentro de `packages/domain/src/pagina-publica.ts`: T013 → T030 → T050 → T060 → T068 → T075 (mismo archivo, sin [P]).
- Dentro de `server/src/rutas/v1/publica.ts`: T036 → T052 → T061 → T068 → T081 (mismo archivo, sin [P]).
- Dentro de `server/src/arranque.ts`: T038 → T039 → T040 → T064 (mismo archivo, sin [P]).
- Dentro de `server/src/rutas/cron.ts`: T039 → T040 → T064 (mismo archivo, sin [P]).
- Dentro de `apps/web/src/i18n/es.ts` y `en.ts`: T002, T033, T034, T035, T053, T065, T069 y T079 tocan los mismos dos archivos; los [P] solo son seguros entre ramas de trabajo distintas, no dentro de una misma sesión.

### Oportunidades de paralelismo

- Setup: T002, T003 y T005 en paralelo tras T001.
- Foundational: T006, T007, T008 y T009 juntos; T015, T016, T017, T018 y T019 juntos tras T014.
- US1: T023 a T029 juntos (siete pruebas); T033, T034, T035, T043 y T044 en paralelo.
- US2: T046 a T049 juntos; T053 y T054 en paralelo.
- US4: T055 a T059 juntos.
- US5: T070 a T074 juntos; T078, T079 y T083 en paralelo.

### Ejemplo de paralelismo (US1)

```text
T023 packages/domain/src/pagina-publica.cuadros.test.ts
T024 server/src/rutas/v1/panel.reducidas.test.ts
T025 server/src/rutas/v1/panel.retirar-foto.test.ts
T026 server/src/rutas/v1/publica.test.ts
T027 apps/web/src/publica/Timelapse.test.tsx
T028 server/src/rutas/cron.reducidas.test.ts
T029 tests/db/publica_reinicio.test.sql
```

## Estrategia de implementación

- **MVP (US1)**: Setup + Foundational + US1. Entrega la página `/obras/{cui}` con el time-lapse de
  cada punto, el retiro de fotos y la tarea de reducidas. Parar y validar con el quickstart
  (filas 1, 2, 3, 12, 13, 22).
- **Incremental**: US2 (ánimo y respuestas) → US4 (caché y frescura) completan el valor P1; luego
  US3 (metas) y US5 (marco). Cada historia se prueba sola.
- **Un PR por fase o grupo de fases**, con `pnpm lint`, `pnpm typecheck`, `pnpm test` y `pnpm
  test:db` en verde antes de abrirlo. No se despliega ni se corre ningún script de Marco.
