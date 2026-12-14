# 0007. Idiomas: español por defecto e inglés completo

- Estado: aceptada
- Fecha: 2026-12-14
- Reemplaza en parte: la versión 1.0.0 del principio IX de la constitución (solo español)

## Contexto

El alcance cambió: la app es bilingüe. El español sigue siendo el idioma por defecto, pero el
inglés debe estar completo, no a medias. Para que eso se cumpla con el tiempo, hace falta que el
código no pueda tener textos fijos y que los dos catálogos no puedan desalinearse.

## Decisión

- **Librería:** i18next con react-i18next. Los catálogos van dentro del bundle (`initAsync:
false`), sin pedirlos por red, para que la app funcione sin conexión y con datos móviles.
- **Catálogos:** `apps/web/src/i18n/es.ts` es la referencia. `en.ts` se tipa con la misma forma
  (`Catalogo`), así que TypeScript falla si falta una clave. Una prueba exige además que las
  claves sean exactamente las mismas y que ningún texto esté vacío. Las claves de `t()` están
  tipadas.
- **Detección:** función propia `detectarIdioma()`, sin la dependencia
  `i18next-browser-languagedetector`. Orden: la elección guardada en `localStorage`, luego el
  primer idioma del navegador que tengamos (`navigator.languages`), y si no, español.
- **Selector ES/EN siempre visible** en la cabecera. Cada botón tiene `lang` y se anuncia con el
  nombre del idioma en ese idioma ("Español", "English"), y `aria-pressed` marca el activo.
  Los autónimos no pasan por el catálogo: no se traducen.
- **Documento:** al cambiar de idioma se actualizan `<html lang>` (`es-PE` o `en`) y el título.
- **Lint:** regla local `obravecina/sin-textos-fijos` en `tools/eslint/`, activa en
  `apps/web/src/**/*.tsx`. Reporta texto en JSX, cadenas entre llaves y atributos con texto
  (`alt`, `aria-label`, `title`, `placeholder`...), salvo atributos técnicos (`className`,
  `href`, `lang`...). Una prueba comprueba que la regla de verdad detecta esos casos.

## Alternativas descartadas

- **`eslint-plugin-i18next`** (regla `no-literal-string`): con ESLint 10 no reporta nada, ni
  siquiera con su configuración por defecto. La regla propia tiene unas 90 líneas y no agrega
  una dependencia.
- **Un detector de idioma de terceros:** para una lógica de 10 líneas no vale la dependencia.

## Consecuencias

- Agregar un texto exige editar los dos catálogos; el CI falla si se olvida uno.
- Por ahora la regla cubre solo los componentes de `apps/web`. Los mensajes que la API muestre a
  personas (errores, correos, respuestas a vecinos) también deberán ir por catálogo cuando
  existan.
- El manifiesto de la PWA y el `<title>` inicial de `index.html` están en español. El título
  cambia al cargar la app; el manifiesto tendría que dividirse por idioma si hace falta.
- Agregar un tercer idioma (por ejemplo, quechua) es agregar un catálogo y una entrada en
  `IDIOMAS`.
