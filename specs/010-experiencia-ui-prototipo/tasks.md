---
description: "Lista de tareas de la experiencia de UI alineada con el prototipo"
---

# Tasks: Experiencia de UI alineada con el prototipo

**Input**: Documentos de diseño en `specs/010-experiencia-ui-prototipo/`

**Prerequisites**: [plan.md](./plan.md) (D-150 a D-160, choques C-1 a C-6), [spec.md](./spec.md),
[contracts/tokens.md](./contracts/tokens.md), [contracts/componentes.md](./contracts/componentes.md),
[contracts/alta-totp.md](./contracts/alta-totp.md),
[contracts/publica.openapi.yaml](./contracts/publica.openapi.yaml),
[contracts/pantallas.md](./contracts/pantallas.md). Requiere la 001 a la 009 unidas a `main`.

**Tests**: los permisos (lista pública con RLS, aislamiento de `/operacion`), el `no-store` del alta
y la privacidad de la clave TOTP son críticos (principio VIII): sus pruebas van primero y deben
fallar. Cada FR-001 a FR-030 y SC-001 a SC-007 tiene al menos una prueba o verificación con su ID
en el nombre. SC-003 y SC-005 se miden a mano y se anotan en el build-log. **Sin E2E de UI.**

**Reglas para cada lote**: no usar `cd` en cadenas con `&&` (hook de `fnm`; usar rutas absolutas o
`pnpm --dir`/`--filter`); cerrar el lote con `pnpm lint`, `pnpm typecheck` y `pnpm test` en verde y
un commit propio; nada de secretos ni claves TOTP en documentos, pruebas o commits (las pruebas
generan su secreto al vuelo).

## Format: `[ID] [P?] [Story] Description`

- **[P]**: puede ir en paralelo (archivos distintos, sin dependencias pendientes)
- **[Story]**: historia de [spec.md](./spec.md) (US1 a US6); las de limpieza y Polish no llevan

---

## Lote 1 — Limpieza de la 009 y base del sistema de diseño (US1)

**Goal**: dejar la 009 cerrada en los documentos y la base visual (tokens, fuentes, iconos,
marco de la app) lista para el resto de lotes.

**Independent Test**: la PWA instalada muestra el icono y el nombre; sin conexión, las fuentes son
las mismas; ningún pedido sale a otros dominios; las pruebas de tokens y contraste pasan.

### Limpieza (FR-029)

- [x] T001 Actualizar [docs/build-log.md](../../docs/build-log.md), sección «2026-12-20 — Fases de la
  009»: «Cierra la 009 salvo lo que hace Marco en `preview` (T006 y T007): 97 de 99 tareas» → «Cierra
  la 009: 99 de 99 tareas (T006 y T007 las corrió Marco en `preview` el 2026-12-20)»; en V-2 y V-4
  cambiar «**En `preview`: pendiente de Marco (T006).**» y «**Pendiente de Marco (T007):** …» por
  «**En `preview`: PASA (Marco, T006/T007; ver cierre abajo).**»; y en «Pendiente de Marco» quitar
  «T006 y T007 en `preview` antes de unir» (dejar SC-005 y la confirmación legal de `fotos.*`)
- [x] T002 [P] Actualizar [specs/009-configuracion-instalacion/checklists/verificaciones.md](../009-configuracion-instalacion/checklists/verificaciones.md):
  la línea 11 «Falta, además, una corrida con base vacía en Amplify local…» y la nota de V-4 en las
  líneas 139–140 «Falta, por tanto, una corrida con base vacía… se anota para Marco junto con T007» pasan a decir que la
  corrida con base vacía se cubrió en `preview` (T007: código 0 y luego 3, deployment
  `9ajmdtjm16`)

### Iconos y manifiesto (FR-007, FR-008, FR-030)

