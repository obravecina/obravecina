/**
 * Código de inserción de la página de una obra en otra web (007 US1 T034; contracts/insertar.md).
 * Una sola línea: el marco no lleva `allow-same-origin`, así que corre sin cookies ni
 * almacenamiento y ninguna de las dos páginas lee a la otra.
 */
export interface DatosInsercion {
  /** Origen de la app, p. ej. `https://obravecina.example`. */
  readonly origen: string;
  readonly cui: string;
  readonly lang: 'es' | 'en';
  /** `title` del iframe, en el idioma de la interfaz del panel. */
  readonly titulo: string;
}

function escaparAtributo(texto: string): string {
  return texto
    .replaceAll('&', '&amp;')
    .replaceAll('"', '&quot;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}

export function codigoInsercion({ origen, cui, lang, titulo }: DatosInsercion): string {
  const src = `${origen}/insertar/obras/${encodeURIComponent(cui)}?lang=${lang}`;
  return (
    `<iframe src="${escaparAtributo(src)}" title="${escaparAtributo(titulo)}" loading="lazy" ` +
    'sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox" ' +
    'referrerpolicy="no-referrer" ' +
    'style="width:100%;max-width:640px;aspect-ratio:3/4;border:0"></iframe>'
  );
}
