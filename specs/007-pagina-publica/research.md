# Research: Página pública y time-lapse

Decisiones de diseño de la 007. Siguen la numeración de la 006 (D-72 a D-92). Las marcadas
**[aprobada]** cambiaban alcance, contradecían una decisión anterior o elegían entre opciones con
costo distinto; las aprobó Marco el 2026-12-19. Las demás son consecuencia directa de la
especificación y de las clarificaciones del 2026-12-19 (Q1 a Q5).

## D-93. Instantánea pública por obra (Q3, FR-008, FR-009)

- **Decision**: Tabla `instantaneas_publicas`, una fila por obra, con un `jsonb` que ya trae todo
  lo que la página y el marco muestran, en los dos idiomas. La arma una función pura del dominio,
  `armarInstantanea(entrada, ahora, parametros)` en `packages/domain/src/pagina-publica.ts`, a
  partir de datos que el servidor lee con los repositorios. La función aplica otra vez
  `puedePublicarResultado` (regla de 10 opiniones) aunque las vistas `v_resultado_*` ya lo hagan:
  así SC-006 se prueba en el dominio sin base de datos. La entrada no tiene campos para
  comentarios, códigos de caso, motivos de propuesta ni funcionarios, de modo que FR-008 se cumple
  por tipo y no por filtrado.
- **RLS**: `anon` solo `SELECT`, y solo de obras `activa` o `terminada` (misma condición que
  `obras_select_anon`). `authenticated` sin acceso (el panel no la necesita). Escribe solo
  `service_role`. Una política por operación y rol, con el patrón `(select auth.uid()) is not
  null and false` de `fichas_obra` para las operaciones prohibidas. Sin `SECURITY DEFINER`.
- **Nota sobre AWS**: el adaptador de AWS habla con la base como `service_role` (SigV4, salta la
  RLS; ver `packages/adapters-aws/src/backend.ts`). La RLS de `anon` protege la Data API directa;
  en el servidor, la ruta pública solo puede leer por el puerto `RepositorioPaginaPublica.leer`,
  que solo toca esta tabla. Una prueba de contrato lo verifica (el puerto no expone otras
  lecturas).
- **Alternatives considered**: endpoint que lee las tablas base y filtra (rechazada en Q3); vistas
  SQL con `anon` (exponen el esquema base y obligan a repetir la regla de 10 en SQL y en el
  dominio).

## D-94. Cuándo se regenera la instantánea (Q1, FR-010, SC-003) **[aprobada]**

- **Decision**: tres caminos, todos llaman a `regenerarInstantanea(obraId)` del servidor.
  1. **Al momento**, después de confirmar en la base: aprobar o retirar una foto, publicar,
     editar o retirar una respuesta, publicar o retirar una pregunta frecuente, aprobar un inglés,
     cambiar el estado de un punto o de la obra. Si falla, la acción del funcionario igual queda
     hecha, la fila queda `sucia = true` y el cron la reintenta (caso límite de la
     especificación).
  2. **Opiniones**: una opinión nueva no regenera; marca la obra `sucia`. Al leer, si la
     instantánea está sucia y tiene más de `publica.actualizacion_max_min`, la ruta pública la
     regenera una sola vez (actualización condicional sobre `version`; si otra instancia ganó, usa
     la suya). Así una obra con mucha participación no regenera en cada opinión y el ánimo no
     queda 6 horas atrasado.
  3. **Cron** (tarea `pagina_publica`, cada `cron.intervalo_horas`, 6 h): regenera las sucias y todas las que tengan más
     de `cron.intervalo_horas` horas, para que la semana actual de las metas cambie el lunes y no se pierda ninguna.
- **Por qué pedía aprobación**: el camino 2 regenera en una lectura anónima (con la CDN delante es
  raro, pero existe). La alternativa simple es que las opiniones esperen al cron (hasta 6 h de
  atraso en el ánimo y en "N opiniones"). FR-010 no incluye las opiniones, así que las dos
  cumplen la especificación.