- [x] T003 [P] [US1] Copiar del kit solo `portal-obras-icono.svg` → `apps/web/public/icono.svg`,
  `portal-obras-icono-fondo-oscuro.svg` → `apps/web/public/icono-fondo-oscuro.svg` y
  `portal-obras-icono.png` → `apps/web/public/icono-512.png` (verificar antes que ninguno contiene
  texto; los demás archivos del kit no entran)
- [x] T004 [P] [US1] Prueba `tools/iconos/generar.test.ts` (FR-007): tamaños 192, 512 a sangre
  (esquinas opacas), 180 opaco, y `favicon.ico` con cabecera ICO válida y entradas de 16 y 32 px
- [x] T005 [US1] `tools/iconos/generar.ts` (D-156) con `sharp` de la raíz y escritor ICO propio;
  script `iconos:generar` en `package.json` con `--check`; paso `pnpm iconos:generar --check` en
  `.github/workflows/ci.yml` junto a los otros generadores
- [x] T006 [US1] Correr `pnpm iconos:generar` y versionar `icono-192.png`,
  `icono-maskable-512.png`, `apple-touch-icon.png` y `favicon.ico` en `apps/web/public/`
- [x] T007 [P] [US1] Prueba `apps/web/src/manifiesto.test.ts` (FR-007): el manifiesto de
  `vite.config.ts` declara los iconos (192, 512 `any`, 512 `maskable`), `theme_color: '#071A3A'`
  y `background_color: '#F5F7FB'`; `index.html` enlaza favicon, `apple-touch-icon` y
  `<meta name="theme-color" content="#071A3A">`
- [x] T008 [US1] Actualizar `apps/web/vite.config.ts` (`manifest.icons`, colores) y
  `apps/web/index.html`
- [x] T009 [P] Registrar licencias (FR-030): icono Apache-2.0 (obra del proyecto) y tipografías
  SIL OFL 1.1 con sus autores, en la entrada de la 010 de `docs/build-log.md` y en el README
  (sección de créditos)

### Tokens, fuentes y componentes base (FR-001 a FR-006, FR-009)

- [x] T010 [US1] Instalar en `apps/web`: `pnpm --filter @obravecina/web add
  @fontsource-variable/space-grotesk @fontsource-variable/inter @fontsource-variable/noto-sans-mono`
  (verificar licencia OFL-1.1 y que no tienen scripts de instalación)
- [x] T011 [P] [US1] Prueba `apps/web/src/estilos/tokens.test.ts` (FR-001, FR-003, FR-004): cada
  token de [tokens.md](./contracts/tokens.md) existe con su valor exacto; `base.css` tiene
  `:focus-visible` con 2 px, la regla `forced-colors` y la de `prefers-reduced-motion`
- [x] T012 [P] [US1] Prueba `apps/web/src/estilos/sin-colores-literales.test.ts` (FR-001): ningún
  color hexadecimal, `rgb()` ni `hsl()` fuera de `tokens.css` en `apps/web/src/**/*.css` ni en
  `style={…}` ni en atributos `fill`/`stroke` de SVG en `.tsx` (el QR usa clases con tokens)
- [x] T013 [P] [US1] Prueba `apps/web/src/estilos/contraste.test.ts` (FR-002, SC-002): recorre la
  tabla de pares permitidos de `tokens.md` con la fórmula WCAG y falla si alguno baja de 4,5 (texto)
  o 3 (bordes, foco y texto grande)
- [x] T014 [P] [US1] Prueba `apps/web/src/sin-servicios-externos.test.ts` (FR-005, FR-008,
  SC-001): ningún archivo de `apps/web` (salvo pruebas) nombra `fonts.googleapis.com`,
  `fonts.gstatic.com` ni otro origen `https://` en CSS o `index.html`. La prueba automatizada cubre solo servicios externos; la
  revisión de términos vetados por Marco (lugares reales, sellos y marcas de terceros, el prototipo
  y sus marcadores internos) se ejecuta de forma local antes del PR y no deja la lista en el repo
