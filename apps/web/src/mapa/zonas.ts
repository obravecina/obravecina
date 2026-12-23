import { validarBbox, validarBytesMapa, validarRutaMapa, type BboxZona } from '@obravecina/domain';

export interface ZonaMapa {
  municipalidadId: string;
  nombre: string;
  bbox: BboxZona;
  version: number;
  bytes: number;
  pmtilesUrl: string;
}
export function leerZonas(json: unknown): ZonaMapa[] {
  if (!Array.isArray(json)) return [];
  return json.filter(
    (z): z is ZonaMapa =>
      z !== null &&
      typeof z === 'object' &&
      typeof z.municipalidadId === 'string' &&
      /^[\w-]+$/.test(z.municipalidadId) &&
      typeof z.nombre === 'string' &&
      validarBbox(z.bbox) &&
      validarBytesMapa(z.version) &&
      validarBytesMapa(z.bytes) &&
      validarRutaMapa(z.pmtilesUrl),
  );
}
export function claveZona(id: string, version: number) {
  return 'zona-' + id + '-v' + version;
}
