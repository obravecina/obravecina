# Contrato: componentes base (FR-009, FR-024 a FR-027)

Viven en `apps/web/src/componentes/ui/`, con su CSS en `apps/web/src/estilos/componentes.css`
(solo `var(--…)` de [tokens.md](./tokens.md)). Ningún componente trae textos propios: reciben
textos ya traducidos o claves del catálogo (principio IX). Cada uno tiene una prueba de Testing
Library con su rol accesible.

| Componente | Props principales | Semántica y accesibilidad |
|---|---|---|
| `Marca` | — | Icono `icono.svg` con `alt=""` + `<span>{t('app.nombre')}</span>`; enlace a `/` |
| `Cabecera` | `children` (navegación) | `<header>`; contiene `Marca`, la navegación y `SelectorIdioma` (siempre visible) |
| `Pie` | — | `<footer class="sobre-oscuro">`: enlaces a `/privacidad` y `/como-funciona`, licencia |
| `Tarjeta` | `titulo`, `nivel` (2–3), `href?`, `children` | `<article>` con encabezado; si hay `href`, todo el título es el enlace |
| `ChipCui` | `cui` | `<span>` mono; nombre accesible `t('ui.cui', { cui })` |
| `Insignia` | `tono`: `neutra` \| `oficial` \| `alerta` \| `ok` \| `ia`, `children` | Texto siempre visible (el color nunca es la única señal) |
| `BarraAvance` | `valor`, `max`, `etiqueta` | `role="progressbar"` con `aria-valuenow/min/max` y `aria-label` |
| `Aviso` | `tono`: `info` \| `error` \| `exito`, `vivo?` | `role="status"` (info/éxito) o `role="alert"` (error) solo si `vivo` |
| `Vacio` | `titulo`, `children`, `accion?` | Clase `.vacio`, borde punteado decorativo, texto que dice qué hacer |
| `NavPildoras` | `enlaces: {href, texto}[]`, `actual` | `<nav>` con lista de enlaces; el actual lleva `aria-current="page"`. No es `tablist`: cambia de ruta |
| `Boton` | `variante`: `primario` \| `secundario` \| `peligro`, `type` | `<button>`; `min-height: var(--alto-tactil)`; estado `disabled` con contraste AA |
| `BotonCopiar` | `valor`, `texto`, `textoCopiado`, `textoError` | Usa `navigator.clipboard.writeText`; anuncia en un `role="status"` propio |
| `ChipDatoOculto` | — | Reemplaza `[dato oculto]` / `[hidden]` dentro de un texto por un chip con `aria-label` `t('ui.datoOculto')` |
| `FranjaDemostracion` | — | `role="note"`, `sobre-oscuro`, texto `t('publica.demostracion.franja')` |

Reglas:

- Las clases actuales (`panel-*`, `publica-*`, `secundario`, `insignia`) se conservan mientras las
  pantallas migran; cada lote las reemplaza por los componentes y borra las que queden sin uso.
- Ningún componente de `componentes/ui/` importa de `panel/`, `publica/`, `caso/`, `opinion/` ni
  `propuesta/`: así `/operacion` puede usarlos sin arrastrar contenido ciudadano (FR-027). La
  prueba T061 lo verifica sobre el grafo de importaciones de `operacion/`.
- `ChipDatoOculto` reconoce solo los marcadores de `DATO_OCULTO_ES` y `DATO_OCULTO_EN` de
  `@obravecina/domain` (no hay `[DNI]` ni `[CELULAR]`).
