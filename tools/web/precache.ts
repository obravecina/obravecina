/**
 * Verifica el precaché del service worker (011): el mapa real (`.pmtiles`) y sus glyphs (`.pbf`) se
 * bajan solo si la persona lo pide, nunca con la instalación de la PWA. `uqr` sí va en el precaché
 * y `.vite/manifest.json` no.
 */

/** URLs del manifiesto de precaché que `injectManifest` deja dentro de `sw.js`. */
export function urlsDePrecache(sw: string): string[] {
  return [...sw.matchAll(/"url"\s*:\s*"([^"]+)"/g)].map((m) => m[1] as string);
}

export function verificarPrecache(sw: string, archivoUqr?: string): string[] {
  const urls = urlsDePrecache(sw);
  const problemas: string[] = [];
  if (urls.length === 0) problemas.push('el precaché está vacío o cambió su formato');
  for (const url of urls) {
    if (/\.(pmtiles|pbf)$/i.test(url) || /(^|\/)mapas\//.test(url))
      problemas.push(`el precaché trae un archivo del mapa: ${url}`);
    if (/(^|\/)\.vite\//.test(url) || /(^|\/)manifest\.json$/.test(url))
      problemas.push(`el precaché trae el manifiesto de Vite: ${url}`);
  }
  if (archivoUqr !== undefined && !urls.includes(archivoUqr))
    problemas.push(`uqr (${archivoUqr}) no está en el precaché`);
  return problemas;
}