- **Alternatives considered**: disparadores en la base que marquen `sucia` (obligarían a dar
  `UPDATE` sobre la instantánea a `authenticated`); cola o EventBridge (servicio nuevo por nube,
  rompe VI y VII); cron cada 5 min (requiere enmienda, ADR 0009).

## D-95. Fotos reducidas: lectura pública sin abrir el bucket (Q2, FR-018) **[aprobada]**

- **Problema**: Q2 dice "prefijo de lectura pública", pero D-08 (001) fija un bucket privado con
  bloqueo de acceso público, y el bloqueo no se quita por prefijo sin una política de bucket
  pública, que además choca con los controles del proyecto de AWS.
- **Decision**: las versiones reducidas siguen en el prefijo privado `reducidas/` (D-08 ya lo
  reservaba "para la 007"), con clave no adivinable, y se leen **públicamente por el mismo origen**
  con `GET /api/v1/publica/imagenes/{clave}-{variante}.webp`. La ruta comprueba que la clave
  exista en `versiones_reducidas` (una foto retirada responde 404 aunque el objeto tardara en
  borrarse), lee el objeto y responde con `Cache-Control: public` con `max-age` y `s-maxage` de D-100 (60 s y 240 s con 5 min),
  `Cross-Origin-Resource-Policy: cross-origin` y `ETag`. La CDN de Amplify guarda la imagen;
  ninguna URL firmada.
- **Efecto**: cumple la intención de Q2 (URL estable, cacheable, que sirve para la vista previa de
  redes y para el marco) sin tocar el bucket ni D-08. El costo es que cada imagen pasa una vez por
  el cómputo en cada vencimiento de la CDN.
- **Alternatives considered**: política de bucket pública sobre `reducidas/` (contradice D-08 y
  probablemente la bloquea el proyecto de AWS); CloudFront con OAC delante del bucket (servicio
  nuevo, solo AWS, rompe la paridad con Docker y GCP); URLs firmadas (rechazadas en Q2).

## D-96. Clave no adivinable y variantes (FR-018) **[aprobada]**
- **Decision**: al aprobar, el servidor crea una clave aleatoria de 128 bits en base64url
  (22 caracteres, Web Crypto) y la guarda en `versiones_reducidas` junto con la captura. Los
  objetos son `reducidas/v-{clave}-480.webp` (miniatura y cuadro del time-lapse) y
  `reducidas/v-{clave}-1280.webp` (ampliada, la que se abre a tamaño completo). Nunca se publica
  la foto de `aprobadas/` (hasta 2048 px): "tamaño completo" en la página es la ampliada.
- **Formato**: WebP (calidad `publica.webp_calidad`). AVIF se descarta: tarda varias veces más en
  codificar con `sharp` en una función y los Android de gama media ya leen WebP.
- **Dónde**: el puerto `ReductorImagenes` (`reducir(bytes, anchoPx, calidad)`) con la
  implementación `server/src/publica/reductor-sharp.ts`, igual que `difuminado/lienzo-sharp.ts`.
  `sharp` no es un SDK de nube, pero no entra al dominio.
- **Retiro**: borra los dos objetos, borra la fila y regenera la instantánea. Si el borrado del
  objeto falla, la fila ya no está y la ruta responde 404 igual.
- **Fotos aprobadas antes de la 007**: la tarea del cron `reducidas` genera las que falten, de a
  `publica.reducidas_por_corrida` por ventana. Hasta entonces la foto no sale en el time-lapse.

## D-97. Semana de las metas (Q4, FR-007) **[aprobada]**
- **Decision**: se reusa `lunesSemanaLima` de `packages/domain/src/semana-lima.ts` sin cambios.
  La racha se calcula en `packages/domain/src/metas-barrio.ts` sobre los `capturada_en` (UTC) de
  las fotos aprobadas con versión reducida, agrupados por lunes de Lima. La racha cuenta semanas
  seguidas hasta la semana pasada, más la actual si ya tiene foto: una semana en curso sin foto
  todavía no la corta.
- **Zona de la municipalidad**: hoy el único perfil de país es Perú y la zona está fija en
  `semana-lima.ts` (y en el índice `capturas_una_por_dia_idx`). La 007 no agrega la zona al
  perfil de país; generalizar a `lunesSemana(fecha, zona)` queda para la 009 (aprobado; ver
  `plan.md`).

