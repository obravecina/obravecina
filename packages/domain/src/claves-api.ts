/**
 * Claves de cliente de la API (D-113, FR-023, FR-024, FR-025). Formato
 * `ovk_<entorno>_<prefijo 8>_<secreto 32 bytes en base32>`; solo se guarda `sha256(clave)` y el
 * prefijo. Con 256 bits de azar no hace falta un hash lento.
 */
import { aleatorios, analizarUrl, sha256 } from './cripto-web.js';

export type EntornoClave = 'demo' | 'prod';
export const ALCANCES = ['obras:escribir', 'webhooks:suscribir'] as const;
export type Alcance = (typeof ALCANCES)[number];

const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const BYTES_SECRETO = 32;
const BYTES_PREFIJO = 5; // 5 bytes = 8 caracteres base32
const PATRON_CLAVE = /^ovk_(?:demo|prod)_([A-Z2-7]{8})_[A-Z2-7]{52}$/;
const NOMBRES_DE_CLAVE = new Set(['api_key', 'apikey', 'clave', 'token', 'access_token']);

/** Base32 (RFC 4648, mayúsculas, sin relleno). */
function aBase32(bytes: Uint8Array): string {
  let salida = '';
  let acumulado = 0;
  let bits = 0;
  for (const b of bytes) {
    acumulado = (acumulado << 8) | b;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      salida += BASE32.charAt((acumulado >> bits) & 31);
    }
    acumulado &= (1 << bits) - 1;
  }
  if (bits > 0) salida += BASE32.charAt((acumulado << (5 - bits)) & 31);
  return salida;
}

/** Una clave nueva. Se muestra una sola vez; quien la crea guarda `hashClave` y `prefijoClave`. */
export function generarClaveCliente(entorno: EntornoClave): string {
  return `ovk_${entorno}_${aBase32(aleatorios(BYTES_PREFIJO))}_${aBase32(aleatorios(BYTES_SECRETO))}`;
}

/** El prefijo visible de 8 caracteres, o `null` si el texto no es una clave. */
export function prefijoClave(clave: string): string | null {
  return PATRON_CLAVE.exec(clave)?.[1] ?? null;
}

/** `sha256` de la clave completa (32 bytes): lo que guarda `claves_api.hash`. */
export function hashClave(clave: string): Promise<Uint8Array> {
  return sha256(clave);
}

/** La clave de `Authorization: Bearer <clave>`; `null` con cualquier otra forma. */
export function leerBearer(encabezado: string | null | undefined): string | null {
  if (!encabezado) return null;
  const m = /^Bearer ([^ ]+)$/i.exec(encabezado);
  const clave = m?.[1];
  return clave && PATRON_CLAVE.test(clave) ? clave : null;
}

/** Si la URL lleva una clave: `ovk_` en cualquier parámetro o un nombre típico de credencial. */
export function claveEnUrl(url: string): boolean {
  let consulta: Iterable<[string, string]>;
  try {
    consulta = analizarUrl(url, 'https://base.invalid').searchParams;
  } catch {
    return false;
  }
  for (const [nombre, valor] of consulta) {
    if (NOMBRES_DE_CLAVE.has(nombre.toLowerCase())) return true;
    if (valor.includes('ovk_') || nombre.includes('ovk_')) return true;
  }
  return false;
}

export function tieneAlcance(alcances: readonly string[], requerido: Alcance): boolean {
  return alcances.includes(requerido);
}
