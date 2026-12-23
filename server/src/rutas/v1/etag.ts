/** `If-None-Match` de la petición contra un `ETag` entre comillas (acepta `W/` y listas). */
export function coincideEtag(cabecera: string | undefined, etag: string): boolean {
  if (!cabecera) return false;
  if (cabecera.trim() === '*') return true;
  return cabecera.split(',').some((x) => x.trim().replace(/^W\//, '') === etag);
}