## D-98. Metas del barrio (FR-007, US3)

- **Decision**: tres metas, cada una con su condición, todas sobre datos agregados:
  - `racha_semanas`: aparece si la racha ≥ `publica.racha_min_semanas` (2 por defecto).
  - `puntos_con_foto_semana`: "Los N puntos tienen foto esta semana" si todos los puntos activos
    tienen foto en la semana actual; si no, "M de N puntos tienen foto esta semana" con M ≥ 1;
    nada con M = 0.
  - `respuestas_publicadas`: "La municipalidad respondió N veces" con N ≥ 1, contando las
    respuestas `publicada` (sin las retiradas).
  El tipo `MetaBarrio` solo admite números y una clave de texto del catálogo: no hay campo donde
  quepa una persona o un teléfono.

## D-99. Time-lapse en la instantánea y en la API (FR-002, FR-017)

- **Decision**: la instantánea guarda, por punto, la lista completa de cuadros
  (`clave`, `capturadaEn`) de las fotos aprobadas con versión reducida, de la más reciente a la
  más antigua. La API la parte en dos: `GET /publica/obras/{cui}` trae la página sin los cuadros
  (solo el último de cada punto y el total), y `GET /publica/obras/{cui}/puntos/{codigo}/cuadros`
  trae todos los de un punto. El reproductor carga primero las imágenes más recientes y las demás
  con `loading="lazy"` y precarga de los dos cuadros siguientes. Sin video.
- **Fecha mostrada**: `capturadaEn` en la zona de Lima, formato del idioma (`Intl.DateTimeFormat`).
- **Movimiento reducido**: con `prefers-reduced-motion: reduce` no arranca y muestra el último
  cuadro; siempre hay reproducir, pausar, anterior, siguiente y flechas del teclado (FR-003).

## D-100. Caché HTTP y frescura total (FR-009, FR-010, SC-002)

- **Decision**: la frescura de punta a punta no pasa de `publica.actualizacion_max_min`. La
  función pura `cabecerasCachePublica(maxMin)` reparte el tiempo: navegador `max-age = maxMin·12`, CDN
  `s-maxage = maxMin·48` (la quinta y las cuatro quintas partes de `maxMin·60`; suman la ventana
  entera: 60 s y 240 s con 5 min), más `stale-if-error = maxMin·17280` (24 h con 5 min) para que la
  CDN siga sirviendo si el servidor falla (FR-011). Las tres cifras se derivan de la única clave
  `publica.actualizacion_max_min`; no hay otro número fijo (principio XIII). Rige para el JSON público y las imágenes reducidas.
  `ETag` = `version` de la instantánea.
- **Fuente oficial**: la página lee la ficha copiada en la instantánea, que viene de
  `fichas_obra` (llena la 008 una vez al día). La ruta pública nunca llama a la fuente oficial ni
  a ningún adaptador externo (SC-002 se prueba de forma estructural: la 008 todavía no define un puerto de fuente oficial, así
  que la prueba usa un centinela que lanza si la ruta toca algo distinto de la instantánea).

## D-101. Rutas de la página y del marco **[aprobada]**
- **Decision**:
  - Página completa: `/obras/{cui}` en la SPA, como pantalla con carga diferida (no arrastra el
    mapa, ONNX ni el panel). Sigue el patrón de `/obras/{cui}/preguntar`.
  - Marco: `/insertar/obras/{cui}?lang=es|en&punto={codigo}`. `{codigo}` es el código público del
    punto (el del QR, 8 caracteres), no su uuid: ya es público y no expone ids internos.
  - Vista previa en redes (FR-016): el servidor, al servir el HTML de `/obras/{cui}`
    (`conFallbackSpa`), inserta `og:title`, `og:description`, `og:image` (la ampliada del último
    cuadro) y `twitter:card` leídos de la instantánea, con escape HTML. Los robots no ejecutan JS.

## D-102. Marco insertable: entrada aparte y presupuesto de 100 KB (FR-012, FR-013, SC-004)

