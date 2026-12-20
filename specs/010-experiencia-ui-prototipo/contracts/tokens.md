# Contrato: tokens de diseño (FR-001 a FR-005)

Un solo archivo, `apps/web/src/estilos/tokens.css`, define estas propiedades personalizadas en
`:root`. Los componentes usan solo `var(--…)`; una prueba (T012) falla si aparece un color
hexadecimal fuera de `tokens.css` en `apps/web/src/**/*.css` o en `style={…}` de `apps/web`.
Los nombres siguen el vocabulario del prototipo en español; la paleta es la final del prototipo
(tema claro). No hay tema oscuro en la 010.

## Colores

| Token | Valor | Uso |
|---|---|---|
| `--marino` | `#0B2A5B` | Marca: fondo de cabecera, botón primario, icono |
| `--noche` | `#0B1F45` | Texto principal (`--tinta-texto` apunta aquí) |
| `--real` | `#123A7A` | Enlaces, foco sobre fondos claros, acento interactivo |
| `--profundo` | `#071A3A` | Pie, franja de demostración, `theme_color` |
| `--cielo` | `#8FB3E8` | Barras de avance (parte restante), acentos sobre fondos oscuros |
| `--azgris` | `#4A5B7A` | Texto secundario y **bordes de controles** (3:1 o más) |
| `--niebla` | `#B9C6DE` | Texto secundario sobre fondos oscuros; separadores decorativos |
| `--dorado` | `#D4A437` | Acento de marca y foco **solo sobre fondos oscuros** |
| `--tinta` | `#8A6410` | Texto dorado sobre fondos claros (insignia «oficial») |
| `--fondo` | `#F5F7FB` | Fondo de página, `background_color` |
| `--s1` | `#FFFFFF` | Superficie de tarjetas |
| `--s2` | `#EEF3FA` | Superficie suave (chips, filas alternas) |
| `--s3` | `#E6ECF5` | Superficie hundida (campos de solo lectura, bloque de clave) |
| `--linea` | `#D9E1EE` | Separadores decorativos (no bordes de controles) |
| `--trazo` | `#CBD5E1` | Bordes punteados decorativos (estado vacío) |
| `--coral` | `#B3261E` | Error, urgencia, emergencia |

`#FDF8EC` y los colores del tema oscuro del prototipo no entran.

### Pares permitidos (contraste medido, WCAG 2.2)

| Texto / elemento | Fondo | Razón | Uso permitido |
|---|---|---|---|
| `--noche` | `--fondo` / `--s1` | 15,1 / 16,2 | Texto normal |
| `--azgris` | `--fondo` / `--s1` / `--s2` / `--s3` | 6,4 / 6,8 / 6,1 / 5,8 | Texto secundario, bordes de campos |
| `--real` | `--s1` / `--fondo` / `--s2` | 11,0 / 10,2 / 9,9 | Enlaces, foco en claro |
| `#FFF` | `--marino` / `--real` / `--profundo` | 14,0 / 11,0 / 17,2 | Texto en botones y cabecera |
| `--tinta` | `--s1` / `--fondo` | 5,4 / 5,0 | Texto dorado en claro |
| `--dorado` | `--profundo` / `--marino` | 7,5 / 6,1 | Texto y foco en oscuro |
| `--noche` | `--dorado` | 7,1 | Texto sobre insignia dorada |
| `--cielo` / `--niebla` | `--profundo` | 8,0 / 10,0 | Texto en pie y franja |
| `--coral` | `--s1` / `--fondo` | 6,5 / 6,1 | Errores |

Prohibidos (fallan AA): `--dorado` sobre claros (2,3), `--linea`, `--trazo` y `--niebla` como
texto o borde de control sobre claros (1,3 a 1,7). La prueba T013 recorre esta tabla con la
fórmula de luminancia relativa y falla si un par permitido baja del mínimo.

## Foco (FR-003)

```css
:focus-visible { outline: 2px solid var(--foco, var(--real)); outline-offset: 2px; }
.sobre-oscuro { --foco: var(--dorado); }
@media (forced-colors: active) { :focus-visible { outline-color: Highlight; } }
```

## Radios, espacios y letra

| Token | Valor |
|---|---|
| `--radio-s` / `--radio-m` / `--radio-l` / `--radio-xl` / `--radio-pildora` | `6px` / `8px` / `12px` / `16px` / `999px` |
| `--esp-1` … `--esp-8` | `4px`, `6px`, `8px`, `12px`, `16px`, `24px`, `32px`, `48px` |
| `--letra-titulo` | `'Space Grotesk Variable', system-ui, sans-serif` |
| `--letra-texto` | `'Inter Variable', system-ui, sans-serif` |
| `--letra-mono` | `'Noto Sans Mono Variable', ui-monospace, Menlo, monospace` |
| `--tam-xs` … `--tam-2xl` | `0.8125rem`, `0.875rem`, `1rem`, `1.125rem`, `1.375rem`, `1.75rem` |
| `--alto-tactil` | `44px` (mínimo de botones, enlaces de navegación y campos) |
| `--sombra-1` | `0 1px 2px rgb(11 31 69 / 0.08)` |
| `--ancho-max` | `72rem` |

El texto base es `1rem` (16 px); nunca menos de `--tam-xs` para texto informativo. Los tamaños
usan `rem` para respetar el zoom del navegador (200% sin cortes).

## Puntos de quiebre

CSS no admite variables en `@media`, así que los valores son fijos y se documentan aquí:
`600px` (teléfono → teléfono grande), `900px` (tablet: dos columnas), `1250px` (escritorio:
tres columnas). Diseño desde 320 px hacia arriba (mobile-first, `min-width`).

## Movimiento (FR-004)

```css
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after { animation: none !important; transition: none !important;
    scroll-behavior: auto !important; }
}
```

## Tipografías (FR-005)

- Paquetes `@fontsource-variable/space-grotesk`, `@fontsource-variable/inter` y
  `@fontsource-variable/noto-sans-mono` (SIL OFL 1.1), importando **solo el subconjunto latino**
  (`…/files/*-latin-wght-normal.woff2` vía su CSS de subconjunto).
- `font-display: swap`. Vite les pone hash y el precaché de la PWA (`globPatterns` ya incluye
  `woff2`) las guarda para usar sin conexión.
- La CSP actual (`default-src 'self'`) ya las permite; **no** se agrega `fonts.googleapis.com`
  ni `fonts.gstatic.com`. La prueba T014 falla si algún archivo de `apps/web` nombra esos dominios.
