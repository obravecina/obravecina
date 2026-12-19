import { esTokenDispositivo, MAX_BYTES_FOTO } from '@obravecina/domain';
import type { ModoGuia, TipoFoto } from '@obravecina/ports';

/**
 * Validación de los pedidos de /api/v1/capturas según contracts/captura.openapi.yaml. Es a mano y
 * estricta (sin campos de más), para no sumar una dependencia al servidor. Nunca devuelve ni
 * anota el valor que falló: solo `undefined`.
 */

/** Alfabeto de data-model.md `puntos_foto.codigo`: sin 0, 1, I, L, O ni U. */
const PATRON_CODIGO = /^[23456789ABCDEFGHJKMNPQRSTVWXYZ]{8}$/;
const PATRON_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PATRON_FECHA_HORA = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/;
const MODOS: readonly ModoGuia[] = ['completa', 'solo_silueta', 'sin_silueta', 'manual'];
const TIPOS: readonly TipoFoto[] = ['image/webp', 'image/jpeg'];
const PRECISION_MAX_M = 5000;

export const esCodigoPunto = (valor: unknown): valor is string =>
  typeof valor === 'string' && PATRON_CODIGO.test(valor);

export const esUuid = (valor: string): boolean => PATRON_UUID.test(valor);

type Objeto = Record<string, unknown>;

function esObjeto(valor: unknown): valor is Objeto {
  return typeof valor === 'object' && valor !== null && !Array.isArray(valor);
}

/** Solo las claves permitidas y todas las obligatorias. */
function tieneClaves(
  o: Objeto,
  obligatorias: readonly string[],
  opcionales: readonly string[] = [],
) {
  const permitidas = new Set([...obligatorias, ...opcionales]);
  return Object.keys(o).every((k) => permitidas.has(k)) && obligatorias.every((k) => k in o);
}

const enRango = (v: unknown, min: number, max: number): v is number =>
  typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;

const esBooleanoOpcional = (v: unknown) => v === undefined || typeof v === 'boolean';

export interface PedidoDisponibilidad {
  readonly puntoCodigo: string;
  readonly tokenDispositivo: string;
}

export function leerDisponibilidad(cuerpo: unknown): PedidoDisponibilidad | undefined {
  if (!esObjeto(cuerpo) || !tieneClaves(cuerpo, ['puntoCodigo', 'tokenDispositivo'])) return;
  const { puntoCodigo, tokenDispositivo } = cuerpo;
  if (!esCodigoPunto(puntoCodigo)) return;
  if (typeof tokenDispositivo !== 'string' || !esTokenDispositivo(tokenDispositivo)) return;
  return { puntoCodigo, tokenDispositivo };
}

export function leerConfirmacion(cuerpo: unknown): { tokenDispositivo: string } | undefined {
  if (!esObjeto(cuerpo) || !tieneClaves(cuerpo, ['tokenDispositivo'])) return;
  const { tokenDispositivo } = cuerpo;
  if (typeof tokenDispositivo !== 'string' || !esTokenDispositivo(tokenDispositivo)) return;
  return { tokenDispositivo };
}

export interface PedidoCaptura {
  readonly puntoCodigo: string;
  readonly tokenDispositivo: string;
  readonly ubicacion: { readonly lat: number; readonly lng: number; readonly precisionM: number };
  readonly capturadaEn: Date;
  readonly modoGuia: ModoGuia;
  readonly capturaManual: boolean;
  readonly desdeCola: boolean;
  readonly tipoMime: TipoFoto;
  readonly bytes: number;
  readonly zonasAuto?: number;
  readonly zonasVecino?: number;
  readonly versionDetectoresTel?: string;
  readonly placasBajoMeta?: boolean;
}

/** `PedidoCaptura` del contrato. */
export function leerPedidoCaptura(cuerpo: unknown): PedidoCaptura | undefined {
  const obligatorias = [
    'puntoCodigo',
    'tokenDispositivo',
    'ubicacion',
    'capturadaEn',
    'modoGuia',
    'tipoMime',
    'bytes',
  ];
  if (
    !esObjeto(cuerpo) ||
    !tieneClaves(cuerpo, obligatorias, [
      'capturaManual',
      'desdeCola',
      'zonasAuto',
      'zonasVecino',
      'versionDetectoresTel',
      'placasBajoMeta',
    ])
  ) {
    return;
  }
  const c = cuerpo;
  const u = c['ubicacion'];
  if (!esObjeto(u) || !tieneClaves(u, ['lat', 'lng', 'precisionM'])) return;
  if (!enRango(u['lat'], -90, 90) || !enRango(u['lng'], -180, 180)) return;
  if (!enRango(u['precisionM'], 0, PRECISION_MAX_M)) return;

  const { puntoCodigo, tokenDispositivo, capturadaEn, modoGuia, tipoMime, bytes } = c;
  if (!esCodigoPunto(puntoCodigo)) return;
  if (typeof tokenDispositivo !== 'string' || !esTokenDispositivo(tokenDispositivo)) return;
  if (typeof capturadaEn !== 'string' || !PATRON_FECHA_HORA.test(capturadaEn)) return;
  const fecha = new Date(capturadaEn);
  if (Number.isNaN(fecha.getTime())) return;
  if (!MODOS.includes(modoGuia as ModoGuia)) return;
  if (!TIPOS.includes(tipoMime as TipoFoto)) return;
  if (!Number.isInteger(bytes) || !enRango(bytes, 1, MAX_BYTES_FOTO)) return;
  if (!esBooleanoOpcional(c['capturaManual']) || !esBooleanoOpcional(c['desdeCola'])) return;
  if (!esBooleanoOpcional(c['placasBajoMeta'])) return;
  const zonasAuto = c['zonasAuto'];
  const zonasVecino = c['zonasVecino'];
  const version = c['versionDetectoresTel'];
  if (zonasAuto !== undefined && (!Number.isInteger(zonasAuto) || !enRango(zonasAuto, 0, 10_000))) {
    return;
  }
  if (
    zonasVecino !== undefined &&
    (!Number.isInteger(zonasVecino) || !enRango(zonasVecino, 0, 10_000))
  ) {
    return;
  }
  if (
    version !== undefined &&
    (typeof version !== 'string' || version.length < 1 || version.length > 80)
  ) {
    return;
  }

  return {
    puntoCodigo,
    tokenDispositivo,
    ubicacion: { lat: u['lat'], lng: u['lng'], precisionM: u['precisionM'] },
    capturadaEn: fecha,
    modoGuia: modoGuia as ModoGuia,
    capturaManual: c['capturaManual'] === true,
    desdeCola: c['desdeCola'] === true,
    tipoMime: tipoMime as TipoFoto,
    bytes,
    ...(typeof zonasAuto === 'number' && { zonasAuto }),
    ...(typeof zonasVecino === 'number' && { zonasVecino }),
    ...(typeof version === 'string' && { versionDetectoresTel: version }),
    ...(typeof c['placasBajoMeta'] === 'boolean' && { placasBajoMeta: c['placasBajoMeta'] }),
  };
}