- [x] T015 [US1] Crear `apps/web/src/estilos/tokens.css`, `base.css` (reinicio mínimo, letra base,
  foco, movimiento reducido, colores forzados, `.solo-lectores`) y `fuentes.ts` (importa solo el
  CSS latino de cada paquete); importarlos una vez en `apps/web/src/main.tsx`
- [x] T016 [P] [US1] Pruebas `apps/web/src/componentes/ui/ui.test.tsx` (FR-006, FR-009): roles y
  nombres accesibles de cada componente de [componentes.md](./contracts/componentes.md); `Marca`
  muestra `t('app.nombre')` como texto; `BotonCopiar` anuncia éxito y error; `NavPildoras` marca
  `aria-current="page"`; `ChipDatoOculto` reconoce `DATO_OCULTO_ES`/`_EN`; botones con
  `min-height` de `--alto-tactil`
- [x] T017 [US1] Crear `apps/web/src/componentes/ui/*.tsx` y `apps/web/src/estilos/componentes.css`
  según [componentes.md](./contracts/componentes.md), con claves nuevas `ui.*` y `pie.*` en
  `apps/web/src/i18n/es.ts` y `en.ts`
- [x] T018 [US1] `apps/web/src/App.tsx`: `Cabecera` (con la navegación actual y enlace a
  `/como-funciona` que se activa en el Lote 3) y `Pie` en `Vecinos`; `PaginaObra`, `Panel` y
  `Operacion` usan `Marca` en su propio encabezado
- [x] T019 Gate del Lote 1 (FR-022 y FR-028 en cada gate: `sin-textos-fijos.test.ts`,
  `catalogos.test.ts` y la regla `obravecina/sin-textos-fijos` siguen en verde con las claves nuevas;
  ningún número de comportamiento escrito en los textos): `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`; anotar en
  `docs/build-log.md` el tamaño de las fuentes precacheadas (meta ≤ 150 KB) y el inicio de la entrada
  de la 010

**Checkpoint**: base visual lista; US2 y US3 pueden empezar en paralelo.

---

## Lote 2 — Alta del doble factor compartida (US2) 🎯 P1

**Goal**: alta con QR, clave agrupada y Copiar, igual en el panel y en la operación.

**Independent Test**: en el stack local, alta de una administradora invitada y de un operador
escaneando el QR con una app real; el código de la app abre la sesión.

### Pruebas primero (deben fallar)

- [x] T020 [P] [US2] `server/src/rutas/v1/operacion.primer-ingreso.test.ts` (FR-013): la `202` con
  `paso: 'configurar'` y la `202` con `paso: 'codigo'` llevan `Cache-Control: no-store` y no
  llevan `Set-Cookie`; la forma del cuerpo es exactamente `{ paso, secreto }` / `{ paso }`
- [x] T021 [P] [US2] `apps/web/src/componentes/AltaTotp.test.tsx` (FR-011): la URI es exactamente
  `otpauth://totp/ObraVecina:<correo codificado>?secret=<secreto>&issuer=ObraVecina` para correos
  con `+`, mayúsculas y tildes; el SVG tiene `role="img"`, `aria-label` del catálogo, 200 × 200 y
  margen blanco
- [x] T022 [P] [US2] Mismo archivo (FR-012): `<details>` muestra la clave en grupos de 4; su
  `aria-label` la lee por grupos; Copiar escribe la clave sin espacios y anuncia; si el
  portapapeles falla, anuncia el error y la clave sigue visible
- [x] T023 [P] [US2] Mismo archivo (FR-011, principio I): durante el alta no hay ningún `fetch` ni
  escritura en `localStorage`, `sessionStorage` o IndexedDB con la clave; si `import('uqr')`
  falla, no hay QR y `<details>` aparece abierto
- [x] T024 [P] [US2] `apps/web/src/sw.test.ts` (FR-013): ninguna ruta del service worker atiende
  `/api/v1/panel/sesion` ni `/api/v1/operacion/sesion`
- [x] T025 [P] [US2] `server/src/rutas/v1/panel.sesion.test.ts` (FR-013): la `202` con
  `paso: 'codigo'` también lleva `no-store` (la de `configurar` ya está probada)

