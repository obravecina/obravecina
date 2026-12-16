/**
 * Rectángulo del mapa de puntos (001 historia 3; contracts/captura.openapi.yaml).
 * El tope de 500 es el `maxItems` del contrato, no un parámetro de municipalidad.
 */

export const MAPA_PUNTOS_MAX = 500;

export interface BboxMapa {
  readonly oeste: number;
  readonly sur: number;
  readonly este: number;
  readonly norte: number;
}

const PATRON_BBOX = /^-?\d+(\.\d+)?(,-?\d+(\.\d+)?){3}$/;

/** Lee `oeste,sur,este,norte`. `undefined` si el texto no es un rectángulo válido. */
export function leerBbox(valor: string | undefined): BboxMapa | undefined {
  if (!valor || !PATRON_BBOX.test(valor)) return undefined;
  const partes = valor.split(',').map(Number);
  const oeste = partes[0];
  const sur = partes[1];
  const este = partes[2];
  const norte = partes[3];
  if (
    oeste === undefined ||
    sur === undefined ||
    este === undefined ||
    norte === undefined ||
    ![oeste, sur, este, norte].every(Number.isFinite)
  ) {
    return undefined;
  }
  if (oeste < -180 || este > 180 || sur < -90 || norte > 90) return undefined;
  if (oeste > este || sur > norte) return undefined;
  return { oeste, sur, este, norte };
}

/** El punto cae dentro del rectángulo, bordes incluidos. */
export function puntoEnBbox(
  punto: { readonly lat: number; readonly lng: number },
  bbox: BboxMapa,
): boolean {
  return (
    punto.lng >= bbox.oeste &&
    punto.lng <= bbox.este &&
    punto.lat >= bbox.sur &&
    punto.lat <= bbox.norte
  );
}