const PATRON_SECRETO = /^[A-Za-z0-9_-]{43}$/;

export interface PedidoPropuesta {
  readonly cui: string;
  readonly tokenDispositivo: string;
  readonly lat: number;
  readonly lng: number;
  readonly precisionM: number;
  readonly rumbo: number;
  readonly rumboOrigen: 'brujula' | 'mapa';
  readonly inclinacion?: number;
  readonly motivo: string;
  readonly capturadaEn: Date;
  readonly desdeCola: boolean;
  readonly tipoMime: TipoFoto;
  readonly bytes: number;
}

/**
 * `PedidoPropuesta` del contrato de 005. Sin campo de dirección (FR-001): cualquier clave que no
 * sea del contrato es un pedido inválido. `motivoMax` es `propuesta.motivo_max_caracteres`.
 */
export function leerPedidoPropuesta(
  cuerpo: unknown,
  motivoMax: number,
): PedidoPropuesta | undefined {
  const obligatorias = [
    'cui',
    'tokenDispositivo',
    'lat',
    'lng',
    'precisionM',
    'rumbo',
    'rumboOrigen',
    'motivo',
    'capturadaEn',
  ];
  if (
    !esObjeto(cuerpo) ||
    !tieneClaves(cuerpo, obligatorias, ['inclinacion', 'desdeCola', 'tipoMime', 'bytes'])
  ) {
    return;
  }
  const c = cuerpo;
  const { cui, tokenDispositivo, lat, lng, precisionM, rumbo, rumboOrigen, motivo, capturadaEn } =
    c;
  if (typeof cui !== 'string' || cui.length < 1 || cui.length > 32) return;
  if (typeof tokenDispositivo !== 'string' || !esTokenDispositivo(tokenDispositivo)) return;
  if (!enRango(lat, -90, 90) || !enRango(lng, -180, 180)) return;
  if (!enRango(precisionM, 0, PRECISION_MAX_M)) return;
  if (!Number.isInteger(rumbo) || !enRango(rumbo, 0, 359)) return;
  if (rumboOrigen !== 'brujula' && rumboOrigen !== 'mapa') return;
  const inclinacion = c['inclinacion'];
  if (
    inclinacion !== undefined &&
    (!Number.isInteger(inclinacion) || !enRango(inclinacion, -90, 90))
  ) {
    return;
  }
  if (typeof motivo !== 'string') return;
  const texto = motivo.trim();
  if (texto.length < 1 || texto.length > motivoMax) return;
  if (typeof capturadaEn !== 'string' || !PATRON_FECHA_HORA.test(capturadaEn)) return;
  const fecha = new Date(capturadaEn);
  if (Number.isNaN(fecha.getTime())) return;
  if (!esBooleanoOpcional(c['desdeCola'])) return;
  const tipoMime = c['tipoMime'] ?? 'image/webp';
  if (!TIPOS.includes(tipoMime as TipoFoto)) return;
  const bytes = c['bytes'] ?? MAX_BYTES_FOTO;
  if (!Number.isInteger(bytes) || !enRango(bytes, 1, MAX_BYTES_FOTO)) return;

  return {
    cui,
    tokenDispositivo,
    lat,
    lng,
    precisionM,
    rumbo,
    rumboOrigen,
    ...(typeof inclinacion === 'number' && { inclinacion }),
    motivo: texto,
    capturadaEn: fecha,
    desdeCola: c['desdeCola'] === true,
    tipoMime: tipoMime as TipoFoto,
    bytes: bytes as number,
  };
}

export function leerConfirmacionPropuesta(
  cuerpo: unknown,
): { secretoSubida: string; tokenDispositivo: string } | undefined {
  if (!esObjeto(cuerpo) || !tieneClaves(cuerpo, ['secretoSubida', 'tokenDispositivo'])) return;
  const { secretoSubida, tokenDispositivo } = cuerpo;
  if (typeof secretoSubida !== 'string' || !PATRON_SECRETO.test(secretoSubida)) return;
  if (typeof tokenDispositivo !== 'string' || !esTokenDispositivo(tokenDispositivo)) return;
  return { secretoSubida, tokenDispositivo };
}