### Implementación

- [x] T026 [US2] Instalar `uqr` en `apps/web` (`pnpm --filter @obravecina/web add uqr`; verificar
  MIT y 0 dependencias)
- [x] T027 [US2] Crear `apps/web/src/componentes/AltaTotp.tsx` según
  [alta-totp.md](./contracts/alta-totp.md) (`import('uqr')` en `useEffect`, `<path>` SVG, `BotonCopiar`)
  y las claves `altaTotp.*` en `es.ts` y `en.ts`
- [x] T028 [US2] `apps/web/src/panel/Entrar.tsx`: usar `AltaTotp` en `paso === 'configurar'` con el
  correo del formulario; retirar `panel.configurar` de los catálogos; ajustar sus pruebas
- [x] T029 [US2] `apps/web/src/operacion/Entrar.tsx`: igual, retirando `operacion.entrar.configurar`;
  agregar a `operacion/Entrar.test.tsx` y `operacion/ReinicioFactor.test.tsx` el caso de alta tras
  reinicio (FR-010)
- [x] T030 [US2] Verificar FR-014 y SC-004: `pnpm build` y comprobar que el fragmento de entrada no
  contiene `uqr` (prueba `apps/web/src/fragmentos.test.ts` sobre `dist/.vite/manifest.json` o, si
  no hay build en `pnpm test`, script `tools/web/fragmentos.ts` en el gate); medir SC-003 a mano en
  el stack local y anotar en el build-log; gate del lote

**Checkpoint**: US2 completa e independiente.

---

## Lote 3 — Lista pública, franja de demostración, inicio y guía (US3, US4) 🎯 P1

**Goal**: el inicio muestra obras reales, la obra de demostración se reconoce y la guía explica
el sistema.

**Independent Test**: con las semillas de demostración, `/` lista obras, el buscador abre una obra,
la obra de demostración muestra la franja y `/como-funciona` funciona sin conexión.

### Pruebas primero (deben fallar)

- [x] T031 [P] [US3] `packages/domain/src/pagina-publica.demostracion.test.ts` (FR-017):
  `armarInstantanea` copia `obra.demostracion`; `vistaPublica` devuelve `false` si falta
- [x] T032 [P] [US3] `packages/domain/src/pagina-publica.lista.test.ts` (FR-016): `obraEnLista`
  devuelve solo los campos de `ObraEnLista`; `puntos` cuenta solo `activo`; `ultimaFotoEn` es el
  cuadro más reciente o `null`
- [x] T033 [P] [US3] Contrato de adaptadores para `RepositorioPaginaPublica.listar` (FR-015) en las
  pruebas compartidas de `packages/adapters-local` (memoria y PostgREST) y `packages/adapters-aws`:
  orden por CUI, cursor exclusivo, `limite + 1`, sin obras `inactiva`, sin columnas `sucia`; y
  `entradaInstantanea` trae `obra.demostracion`
- [x] T034 [P] [US3] `server/src/rutas/v1/publica.lista.test.ts` (FR-015): 200 con
  [ListaObras](./contracts/publica.openapi.yaml), cabeceras de la 007, sin `Set-Cookie`, 12 por
  página y `siguiente`; 400 con `desde` que no cumple ningún patrón de país; 404 sin
  `paginaPublica`; 503 si el repositorio falla
- [x] T035 [P] [US3] `server/src/rutas/v1/publica.privacidad.test.ts` (FR-016): la lista nunca
  incluye comentarios, casos, propuestas, `sucia` ni `sucia_desde`, aunque la instantánea en
  memoria los tuviera
- [x] T036 [P] [US3] `server/src/rutas/v1/publica.test.ts` (FR-017): `obra.demostracion` es `true`
  para la municipalidad de demostración, `false` para otra y `false` en una instantánea sin el campo