- **Decision**: segunda entrada de Vite, `apps/web/insertar.html` + `apps/web/src/insertar/`,
  en TypeScript sin React ni i18next. Solo trae los textos `insertar.*` del catálogo: un paso de
  build (`tools/i18n/extraer-insertar.ts`) genera `insertar/textos.generados.ts` desde `es.ts` y
  `en.ts`, y la regla `obravecina/sin-textos-fijos` aplica igual. CSS en un archivo propio (la CSP `style-src 'self'` no admite estilos en línea), fuentes del
  sistema, sin service worker ni manifiesto. **Compilación**: build de Vite aparte
  (`apps/web/vite.insertar.config.ts`, modo biblioteca, formato **IIFE**) que emite `insertar.js` e
  `insertar.css` con nombres fijos, más `insertar.html` con `<script src defer>` clásico y sin
  `type="module"`. Motivo: el marco corre con origen opaco (`sandbox` sin `allow-same-origin`) y un
  módulo se pide con CORS, que el hosting estático de `/assets/*` no responde; un script clásico no
  lo necesita.
- **Presupuesto**: HTML + JS + CSS + JSON de datos < 100 KB **sin comprimir** antes de imágenes
  (más estricto que medir con gzip). Una prueba de build (`tests/build/insertar-peso.test.ts`)
  suma los archivos del build y la respuesta JSON de la obra de demostración más grande y falla
  si pasa.
- **Texto primero**: el HTML trae el esqueleto y el JS pinta los textos apenas llega el JSON; las
  imágenes llevan `width`/`height` y `loading="lazy"` (caso límite de conexión pobre).
- **Selector de punto** (Q5): `<select>` nativo. Sin `?punto` o con uno inválido abre el punto con
  la foto más reciente.
- **Alternatives considered**: renderizar el marco en Hono (obliga al servidor a importar los
  catálogos de `apps/web`); usar la SPA completa (cientos de KB, no entra en 100 KB).

## D-103. Aislamiento y cabeceras del marco (FR-012, FR-013, SC-004) **[aprobada]**
- **Decision**:
  - Código de inserción (una línea):
    `<iframe src="https://{origen}/insertar/obras/{cui}?lang=es" title="…" loading="lazy"
    sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox"
    referrerpolicy="no-referrer" style="width:100%;max-width:640px;aspect-ratio:3/4;border:0">
    </iframe>`. Sin `allow-same-origin`: el marco corre con origen opaco, sin cookies ni
    almacenamiento, y ninguna de las dos páginas puede leer a la otra.
  - Cabeceras solo de `/insertar/*`: `Content-Security-Policy: default-src 'none'; script-src
    'self'; style-src 'self'; img-src 'self'; connect-src 'self'; base-uri 'none'; form-action
    'none'; frame-ancestors *`; sin `X-Frame-Options`; `Cross-Origin-Resource-Policy:
    cross-origin`; sin COOP/COEP (el resto de la app los mantiene, D-35); `Referrer-Policy:
    no-referrer`; ninguna `Set-Cookie`.
  - Como el origen es opaco, las rutas `GET /api/v1/publica/*` responden
    `Access-Control-Allow-Origin: *` sin credenciales. Son datos públicos y de solo lectura.
  - "Ver la obra completa" abre `/obras/{cui}` con `target="_blank" rel="noopener"`.
- **`frame-ancestors *`**: la especificación pide "cualquier web". Una lista de dominios
  permitidos por municipalidad queda diferida (aprobado; ver `plan.md`).

## D-104. Retirar una foto aprobada (casos límite, FR-010) **[aprobada]**

- **Hallazgo**: la base ya admite `aprobada → retirada` (`20261218121100_panel_moderacion.sql`),
  pero el panel no tiene la ruta. Sin ella, el caso límite "una foto aprobada se retira" no se
  puede probar de punta a punta.
- **Decision**: agregar `POST /api/v1/panel/fotos/{capturaId}/retirar` (moderación y
  administración, motivo obligatorio de hasta `panel.nota_rechazo_max_caracteres` caracteres, auditado como `foto.retirada`) y un
  botón mínimo en `panel/Fotos.tsx`. El retiro borra las versiones reducidas y regenera la
  instantánea (D-96). La foto de `aprobadas/` se conserva para la auditoría según D-08.
