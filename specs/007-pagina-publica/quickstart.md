# Quickstart: validar la página pública y el time-lapse

Requisitos y preparación iguales a los de [001/quickstart.md](../001-captura-guiada/quickstart.md).
Hacen falta las migraciones de la 001 a la 006 y las de la 007 ([research.md](./research.md)
D-107). Las semillas de esta especificación agregan, en la obra de demostración `DEMO-0001`:

- 10 semanas seguidas de fotos aprobadas en los puntos `K7MPQ2RX` y `H4TWN8CE`, y 4 en el punto
  inactivo `Z3VFB6JY`, con sus versiones reducidas de claves fijas;
- las respuestas, la ficha y las preguntas frecuentes que ya siembra la 006.

Las imágenes sintéticas (colores lisos con la fecha, sin personas) se generan con
`pnpm demo:fotos` contra el almacén local. Los escenarios usan los valores por defecto del
catálogo (D-108). El reloj de las pruebas es fijo (puerto `Reloj`). Ninguna prueba llama a la
fuente oficial: la 008 todavía no define su puerto, así que SC-002 se prueba de forma estructural con un centinela.

No se despliega y no se corre `scripts/desplegar-preview.sh`. Las pruebas E2E de UI/UX del
backlog diferido quedan fuera; las de Playwright de abajo son de contrato (cabeceras, pedidos,
cookies, aislamiento).

## Escenarios