- [x] T037 [P] [US3] Regresión de la 008 y del marco (FR-020): `api-publica.test.ts` confirma que
  `GET /v1/obras/{cui}/resumen` no trae `demostracion`; `contrato.test.ts` sigue con las mismas
  rutas de `openapi.v1.json`; el marco insertable no cambia; ninguna migración nueva en
  `migrations/` (prueba que compara la lista con la de `main`)

### Implementación del servidor (sin migraciones)

- [x] T038 [US3] Consultar el skill `aws-amplify` (referencia de consultas de la Data API y RLS)
  antes de escribir `listar` en `packages/adapters-aws`; agregar la fila en «Uso del skill
  aws-amplify» de `docs/build-log.md`
- [x] T039 [US3] `packages/domain/src/pagina-publica.ts`: `demostracion` en
  `EntradaInstantanea.obra` y (opcional) en `InstantaneaPublica.obra`; `obraEnLista()`;
  `vistaPublica` con `?? false`; tipo `ObraEnLista` exportado
- [x] T040 [US3] `packages/ports/src/index.ts`: `listar(desde: string | undefined, limite: number):
  Promise<readonly FilaInstantanea[]>` en `RepositorioPaginaPublica` (solo filas visibles, sin
  columnas de control)
- [x] T041 [US3] Implementar `listar` y leer `es_demostracion` en `entradaInstantanea` en
  `packages/adapters-local/src/memoria-publica.ts`, `packages/adapters-local/src/postgrest.ts` y
  `packages/adapters-aws/src/backend.ts` (mismo cliente que `leer`)
- [x] T042 [US3] `server/src/rutas/v1/publica.ts`: `GET /obras` con `POR_PAGINA = 12` (D-152),
  validación de `desde` con los patrones de `identificadorObra` de los perfiles registrados, y
  `Cache-Control` de la 007 sin `ETag`

### Implementación del cliente

- [x] T043 [P] [US3] Prueba `apps/web/src/inicio/Inicio.test.tsx` (FR-019, SC-005): tarjetas con
  CUI, estado, municipalidad e insignia de demostración; «Ver más» con `desde`; estado vacío; aviso
  sin conexión; buscador que valida con el patrón del perfil y navega en un toque
- [x] T044 [P] [US3] Prueba en `apps/web/src/publica/PaginaObra.test.tsx` (FR-018): franja solo con
  `obra.demostracion = true`, con `role="note"` y el texto del catálogo
- [x] T045 [P] [US4] Prueba `apps/web/src/como/ComoFunciona.test.tsx` (FR-021 a FR-023): 5 pasos en
  `<ol>`; las salvaguardas muestran el valor de `numeroVigente` (la prueba cambia el valor y el
  texto cambia); glosario en `<dl>`; «Pruébalo» solo con obras de demostración y oculto sin ellas;
  no existe reproductor ni modo demostración
- [x] T046 [US3] Crear `apps/web/src/inicio/lista-obras.ts` (cliente de `GET /api/v1/publica/obras`)
  e `apps/web/src/inicio/Inicio.tsx`; ruta `/` en `App.tsx`; claves `inicio.*` nuevas en es/en
  (se conservan `inicio.instrucciones` e `inicio.sinCuenta`)
- [x] T047 [US3] `apps/web/src/publica/PaginaObra.tsx` y `publica/tipos.ts`: `FranjaDemostracion`;
  claves `publica.demostracion.franja` en es/en
- [x] T048 [US4] Crear `apps/web/src/como/ComoFunciona.tsx` y la ruta `/como-funciona` en
  `App.tsx` (en `Vecinos`, precacheada); claves `como.*` (pasos, salvaguardas con interpolación de
  `numeroVigente`, glosario, «Pruébalo») en es/en, en lenguaje claro y sin entidades reales
- [x] T049 [P] [US3] Agregar `Inicio` y `ComoFunciona` a `apps/web/src/publica/a11y.test.tsx`
  (SC-002)
- [x] T050 Gate del Lote 3 y entrada en el build-log