- **Alternatives considered**: dejar el retiro para una especificación del panel y probar el caso
  límite solo con la base (no prueba FR-010 de punta a punta).

## D-105. Estados de la obra y del punto

- `activa`: página normal. `terminada`: página de archivo con "Obra terminada", time-lapse
  completo y sin invitación a participar. `inactiva`: 404 (la RLS no deja leer la instantánea y el
  servidor no la regenera).
- Punto `inactivo`: su time-lapse sigue con la marca "Punto inactivo"; no cuenta para
  `puntos_con_foto_semana`.
- Obra sin puntos ni opiniones: ficha oficial e invitación a participar. Sin ficha: "La ficha
  oficial no está disponible" (texto de la 006).

## D-106. Idioma en la instantánea y en la API (FR-005, FR-013, FR-014)

- La instantánea guarda los dos idiomas. La API elige con `?lang` (obligatorio en la llamada; la
  SPA y el marco lo deciden con la regla del principio IX antes de pedir). Respuestas y preguntas
  frecuentes usan `textoPublicoRespuesta` de `respuestas.ts`: inglés solo si está aprobado; si no,
  español con `etiqueta = 'publicado_en_espanol'` ("Published in Spanish"). Los temas usan
  `texto_es`/`texto_en` de `temas`. La caché varía por la URL (lleva `lang`), no por
  `Accept-Language`.

## D-107. Migraciones y orden **[aprobada]**
- Prefijo `20261219005000` en adelante (después de `20261219004800`, la última de la 006), por la
  misma razón que D-91. Todas aditivas:
  1. `…5000_parametros_publica.sql`, generada con `pnpm parametros:generar`.
  2. `…5100_versiones_reducidas.sql`.
  3. `…5200_instantaneas_publicas.sql`.
  4. `…5300_semillas_publica.sql`: 10 semanas de capturas aprobadas de demostración en los puntos
     21 y 22 (y 4 en el 23, inactivo) con sus versiones reducidas.
  5. `…5400_publica_reinicio_demo.sql`: `create or replace function reiniciar_demostracion()`
     con el cuerpo de `20261219004800` más el borrado de `instantaneas_publicas` y
     `versiones_reducidas` de la demostración (antes de `capturas`) y las semillas del punto 4.
- **Objetos del bucket en el reinicio**: la función SQL no puede borrar objetos. La tarea del cron
  `reinicio_demostracion` primero pide las claves reducidas de la demostración, borra sus objetos y luego
  llama a la función. Las semillas apuntan a claves fijas cuyas imágenes sintéticas (colores lisos
  con la fecha, sin personas) genera un script nuevo, `pnpm demo:fotos`
  (`tools/demo/generar-fotos-demo.ts`), solo contra el almacén local (SeaweedFS o memoria).

## D-108. Parámetros nuevos (principio XIII) **[aprobada]**
- `publica.actualizacion_max_min`: ya está en el inventario de la 009 (5; 1–15; instalación).
  Entra al catálogo con esos valores.
- Claves **nuevas**, que se anotan en `checklists/requirements.md` para el inventario de la 009:

  | Clave | Defecto | Rango | Cambia desde | Uso |
  |---|---|---|---|---|
  | `publica.racha_min_semanas` | 2 | 2–12 | municipalidad | D-98 |
  | `publica.reducida_ancho_px` | 480 | 480–480 | solo código | D-96 |
  | `publica.ampliada_ancho_px` | 1280 | 1280–1280 | solo código | D-96 |
  | `publica.webp_calidad` | 70 | 70–70 | solo código | D-96 |
  | `publica.reducidas_por_corrida` | 200 | 50–500 | instalación | D-96 |

  Las de solo código siguen la convención del catálogo (rango = defecto, como `cron.*`): cambiar
  el tamaño de las versiones reducidas obliga a regenerarlas, así que va por pull request.
  Ninguna toca los principios I a V, así que ninguna lleva sentido de privacidad.
