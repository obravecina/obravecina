/** El enlace de la sección actual: el de ruta más larga que prefija la ruta (las obras caen en `/panel`). */
export function seccionActual(ruta: string, enlaces: readonly { href: string }[]): string {
  const normal = ruta.replace(/\/+$/, '') || '/panel';
  let mejor = '';
  for (const { href } of enlaces) {
    if ((normal === href || normal.startsWith(`${href}/`)) && href.length > mejor.length) {
      mejor = href;
    }
  }
  return mejor;
}
