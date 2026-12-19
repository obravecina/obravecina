# Contrato: páginas públicas y marco insertable

Contrato de lo que ve el navegador: rutas, parámetros, cabeceras y presupuesto. Los datos vienen
de [publica.openapi.yaml](./publica.openapi.yaml). Decisiones en [research.md](../research.md)
D-99 a D-103.

## Página completa: `/obras/{cui}`

| Aspecto | Contrato |
|---|---|
| Entrada | SPA, pantalla con carga diferida; no carga el mapa, ONNX ni el panel |
| Idioma | principio IX: `?lang`, luego el selector, luego el navegador; selector ES/EN visible (FR-014) |
| Datos | `GET /api/v1/publica/obras/{cui}?lang=…`; cuadros de cada punto al abrir su time-lapse |
| HTML inicial | el servidor inserta `og:title`, `og:description`, `og:image` (ampliada del último cuadro, URL absoluta) y `twitter:card=summary_large_image`, con escape HTML (FR-016) |
| Cabeceras | las de la app (D-35): `frame-ancestors 'none'`, COOP, COEP; la página completa no se puede insertar |
| Bloques | ficha oficial con fecha (FR-006), ánimo y temas con base (FR-004), time-lapse por punto (FR-002), respuestas (FR-005), preguntas frecuentes, metas (FR-007) |
| Obra `terminada` | marca "Obra terminada", sin invitación a participar |
| Obra inexistente o `inactiva` | pantalla "No encontramos esta obra" (404 de la API) |
| Sin fotos en un punto | "Todavía no hay fotos de este punto" y enlace a `/p/{codigo}` |
| Datos viejos | si la API responde una instantánea con `generadaEn` vieja o desde `stale-if-error`, muestra la fecha (FR-011) |

## Reproductor del time-lapse (página y marco)

- Botones reproducir/pausar, anterior y siguiente, siempre visibles; flechas ← → con el foco en el
  reproductor; `aria-live="polite"` anuncia la fecha del cuadro al moverse a mano (FR-003, FR-015).
- `prefers-reduced-motion: reduce`: no arranca solo y muestra el último cuadro.
- Cada `<img>` lleva `alt` = "{punto}, {fecha}" desde el catálogo, `width`/`height` fijos y
  `decoding="async"`; el primero visible sin `lazy`, los demás `loading="lazy"`. Precarga de los
  dos cuadros siguientes al reproducir (FR-017).
- Imagen: `/api/v1/publica/imagenes/{clave}-480.webp`; al abrir a tamaño completo, `-1280.webp`.

## Marco insertable: `/insertar/obras/{cui}`

### Parámetros

| Parámetro | Valores | Si falta o es inválido |
|---|---|---|
| `lang` | `es`, `en` | regla del principio IX con `navigator.language` |
| `punto` | código público de 8 caracteres de un punto de esa obra | punto con la foto más reciente (Q5) |

### Código de inserción (una línea)

```html
<iframe src="https://{origen}/insertar/obras/{cui}?lang=es" title="{título del catálogo}" loading="lazy" sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox" referrerpolicy="no-referrer" style="width:100%;max-width:640px;aspect-ratio:3/4;border:0"></iframe>
```

- Sin `allow-same-origin`: origen opaco, sin cookies ni almacenamiento; ninguna página lee a la
  otra (US5, escenario 5).
- El panel (pantalla de la obra) muestra este código listo para copiar, con el `title` en el
  idioma elegido. Sin el panel, el formato queda documentado en `docs/`.

### Contenido

Nombre de la obra, selector de punto (`<select>` nativo), time-lapse del punto, ánimo y temas
(con la regla de 10), última respuesta y el enlace "Ver la obra completa"
(`target="_blank" rel="noopener"`, a `/obras/{cui}?lang=…`).

### Cabeceras de `/insertar/*`

```text
Content-Security-Policy: default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self';
  connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors *
Cross-Origin-Resource-Policy: cross-origin
Referrer-Policy: no-referrer
Cache-Control: public, max-age=<publica.actualizacion_max_min·60>   # 300 con 5 min
```

- Sin `X-Frame-Options`, sin COOP ni COEP, sin `Set-Cookie`.
- `connect-src 'self'` e `img-src 'self'` bastan aunque el origen del documento sea opaco: CSP
  compara con la URL del documento. Las rutas `/api/v1/publica/*` responden con CORS `*`.

### Presupuesto (SC-004)

| Medida | Límite | Prueba |
|---|---|---|
| HTML + JS + CSS del marco, sin comprimir | < 70 KB | `tests/build/insertar-peso.test.ts`, que construye el marco con `configInsertar()` (el mismo del build real) |
| JSON de `vistaPublica` del peor caso (30 puntos, 300 cuadros en el punto principal), sin comprimir | < 30 KB | misma prueba, sobre una instantánea sintética |
| Total antes de imágenes | < 100 KB (estricto) | suma de las dos |
| Pedidos a otros dominios | 0 | Playwright con `page.on('request')` en una página anfitriona de prueba |
| Cookies | 0 | Playwright: `context.cookies()` vacío y ninguna `Set-Cookie` |

La prueba de Playwright es de contrato (cabeceras, pedidos, cookies, aislamiento) y no forma parte
del backlog diferido de UI/UX E2E.
