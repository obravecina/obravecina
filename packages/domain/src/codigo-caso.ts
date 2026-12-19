/**
 * Código de un caso (006 FR-002; research.md D-72). Mismo formato que el de una propuesta: 12
 * caracteres del alfabeto de D-25 (`XXXX-XXXX-XXXX`), unos 59 bits. La base guarda solo
 * `sha256('codigo-caso' ‖ código)` en base64url, con un prefijo que lo separa del hash de una
 * propuesta con el mismo texto. Solo usa Web Crypto: sin SDK, igual en cualquier nube.
 * Citado: data-model.md `casos.codigo_hash`.
 */
import {
  ALFABETO_CODIGO,
  formatearCodigoPropuesta,
  generarCodigoPropuesta,
  LARGO_CODIGO,
  normalizarCodigoPropuesta,
} from './codigo-propuesta.js';
import { aBase64Url } from './identificador-rotativo.js';

export const ALFABETO_CODIGO_CASO = ALFABETO_CODIGO;
export const LARGO_CODIGO_CASO = LARGO_CODIGO;

interface CriptoMinima {
  subtle: { digest(algoritmo: 'SHA-256', datos: Uint8Array): Promise<ArrayBuffer> };
}
const entorno = globalThis as unknown as {
  crypto: CriptoMinima;
  TextEncoder: new () => { encode(texto: string): Uint8Array };
};

/** Código nuevo, sin guiones y en mayúsculas, sin sesgo. */
export function generarCodigoCaso(): string {
  return generarCodigoPropuesta();
}

/** Quita guiones y espacios y pasa a mayúsculas. Devuelve `null` si no es un código posible. */
export function normalizarCodigoCaso(texto: string): string | null {
  return normalizarCodigoPropuesta(texto);
}

/** `XXXX-XXXX-XXXX` para mostrarlo. */
export function formatearCodigoCaso(codigo: string): string {
  return formatearCodigoPropuesta(codigo);
}

/** sha256 en base64url (43 caracteres) del código ya normalizado, con prefijo `codigo-caso`. */
export async function hashCodigoCaso(codigo: string): Promise<string> {
  const normal = normalizarCodigoCaso(codigo);
  if (normal === null) throw new Error('Código de caso mal formado');
  const resumen = await entorno.crypto.subtle.digest(
    'SHA-256',
    new entorno.TextEncoder().encode(`codigo-caso\u0000${normal}`),
  );
  return aBase64Url(new Uint8Array(resumen));
}
