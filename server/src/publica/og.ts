import type { InstantaneaPublica } from '@obravecina/domain';

/**
 * Vista previa en redes de `/obras/{cui}` (007 FR-016, D-101): `og:*` y `twitter:card` armados con
 * la instantánea, con escape HTML. Sin texto fijo: el título es el nombre de la obra y la
 * descripción sale de la ficha oficial o, sin ella, de la municipalidad.
 */

export function escaparHtml(texto: string): string {
  return texto
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

/** Último cuadro de toda la obra (el de la fecha más reciente entre sus puntos), o `undefined`. */
function ultimoCuadro(inst: InstantaneaPublica): { clave: string } | undefined {
  let mejor: { clave: string; fecha: number } | undefined;
  for (const p of inst.puntos) {
    const c = p.cuadros[0];
    if (!c) continue;
    const fecha = Date.parse(c.capturadaEn);
    if (!mejor || fecha > mejor.fecha) mejor = { clave: c.clave, fecha };
  }
  return mejor;
}

/** Las etiquetas `<meta>` de la vista previa, una por línea. */
export function etiquetasOg(inst: InstantaneaPublica, origen: string): string {
  const meta = (atributo: 'property' | 'name', nombre: string, valor: string) =>
    `    <meta ${atributo}="${nombre}" content="${escaparHtml(valor)}" />`;
  const descripcion = inst.ficha?.queSeConstruye ?? inst.obra.municipalidad;
  const cuadro = ultimoCuadro(inst);
  const lineas = [
    meta('property', 'og:type', 'website'),
    meta('property', 'og:title', inst.obra.nombre),
    meta('property', 'og:description', descripcion),
  ];
  if (cuadro) {
    const base = origen.replace(/\/+$/, '');
    lineas.push(
      meta('property', 'og:image', `${base}/api/v1/publica/imagenes/${cuadro.clave}-1280.webp`),
    );
  }
  lineas.push(meta('name', 'twitter:card', cuadro ? 'summary_large_image' : 'summary'));
  return lineas.join('\n');
}

/** Inserta las etiquetas antes de `</head>`; si el HTML no tiene `</head>`, lo devuelve igual. */
export function conVistaPrevia(html: string, inst: InstantaneaPublica, origen: string): string {
  const cierre = html.indexOf('</head>');
  if (cierre === -1) return html;
  return `${html.slice(0, cierre)}${etiquetasOg(inst, origen)}\n  ${html.slice(cierre)}`;
}