**Checkpoint**: US3 y US4 completas.

---

## Lote 4 — Vistas públicas con el sistema de diseño (US5)

**Goal**: mismas pantallas y flujos, con los componentes base. Ninguna prueba de comportamiento
cambia lo que verifica (SC-006).

**Independent Test**: las pruebas existentes pasan sin tocar sus expectativas; axe sin infracciones
nuevas; revisión visual a 360 y 1280 px.

- [x] T051 [P] [US5] Extender `apps/web/src/publica/a11y.test.tsx` (FR-024, SC-002) a mapa,
  preguntar, preguntas frecuentes, mis casos, detalle del caso, denuncia, emergencia, punto,
  opinión y propuestas
- [x] T052 [US5] `apps/web/src/mapa/Mapa.tsx` y `mapa/mapa.css` con tokens y `Tarjeta`/`Vacio`
- [x] T053 [US5] `apps/web/src/publica/` (`PaginaObra`, `Timelapse`, `Metas`, `Animo`,
  `Respuestas`, `PreguntasFrecuentes`): `Tarjeta`, `ChipCui`, `Insignia`, `BarraAvance`, `Aviso`
- [x] T054 [US5] `apps/web/src/caso/Preguntar.tsx` y `caso/PreguntasFrecuentes.tsx`
- [x] T055 [US5] `apps/web/src/caso/MisCasos.tsx`, `DetalleCaso.tsx`, `Denuncia.tsx` y
  `Emergencia.tsx` (`Aviso tono="error"` para emergencia)
- [x] T056 [US5] `apps/web/src/punto/PantallaPunto.tsx`, `captura/Captura.tsx`,
  `difuminado/Revision.tsx` y `componentes/ExplicacionPermisos.tsx` (estilos en línea pasan a
  clases con tokens, salvo posiciones calculadas)
- [x] T057 [US5] `apps/web/src/opinion/Opinion.tsx`
- [x] T058 [US5] `apps/web/src/propuesta/` (`Proponer`, `MapaPropuesta`, `MisPropuestas`),
  `cola/Pendientes.tsx` y `privacidad/AvisoPrivacidad.tsx` (`Vacio` en listas sin elementos)
- [x] T059 [US5] Borrar las clases `publica-*` y `insignia` sin uso; revisión visual a 320, 360 y
  1280 px y con zoom 200% (anotar en el build-log). Revisión manual en el preview hecha por
  Marco, incluidas `/mapa`, `/p/:codigo` y `/obras/:cui/proponer` (ver el build-log).
- [x] T060 Gate del Lote 4

---

## Lote 5 — Panel municipal y operación con el sistema de diseño (US6) + Polish

**Goal**: panel y operación con los componentes base; operación sin contenido ciudadano.

**Independent Test**: las pruebas existentes del panel y la operación pasan; la prueba del grafo de
importaciones de `operacion/` pasa.

### Pruebas primero

- [x] T061 [P] [US6] `apps/web/src/operacion/aislamiento-ui.test.ts` (FR-027): ningún archivo
  alcanzable desde `operacion/Operacion.tsx` importa de `panel/`, `publica/`, `caso/`, `opinion/` ni
  `propuesta/` (sí de `componentes/ui/` y `componentes/AltaTotp.tsx`)
- [x] T062 [P] [US6] Prueba en `apps/web/src/panel/` (FR-025): un texto con `[dato oculto]` se
  muestra con `ChipDatoOculto`
- [x] T063 [P] [US6] Prueba en `apps/web/src/panel/` (FR-025): `NavPildoras` del panel marca la
  sección actual con `aria-current="page"`
- [x] T064 [P] [US6] Prueba en `apps/web/src/panel/` (FR-026): el borrador muestra `Insignia` de IA,
  modelo y fecha, y no muestra «fuentes», «citas» ni «verificado»

### Implementación

