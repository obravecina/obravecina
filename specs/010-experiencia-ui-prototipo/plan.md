# Implementation Plan: Experiencia de UI alineada con el prototipo

**Branch**: `010-experiencia-ui-prototipo` | **Date**: 2026-12-20 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/010-experiencia-ui-prototipo/spec.md`. Referencias
de diseño entregadas por Marco fuera del repositorio: el prototipo HTML (tokens y layout) y el kit
de iconos. Ninguno de los dos se copia entero al repositorio.

## Summary

La 010 da a ObraVecina una identidad visual coherente y accesible, y cierra tres huecos de
experiencia que dejó la 009: el alta del doble factor sin QR, un inicio sin obras y la falta de una
explicación pública. Todo es del lado del cliente salvo dos lecturas públicas nuevas, sin
migraciones:

- **Sistema de diseño** (`tokens.css`, tipografías autoalojadas, iconos de la PWA, componentes
  base) aplicado por lotes a las vistas públicas, al panel y a la operación, sin cambiar
  comportamiento.
- **`AltaTotp`** compartido por `/panel/entrar` y `/operacion/entrar`: QR armado en el navegador
  con `uqr` en un fragmento aparte, clave agrupada y botón Copiar.
- **Inicio con obras** (`GET /api/v1/publica/obras`), **franja de demostración**
  (`obra.demostracion`) y **guía `/como-funciona`**.

Las decisiones están en «Decisiones» (este plan reemplaza `research.md` y `data-model.md`, que la
010 no necesita: no hay modelo de datos nuevo).

## Technical Context

**Language/Version**: TypeScript ~6.0 estricto (catálogo de pnpm), Node 24 en el servidor.

**Primary Dependencies**: React 19, Vite 8, vite-plugin-pwa 2 (injectManifest), i18next 27, Hono
(servidor). **Nuevas** (ver «Dependencias nuevas propuestas»): `uqr`,
`@fontsource-variable/space-grotesk`, `@fontsource-variable/inter`,
`@fontsource-variable/noto-sans-mono`. `sharp` ya está en la raíz (devDependency) y se usa solo
para generar iconos en local.

**Storage**: Sin cambios. Se lee `instantaneas_publicas` (007) y `municipalidades.es_demostracion`
(001); ambas legibles por `anon` con las políticas actuales.

**Testing**: Vitest + Testing Library + happy-dom (web), Vitest con `crearApp` (rutas), contrato
de adaptadores (memoria, PostgREST, Data API), `a11y.test.tsx` con axe-core (ya existe). Sin E2E
de UI nuevos.

**Target Platform**: PWA en Android de gama media con datos móviles (principio IX); escritorio
para el panel y la operación.

**Project Type**: Web (monorepo pnpm: `apps/web`, `server`, `packages/*`).

**Performance Goals**: Inicio ≤ +15% de JS frente a la 009 sin contar fuentes (SC-004); fuentes
latinas ≤ 150 KB en total; QR fuera del fragmento inicial.

**Constraints**: Sin pedidos a otros dominios (SC-001); CSP actual sin cambios; sin migraciones;
sin textos fijos; `/operacion` sin contenido ciudadano.

**Scale/Scope**: 50 archivos `.tsx` de pantalla en `apps/web/src` a re-estilizar en 5 lotes; 1
ruta de servidor nueva y 1 campo aditivo.

## Constitution Check

| Principio | Cómo lo cumple la 010 | Estado |
|---|---|---|
| I. Privacidad | Fuentes e iconos del propio origen; QR en el navegador; la clave TOTP no se guarda ni se envía; `no-store` probado en las dos `202` | ✅ |
| II. Vecinos sin cuenta / doble factor | El alta con QR facilita el factor obligatorio; la franja hace explícita la municipalidad de demostración; no se toca la excepción de demostración | ✅ |
| III. Seguridad verificable | Lista leída con RLS de `anon` (solo `activa`/`terminada`, sin columnas de control); sin `SECURITY DEFINER` ni `CREATE ROLE`; sin migraciones | ✅ |
| IV. La IA ayuda | El borrador se etiqueta como IA y no promete citas ni verificación inexistentes (FR-026) | ✅ |
| V. Sentimiento sobre la obra | Sin cambios; la guía explica 1 opinión/semana y el umbral con valores del catálogo | ✅ |
| VI. Abierto y portable | Sin SDK de nube fuera de `adapters-*`; el puerto `RepositorioPaginaPublica.listar` se implementa en los tres adaptadores | ✅ |
| VII. Costo | Sin servicios nuevos; la lista usa la caché pública de la 007 | ✅ |
| VIII. Pruebas primero | Permisos (lista con RLS, aislamiento de operación) y `no-store` con pruebas escritas antes; cada FR-### con prueba con su ID | ✅ |
| IX. Bilingüe y accesible | Todo en es/en; tokens con contraste medido; foco visible; movimiento reducido; 44 px táctiles | ✅ |
| X. Solo datos de demostración | Sin nombres de lugares reales, sin sellos, sin textos del prototipo; glosario sin entidades reales; nada de fondos | ✅ |
| XI. Amplify | Sin migraciones; el adaptador de la Data API se escribe consultando el skill `aws-amplify` (fila en el build-log) | ✅ |
| XII. Agentes con límites | Solo PR; nada se despliega | ✅ |
| XIII. Configurable | Cifras de la guía desde `numeroVigente`; el tamaño de página 12 es valor de contrato como `POR_PAGINA` de la 009 (justificado abajo) | ✅ con nota |

## Decisiones

- **D-150 · Lista en `/api/v1/publica/obras`, no en `/api/v1/obras`.** `/v1/obras/*` es la API de
  integración de la 008: su documento `server/src/contrato/openapi.v1.json` se publica y
  `contrato.test.ts` compara sus rutas; ahí la lectura sin clave tiene límites por origen
  (`api.limite_sin_clave_por_min`) y contenido igual con o sin clave (008 FR-007). La familia
  `publica` de la 007 ya cumple lo que pide el inicio: solo instantáneas, sin cookies, caché
  pública y CORS abierto. Alternativa descartada: agregar `GET /v1/obras` al contrato de la 008
  (cambia un contrato publicado y mezcla dos públicos distintos).
- **D-151 · `demostracion` vive en la instantánea.** `entradaInstantanea` lee también
  `municipalidades.es_demostracion` (ya en la misma consulta que `nombre`), `armarInstantanea` lo
  copia a `obra.demostracion` y `vistaPublica` devuelve `?? false`. La marca es inmutable
  (principio II, disparador `proteger_marca_demostracion`), así que nunca queda desfasada salvo en
  instantáneas anteriores a la 010, que la tarea programada regenera por edad
  (`porRegenerar`). El esquema de `datos` sigue en 1: el campo es opcional y aditivo. El marco
  insertable (007 US5) y la API de la 008 no lo muestran (T037 lo fija).
- **D-152 · Paginación por cursor de CUI, 12 por página.** Orden `cui` ascendente, `desde`
  exclusivo, `limit 13` para saber si hay `siguiente`. 12 es un valor del contrato, como
  `POR_PAGINA = 50` de `operacion.ts` (009): una clave de catálogo nueva exigiría una migración
  de `parametros_defecto`, fuera del alcance. Si Marco prefiere el parámetro, se agrega en una
  especificación con migración.
- **D-153 · Lista desde la instantánea, no desde `obras`.** Así la ruta no lee ninguna tabla que
  la 007 no lea ya, y `puntos`/`ultimaFotoEn` salen de datos ya públicos. `listar` selecciona
  `cui, datos, generada_en` (nunca `sucia`) y arma `ObraEnLista` en el dominio
  (`obraEnLista(inst)` en `pagina-publica.ts`).
- **D-154 · QR con `uqr`, dibujado en React.** `uqr` (MIT, 0 dependencias, ESM, tipos propios)
  expone `encode()` con la matriz; se dibuja un `<path>` SVG en React, sin `innerHTML`, así que la
  CSP no cambia. Se importa con `import()` dentro de `AltaTotp`, porque `Panel` entra en el
  fragmento inicial (`App.tsx` lo importa directo). Alternativa: `qrcode-generator` (MIT), sin
  tipos ESM y con salida en cadena HTML; se descarta.
- **D-155 · Tipografías con Fontsource, solo latín.** Paquetes `@fontsource-variable/*` (OFL 1.1),
  importando el CSS del subconjunto latino para que el precaché no guarde cirílico, griego ni
  vietnamita. Español e inglés caben en latín (U+0000–00FF y signos). Alternativa: copiar los
  `woff2` al repositorio con su `OFL.txt` (sin dependencias, pero sin actualizaciones ni
  procedencia verificable por la revisión de dependencias).
- **D-156 · Iconos generados en local y versionados.** `tools/iconos/generar.ts` (nuevo, con
  `sharp` de la raíz) produce desde `apps/web/public/icono.svg`: `icono-192.png`,
  `icono-maskable-512.png` (fondo `--marino` a sangre, glifo al 80% dentro de la zona segura),
  `apple-touch-icon.png` (180 × 180, opaco sobre `--marino`) y `favicon.ico` (contenedor ICO con
  PNG de 32 y 16 px, escrito a mano: cabecera de 6 bytes + entradas de 16 bytes; `sharp` no
  escribe ICO). `pnpm iconos:generar --check` corre en el CI como los demás generadores.
  `icono-512.png` es la copia del kit.
- **D-157 · `[dato oculto]` como chip.** El filtro (006 FR-013) guarda un marcador sin tipo
  (`DATO_OCULTO_ES`/`_EN`). Mostrar `[DNI]`/`[CELULAR]` exigiría cambiar el filtro y los datos ya
  guardados; queda fuera.
- **D-158 · Borrador de IA sin evidencia.** `vistaBorrador` devuelve `id, texto, idioma,
  fueraDeTema, idiomaNoSoportado, modelo, creadoEn`. `fuentes` (`ficha`, `pf:<id>`) se guarda pero
  no se expone, y `validarBorrador` solo comprueba teléfonos y enlaces oficiales: no hay
  verificador de cifras. La 010 no agrega campos.
- **D-159 · Navegación en píldoras con enlaces, no `tablist`.** Las «pestañas» del panel cambian
  de ruta; ARIA `tab` es para paneles en la misma página. Se usa `<nav>` + `aria-current="page"`.
- **D-160 · Bordes de controles en `--azgris`.** `#CBD5E1` y `#D9E1EE` sobre blanco dan 1,3–1,5:1
  y no cumplen 3:1 para componentes de interfaz (WCAG 1.4.11); quedan como decorativos. `#D4A437`
  sobre blanco da 2,3:1: solo se usa sobre fondos oscuros; en claro, el dorado de texto es
  `#8A6410` (5,4:1).

## Frontera de núcleo abierto

La 010 solo agrega al núcleo público; las extensiones externas (conectores, analítica avanzada y
operación comercial) se integran por la API, el CSV y los webhooks de la 008 y por los puertos de
`packages/adapters-*`, sin bifurcar el núcleo. Ver «Frontera de núcleo abierto (Open Core) y
extensiones externas» en [spec.md](./spec.md).

## Choques con los contratos de 001–009

| # | Pedido | Contrato existente | Resolución en la 010 |
|---|---|---|---|
| C-1 | `GET /v1/obras` | 008: `/v1/obras/*` es la API de integración con OpenAPI publicado y comparado en `contrato.test.ts` | `GET /v1/publica/obras` (D-150) |
| C-2 | `demostracion` en «`GET /obras/:cui`» | No existe `GET /v1/obras/{cui}` público; la página pública es `GET /v1/publica/obras/{cui}` (007) | Se agrega en `obra` de la 007 (D-151); la 008 no cambia |
| C-3 | Chips `[DNI]` / `[CELULAR]` | 006 FR-013: marcador único `[dato oculto]` / `[hidden]` | Chip del marcador único (D-157) |
| C-4 | «Evidencia/citas del borrador» | 006: la respuesta del borrador no trae `fuentes` ni citas | Solo etiqueta IA + modelo + fecha (D-158) |
| C-5 | Lista «paginada» sin migraciones | Principio XIII: números en el catálogo; una clave nueva pide migración | Valor de contrato, como `POR_PAGINA` de la 009 (D-152) |
| C-6 | `no-store` en las `202` | Ya existe por middleware en `panel.ts` y `operacion.ts`; solo `panel` tiene prueba | Prueba nueva en `operacion` y para `paso: 'codigo'`; sin cambio de código salvo que falle |

Ninguno exige cambiar un contrato existente; C-2 es un campo aditivo en la 007.

## Dependencias nuevas propuestas

| Paquete | Dónde | Licencia | Para qué | Peso aprox. |
|---|---|---|---|---|
| `uqr` | `apps/web` (dependencies) | MIT, 0 deps | QR en el alta (fragmento diferido) | ~10 KB min |
| `@fontsource-variable/space-grotesk` | `apps/web` | OFL-1.1 | Títulos | ~25 KB (latín) |
| `@fontsource-variable/inter` | `apps/web` | OFL-1.1 | Texto | ~50 KB (latín) |
| `@fontsource-variable/noto-sans-mono` | `apps/web` | OFL-1.1 | CUI, claves, código | ~35 KB (latín) |

- La revisión de dependencias del CI solo niega licencias copyleft fuertes: OFL y MIT pasan.
- Ninguno tiene scripts de instalación: no hace falta tocar `allowBuilds`.
- Se instalan en el Lote 1 (fuentes) y en el Lote 2 (`uqr`), no antes.

## Licencias y atribución (FR-030)

- **Icono** (`icono.svg`, `icono-fondo-oscuro.svg`, `icono-512.png` y los derivados): obra del
  proyecto, Apache-2.0 como el repositorio. Del kit se copian **únicamente esos 3 archivos, que no
  tienen texto** (T003); la licencia se registra en el build-log y el README (T009).
- **Nombre del producto**: «ObraVecina» nunca va dentro de una imagen; se muestra como texto vivo
  del catálogo, `t('app.nombre')`, junto al icono (componente `Marca`, FR-006), así cambia con el
  idioma y lo leen los lectores de pantalla.
- **Tipografías**: SIL Open Font License 1.1 (Space Grotesk: Florian Karsten; Inter: Rasmus
  Andersson; Noto Sans Mono: Google). La licencia viaja en cada paquete; el pie de la app y el
  README listan las tres con su licencia.
- **Del kit no se copian**: logotipos horizontales, la versión de una tinta y los PNG/SVG con
  texto. **Del prototipo no se copia** código, textos, nombres de lugar ni sellos; solo valores de
  tokens y la disposición general.

## Project Structure

### Documentation (this feature)

```text
specs/010-experiencia-ui-prototipo/
├── spec.md
├── plan.md                  # este archivo (incluye decisiones; sin research.md ni data-model.md)
├── tasks.md
├── checklists/requirements.md
└── contracts/
    ├── tokens.md
    ├── componentes.md
    ├── alta-totp.md
    ├── publica.openapi.yaml # delta sobre la 007
    └── pantallas.md
```

### Source Code (repository root)

```text
apps/web/
├── index.html                       # favicon, apple-touch-icon, theme-color
├── vite.config.ts                   # manifest: icons, theme_color, background_color
├── public/
│   ├── icono.svg · icono-fondo-oscuro.svg · icono-512.png      # copiados del kit
│   └── icono-192.png · icono-maskable-512.png · apple-touch-icon.png · favicon.ico  # generados
└── src/
    ├── estilos/tokens.css · base.css · componentes.css · fuentes.ts   # nuevos
    ├── componentes/ui/*.tsx                                          # nuevos (componentes.md)
    ├── componentes/AltaTotp.tsx                                      # nuevo
    ├── inicio/Inicio.tsx · inicio/lista-obras.ts                     # nuevos
    ├── como/ComoFunciona.tsx                                         # nuevo
    ├── App.tsx · main.tsx                                            # rutas y estilos globales
    ├── panel/Entrar.tsx · operacion/Entrar.tsx                      # usan AltaTotp
    ├── publica/PaginaObra.tsx                                        # franja
    └── i18n/es.ts · en.ts                                            # claves nuevas
server/src/rutas/v1/publica.ts                                        # GET /obras (lista)
server/src/rutas/v1/operacion.primer-ingreso.test.ts                  # no-store
packages/domain/src/pagina-publica.ts                                 # demostracion, obraEnLista
packages/ports/src/index.ts                                           # RepositorioPaginaPublica.listar
packages/adapters-{local,aws}/src/…                                   # listar + es_demostracion
tools/iconos/generar.ts                                               # nuevo
docs/build-log.md · specs/009-…/checklists/verificaciones.md          # limpieza 009
```

**Structure Decision**: Se mantiene el monorepo. Los estilos globales se importan una vez en
`main.tsx`; `panel/entrar.css` y `mapa/mapa.css` pasan a usar tokens y luego se funden en
`componentes.css` o quedan locales si son propios de esa pantalla.

## Lotes de implementación

| Lote | Contenido | Tareas | Depende de |
|---|---|---|---|
| 1 | Limpieza 009 + tokens, base, fuentes, iconos, manifest, `Marca`/`Cabecera`/`Pie` | T001–T019 | — |
| 2 | `AltaTotp` + `no-store` | T020–T030 | Lote 1 (tokens y `BotonCopiar`) |
| 3 | Lista y `demostracion` en servidor + `/` + franja en `/obras/:cui` + `/como-funciona` | T031–T050 | Lote 1 |
| 4 | Estilos de las vistas públicas restantes | T051–T060 | Lotes 1 y 3 |
| 5 | Estilos de `/panel/*` y `/operacion/*` + Polish y gate | T061–T078 | Lotes 1 y 2 |

Cada lote termina con `pnpm lint`, `pnpm typecheck` y `pnpm test` en verde y un commit propio;
los lotes 2 y 3 pueden ir en paralelo.

## Complexity Tracking

| Desvío | Por qué hace falta | Alternativa más simple descartada porque |
|---|---|---|
| Tamaño de página fijo (12) fuera del catálogo | Sin migraciones en la 010 | Clave nueva en el catálogo exige migración de `parametros_defecto` |
| Escritor de ICO propio en `tools/iconos` | `sharp` no escribe ICO | Una dependencia más solo para un favicon |