| # | Qué probar | Cómo | Resultado esperado |
|---|---|---|---|
| 1 | Página y dirección estable (FR-001) | `pnpm test --grep "FR-001"` | `GET /obras/DEMO-0001` sirve la SPA; `GET /api/v1/publica/obras/DEMO-0001?lang=es` → 200 sin cookie ni sesión. CUI inexistente u obra `inactiva` → 404 `obra_no_encontrada`. |
| 2 | Time-lapse solo con aprobadas (FR-002, FR-017, US1) | `pnpm test --grep "FR-002\|FR-017"` | `…/puntos/K7MPQ2RX/cuadros` trae 10 cuadros del más reciente al más antiguo, cada uno con fecha. Con capturas de demostración en `en_cuarentena`, `revisada`, `rechazada` y `retirada` en el mismo punto, ninguna aparece. Ningún archivo de video en el almacén. |
| 3 | Reproductor accesible (FR-003, FR-015) | `pnpm test --grep "FR-003\|FR-015"` (Vitest + Testing Library) | Con `prefers-reduced-motion: reduce` no arranca y muestra el último cuadro. Botones reproducir, pausar, anterior y siguiente presentes; flechas mueven un cuadro; cada `img` tiene `alt` con punto y fecha. |
| 4 | Ánimo, temas y regla de 10 (FR-004, SC-006) | `pnpm test --grep "FR-004\|SC-006"` | Con 25 opiniones: promedio, distribución, temas y base 25. Con 6: `pocasOpiniones = true` y cifras `null`. Propiedad (`fast-check`) sobre `armarInstantanea`: ninguna entrada con base < 10 produce cifras, aunque la entrada traiga cifras. |
| 5 | Respuestas, preguntas frecuentes e idioma (FR-005, FR-014) | `pnpm test --grep "FR-005\|FR-014"` | Respuestas de la más reciente a la más antigua, firmadas por la municipalidad. `lang=en` sin inglés aprobado → texto en español con `publicado_en_espanol`. Cada clave nueva existe en `es.ts` y `en.ts`; `pnpm lint` pasa `obravecina/sin-textos-fijos`. |
| 6 | Nada privado (FR-008) | `pnpm test --grep "FR-008"` y `pnpm test:db --grep "FR-008"` | Prueba de tipo: `EntradaInstantanea` no tiene campos de comentario, caso, propuesta ni funcionario. La respuesta JSON no contiene ningún comentario de vecino sembrado, ningún código `DMX…`, ningún motivo de propuesta ni `creada_por`. |
| 7 | RLS de las tablas nuevas (FR-009, principio III) | `pnpm test:db --grep "instantaneas_publicas\|versiones_reducidas"` | `anon`: `SELECT` de la instantánea de una obra activa sí; de una `inactiva`, cero filas; no ve `sucia`; `INSERT`/`UPDATE`/`DELETE` rechazados. `authenticated`: nada en las dos tablas. `versiones_reducidas` con una captura no aprobada: el insert falla. |
| 8 | Ficha oficial y fuente caída (FR-006, FR-011) | `pnpm test --grep "FR-006\|FR-011"` | La página trae la ficha con `datosAl`. Con el repositorio fallando, la ruta responde la última instantánea con su `generadaEn`; con la CDN, `stale-if-error` en la cabecera. |
| 9 | La fuente oficial no se consulta por visita (FR-009, SC-002) | `pnpm test --grep "SC-002"` y `pnpm test:docker --grep "SC-002"` | 10 000 pedidos a la ruta pública en una hora simulada: el doble de dependencias solo tiene los repositorios de la 007 y un centinela que lanza si la ruta toca cualquier otro puerto (0 llamadas fuera de la instantánea). La base recibe como mucho una lectura de la instantánea por pedido sin caché y ninguna regeneración si no hay cambios. |
| 10 | Frescura de 5 minutos (FR-010, SC-003) | `pnpm test --grep "FR-010\|SC-003"` | Aprobar una foto, publicar o retirar una respuesta o una pregunta frecuente sube `version` en la misma acción. `cabecerasCachePublica(5)` da `max-age=60, s-maxage=240`. Con la regeneración fallando, la acción del funcionario igual queda hecha, la fila queda `sucia` y la tarea `pagina_publica` del cron la regenera. |
| 11 | Opiniones y regeneración al leer (D-94) | `pnpm test --grep "regenerar al leer"` | Opinión nueva → `sucia`. Leer antes de 5 min no regenera; después, regenera una vez. Dos lecturas simultáneas: una sola sube `version`. |
| 12 | Versiones reducidas (FR-018) | `pnpm test --grep "FR-018"` | Al aprobar se crean `reducidas/v-{clave}-480.webp` y `-1280.webp` una sola vez, con clave de 22 caracteres. La página y el marco piden las mismas URLs. Fotos aprobadas antes de la 007: la tarea `reducidas` las genera de a `publica.reducidas_por_corrida`. |
| 13 | Retiro de una foto (casos límite, D-104) | `pnpm test --grep "foto retirada"` | `POST /panel/fotos/{id}/retirar` con rol de moderación → 200, auditoría `foto.retirada` con motivo. Los dos objetos reducidos se borran, `GET /publica/imagenes/{clave}-480.webp` → 404 y el cuadro deja de estar en la instantánea. Rol de lectura → 403. Sin motivo → 400. |
| 14 | Metas del barrio (FR-007, US3, Q4) | `pnpm test --grep "FR-007"` | 12 semanas con foto → `racha_semanas = 12`. Una semana vacía en medio → la racha empieza después. Semana en curso sin foto todavía → no corta. Foto del domingo 23:30 en Lima (lunes 04:30 UTC) cuenta en esa semana. Ninguna meta tiene campos de persona o teléfono. |
| 15 | Estados de obra y punto (casos límite) | `pnpm test --grep "obra terminada\|punto inactivo"` | Obra `terminada` → `estado: terminada` y página de archivo. Punto inactivo → time-lapse visible con su estado y fuera del conteo de `puntos_con_foto_semana`. Obra sin puntos ni opiniones → ficha e invitación. |
| 16 | Vista previa en redes (FR-016) | `pnpm test --grep "FR-016"` | El HTML de `/obras/DEMO-0001` trae `og:title` con el nombre de la obra y `og:image` absoluta a la ampliada del último cuadro. Un nombre con `<script>` sale escapado. |
| 17 | Marco: datos, idioma y punto (FR-012, FR-013, Q5) | `pnpm test --grep "FR-012\|FR-013"` | Sin `punto`: abre el de la foto más reciente; `punto=H4TWN8CE`: ese; `punto=ZZZZZZZZ` o de otra obra: el por defecto. `lang=en` en inglés, `lang=es` en español, sin `lang` sigue a `navigator.language`. Enlace "Ver la obra completa" a `/obras/DEMO-0001`. |
| 18 | Marco: aislamiento, cookies y terceros (FR-012, FR-013, SC-004) | `pnpm test:e2e --grep "insertar contrato"` | En una página anfitriona de prueba en otro origen: 0 cookies, 0 pedidos fuera del origen de la app, el anfitrión no puede leer `contentDocument` y el marco no puede leer `window.parent.document`. Cabeceras de `/insertar/*`: `frame-ancestors *`, sin `X-Frame-Options`. La página completa sigue con `frame-ancestors 'none'`. |
| 19 | Marco: peso (SC-004) | `pnpm test --grep "insertar peso"` (la prueba construye el marco por su cuenta con el mismo `configInsertar()` del build real) | HTML + JS + CSS del marco < 70 KB y JSON de `vistaPublica` del peor caso (30 puntos, 300 cuadros en el punto principal) < 30 KB, sin comprimir; suma estrictamente < 100 KB. El HTML del marco no trae `type="module"`. |
| 20 | Rendimiento (SC-001) | Lighthouse local con perfil móvil 4G sobre `pnpm preview` | LCP < 2,5 s en `/obras/DEMO-0001`. La pantalla no carga los fragmentos del mapa, ONNX ni el panel. |
| 21 | Accesibilidad (SC-005) | `pnpm test --grep "SC-005"` (axe sobre la página y el marco, es y en) | Sin violaciones críticas ni serias. |
| 22 | Reinicio de demostración (D-107) | `pnpm test --grep "demo publica"` y `pnpm test:db --grep "reinicio publica"` | El reinicio borra instantáneas y versiones reducidas de la demostración (y sus objetos, desde la tarea del cron), vuelve a sembrar el time-lapse y no toca otras municipalidades. |
| 23 | Parámetros (D-108) | `pnpm test --grep "catalogo"` y `pnpm parametros:generar --check` | Las seis claves `publica.*` están en el catálogo con sus rangos; las de solo código no aceptan otro valor; la migración generada coincide. |

Antes del PR: `pnpm lint`, `pnpm typecheck`, `pnpm test` y `pnpm test:db`.