- [x] T065 [US6] `apps/web/src/panel/Panel.tsx`: `NavPildoras` en lugar de `panel-nav`
- [x] T066 [US6] `panel/Fotos.tsx`, `Comentarios.tsx` y `Propuestas.tsx` (tarjetas de evidencia)
- [x] T067 [US6] `panel/Preguntas.tsx` y `Respuestas.tsx` (chips y borrador de IA)
- [x] T068 [US6] `panel/Obra.tsx` (`BotonCopiar` en el fragmento para insertar),
  `ConfiguracionPreguntas.tsx`, `Funcionarios.tsx` y `Auditoria.tsx`
- [x] T069 [US6] `panel/integracion/` (`CargasCsv`, `Claves`, `Envios`)
- [x] T070 [US6] `apps/web/src/configuracion/PantallaConfiguracion.tsx` (ajustes)
- [x] T071 [US6] `panel/entrar.css` con tokens; borrar clases `panel-*` sin uso
- [x] T072 [US6] `apps/web/src/operacion/` (`Operacion`, `Inicio`, `Municipalidades`, `Ficha`,
  `Operadores`, `ReinicioFactor`, `Auditoria`) con componentes base, sin cambios de datos ni rutas

### Polish y cierre

- [x] T073 [P] Trazabilidad: cada FR-001 a FR-030 y SC-001 a SC-007 aparece en una prueba o en una
  verificación anotada (FR-029 y FR-030 por revisión de documentos; SC-003 y SC-005 a mano).
  SC-003 se verificó a mano con una app autenticadora real (ver el build-log)
- [x] T074 [P] Seguridad: el diff no agrega archivos en `migrations/`, ni `SECURITY DEFINER`, ni
  `CREATE ROLE`, ni secretos (gitleaks); ninguna clave TOTP en pruebas fijas o documentos; la CSP
  de `vite.config.ts` y del servidor no cambió. gitleaks pasó en el CI del PR #48 (job Gitleaks, historial completo)
- [x] T075 [P] SC-004: comparar el JS del fragmento de entrada con el de `main` (009) y anotar el
  porcentaje en el build-log
- [x] T076 Entrada «2026-12-xx — Fases de la 010» en `docs/build-log.md` con decisiones, desvíos,
  choques C-1 a C-6, dependencias nuevas, licencias y filas del skill `aws-amplify`
- [x] T077 Gate final: `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`, `pnpm test:db`,
  `pnpm iconos:generar --check` y los generadores existentes. `test:db` y `pnpm test` completo pasaron en el job «Lint, tipos y pruebas» del CI del PR #48
- [ ] T078 Abrir el PR desde `010-experiencia-ui-prototipo` con los principios que toca (I, II, III,
  IV, IX, X, XIII) y los FR cubiertos; no unir ni desplegar

---

## Dependencies & Execution Order

- **Lote 1** no depende de nada; T001 y T002 pueden ir en el mismo commit que el resto del lote o
  aparte. Dentro del lote: T003 → T004 → T005 → T006; T007 → T008; T010 → T011–T014 → T015;
  T016 → T017 → T018.
- **Lote 2** depende de T015 y T017 (`BotonCopiar`). **Lote 3** depende de T015 y T017. Los lotes 2
  y 3 pueden ir en paralelo.
- **Lote 4** depende de los lotes 1 y 3 (`PaginaObra` ya con la franja).
- **Lote 5** depende de los lotes 1 y 2 (`AltaTotp` ya en `Entrar`).
- Dentro de cada lote, las pruebas marcadas «primero» se escriben y fallan antes de implementar.

## Parallel Example: Lote 3

```text
T031, T032, T033, T034, T035, T036, T037   # pruebas del servidor y del dominio
T043, T044, T045                            # pruebas del cliente
```

## Implementation Strategy

1. Lote 1 → checkpoint visual (icono, fuentes sin conexión).
2. Lote 2 y Lote 3 en paralelo → MVP de la 010 (alta con QR, inicio con obras, franja, guía).
3. Lote 4 → vistas públicas.
4. Lote 5 → panel, operación, cierre y PR.
