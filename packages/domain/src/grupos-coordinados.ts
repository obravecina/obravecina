import { numeroVigente, parametro } from './configuracion/catalogo.js';
import { aBase64Url } from './identificador-rotativo.js';

/**
 * Detección de opiniones coordinadas (FR-011, FR-020; research.md D-44).
 * Los umbrales por defecto de D-44 coinciden con el catálogo; la función lee el valor vigente
 * (principio XIII) para no dejar un número de comportamiento fuera de él.
 */

export const COORDINADAS_MIN_IGUALES = (() => {
  const p = parametro('opinion.coordinadas_min_iguales');
  return p.tipo === 'texto' ? 20 : p.defecto;
})();
export const COORDINADAS_MAX_REDES = (() => {
  const p = parametro('opinion.coordinadas_max_redes');
  return p.tipo === 'texto' ? 3 : p.defecto;
})();
export const COORDINADAS_MAX_TELEFONOS = (() => {
  const p = parametro('opinion.coordinadas_max_telefonos');
  return p.tipo === 'texto' ? 5 : p.defecto;
})();

export interface UmbralesCoordinadas {
  readonly minIguales: number;
  readonly maxRedes: number;
  readonly maxTelefonos: number;
}

export interface OpinionParaDeteccion {
  readonly id: string;
  readonly calificacion: 1 | 2 | 3 | 4 | 5;
  readonly temas: readonly string[];
  readonly huellaRed: string | null;
  readonly idAnonimoSemana: string;
  readonly estado: 'valida' | 'separada';
}

export interface GrupoDetectado {
  readonly calificacion: 1 | 2 | 3 | 4 | 5;
  readonly temas: readonly string[];
  readonly cantidad: number;
  readonly redes: number;
  readonly telefonos: number;
  readonly opinionIds: readonly string[];
}

export function umbralesCoordinadasVigentes(): UmbralesCoordinadas {
  return {
    minIguales: numeroVigente('opinion.coordinadas_min_iguales'),
    maxRedes: numeroVigente('opinion.coordinadas_max_redes'),
    maxTelefonos: numeroVigente('opinion.coordinadas_max_telefonos'),
  };
}

function firma(calificacion: number, temas: readonly string[]): string {
  return `${calificacion}|${[...temas].sort().join(',')}`;
}

/** Agrupa opiniones iguales del mismo punto y día. Sin huella, la opinión no participa. */
export function detectarGruposCoordinados(
  opiniones: readonly OpinionParaDeteccion[],
  umbrales: UmbralesCoordinadas = umbralesCoordinadasVigentes(),
): GrupoDetectado[] {
  const grupos = new Map<string, OpinionParaDeteccion[]>();
  for (const opinion of opiniones) {
    if (!opinion.huellaRed) continue;
    const clave = firma(opinion.calificacion, opinion.temas);
    const lista = grupos.get(clave) ?? [];
    lista.push(opinion);
    grupos.set(clave, lista);
  }

  const detectados: GrupoDetectado[] = [];
  for (const lista of grupos.values()) {
    if (lista.length < umbrales.minIguales) continue;
    const redes = new Set(lista.map((o) => o.huellaRed)).size;
    const telefonos = new Set(lista.map((o) => o.idAnonimoSemana)).size;
    if (redes > umbrales.maxRedes || telefonos > umbrales.maxTelefonos) continue;
    const primera = lista[0];
    if (!primera) continue;
    detectados.push({
      calificacion: primera.calificacion,
      temas: [...primera.temas].sort(),
      cantidad: lista.length,
      redes,
      telefonos,
      opinionIds: lista.map((o) => o.id),
    });
  }
  return detectados;
}

/**
 * Lo que ve el vecino al opinar. La detección no forma parte de esta respuesta (FR-011).
 */
export function respuestaAlVecino(entrada: {
  readonly comentarioTuvoOcultamiento: boolean;
  readonly opinionId?: string;
}): { readonly comentarioTuvoOcultamiento: boolean } {
  return { comentarioTuvoOcultamiento: entrada.comentarioTuvoOcultamiento };
}

interface SubtleMinimo {
  importKey(
    formato: 'raw',
    clave: Uint8Array,
    algoritmo: { name: 'HMAC'; hash: 'SHA-256' },
    extraible: false,
    usos: readonly ['sign'],
  ): Promise<unknown>;
  sign(algoritmo: 'HMAC', clave: unknown, datos: Uint8Array): Promise<ArrayBuffer>;
}
interface CodificadorTexto {
  encode(texto: string): Uint8Array;
}
const entorno = globalThis as unknown as {
  crypto: { subtle: SubtleMinimo };
  TextEncoder: new () => CodificadorTexto;
};

/** `huella_red = HMAC(clave huella_red_dia, IP)`. Nunca devuelve la dirección (D-43, FR-019). */
export async function huellaRedDia(clavePeriodo: Uint8Array, ip: string): Promise<string> {
  if (clavePeriodo.length !== 32) throw new Error('La clave del periodo debe tener 32 bytes');
  const direccion = ip.trim();
  if (direccion.length === 0) throw new Error('La dirección de red no puede estar vacía');
  const { subtle } = entorno.crypto;
  const clave = await subtle.importKey(
    'raw',
    clavePeriodo,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const datos = new entorno.TextEncoder().encode(direccion);
  return aBase64Url(new Uint8Array(await subtle.sign('HMAC', clave, datos)));
}

/** Hasta cuándo vive la huella o la clave, según `opinion.huella_red_horas`. */
export function finDeRetencionHuella(desde: Date): Date {
  const horas = numeroVigente('opinion.huella_red_horas');
  return new Date(desde.getTime() + horas * 3_600_000);
}
