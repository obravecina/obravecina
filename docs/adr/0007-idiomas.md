# 0007. Idiomas: app bilingüe que sigue al navegador

- Estado: aceptada
- Fecha: 2026-12-14
- Reemplaza: la redacción anterior del principio IX (solo español, y luego español por defecto)

## Contexto

La app es bilingüe. Español e inglés tienen que estar completos, y el idioma sigue al
navegador: español si el navegador está en español, inglés en cualquier otro caso
(constitución 3.0.0, principio IX). Para que eso se cumpla con el tiempo, el código no puede
tener textos fijos y los dos catálogos no pueden desalinearse.

## Decisión

- **Librería:** i18next con react-i18next. Los catálogos van dentro del bundle
  (`initAsync: false`), sin pedirlos por red, para que la app funcione sin conexión y con datos
  móviles.
- **Catálogos:** `apps/web/src/i18n/es.ts` define las claves. `en.ts` se tipa con la misma forma
  (`Catalogo`), así que TypeScript falla si falta una clave. Una prueba exige además que las
  claves sean exactamente las mismas y que ningún texto esté vacío. Las claves de `t()` están
  tipadas.
- **Detección del idioma:** una función propia, `detectarIdioma()`, sin la dependencia
  `i18next-browser-languagedetector`. Orden de prioridad:
  1. `?lang=es` o `?lang=en` en la URL, para compartir enlaces en un idioma concreto;
  2. la elección hecha con el selector, guardada en `localStorage`;
  3. el idioma principal del navegador (`navigator.languages[0]`): español si es `es` en
     cualquier variante (`es-PE`, `es-MX`...), inglés en cualquier otro caso, incluido el
     navegador sin idioma declarado.
- **Selector ES/EN siempre visible** en la cabecera. Cada botón tiene `lang` y se anuncia con el
  nombre del idioma en ese idioma ("Español", "English"), y `aria-pressed` marca el activo.
  Los autónimos no pasan por el catálogo: no se traducen.
- **Al cambiar de idioma** se actualizan `<html lang>` (`es-PE` o `en`) y el título, se guarda
  la elección y se reemplaza `?lang=` en la URL con `history.replaceState`, para que recargar o
  compartir la página mantenga el idioma.
- **Lint:** la regla local `obravecina/sin-textos-fijos`, en `tools/eslint/`, está activa en
  `apps/web/src/**/*.tsx`. Reporta texto en JSX, cadenas entre llaves y atributos con texto
  (`alt`, `aria-label`, `title`, `placeholder`...), salvo atributos técnicos (`className`,
  `href`, `lang`...). Una prueba comprueba que la regla de verdad falla con textos fijos.

## Alternativas descartadas

- **`eslint-plugin-i18next`** (regla `no-literal-string`): con ESLint 10 no reporta nada, ni
  siquiera con su configuración por defecto. La regla propia tiene unas 90 líneas y no agrega
  una dependencia.
- **Un detector de idioma de terceros:** la regla es tan simple que no vale una dependencia.
- **Buscar en toda la lista de idiomas del navegador:** el principio IX habla del idioma del
  navegador, así que se mira solo el principal. Quien tenga `fr, es` verá inglés y puede pasar a
  español con el selector.

## Consecuencias

- Agregar un texto exige editar los dos catálogos; el CI falla si se olvida uno.
- Por ahora la regla cubre solo los componentes de `apps/web`. Los mensajes que la API muestre a
  personas (errores, correos, respuestas a vecinos) también deberán pasar por el catálogo cuando
  existan.
- El manifiesto de la PWA y el `<title>` inicial de `index.html` están en español. El título
  cambia al cargar la app; si hace falta, el manifiesto tendría que dividirse por idioma.
- Agregar un tercer idioma (por ejemplo, quechua) exige un catálogo, una entrada en `IDIOMAS` y
  una enmienda del principio IX.
