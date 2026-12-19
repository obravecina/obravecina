/**
 * Código de una propuesta (005 FR-005; research.md D-62). 12 caracteres del alfabeto de D-25
 * (sin 0, 1, I, L, O ni U), unos 59 bits, que se muestran en tres grupos `XXXX-XXXX-XXXX`. La base
 * guarda solo `sha256(código)` en base64url. Solo usa Web Crypto: igual en el teléfono, en el
 * servidor y en cualquier nube.
 */
import { aBase64Url } from './identificador-rotativo.js';

export const ALFABETO_CODIGO = '23456789ABCDEFGHJKMNPQRSTVWXYZ';
export const LARGO_CODIGO = 12;

interface CriptoMinima {
  getRandomValues(bytes: Uint8Array): Uint8Array;
  subtle: { digest(algoritmo: 'SHA-256', datos: Uint8Array): Promise<ArrayBuffer> };
}
const entorno = globalThis as unknown as {
  crypto: CriptoMinima;
  TextEncoder: new () => { encode(texto: string): Uint8Array };
};

/** Código nuevo, sin guiones y en mayúsculas. Sin sesgo: descarta los bytes que sobran. */
export function generarCodigoPropuesta(): string {
  const n = ALFABETO_CODIGO.length;
  const limite = 256 - (256 % n);
  let salida = '';
  while (salida.length < LARGO_CODIGO) {
    const bytes = entorno.crypto.getRandomValues(new Uint8Array(LARGO_CODIGO * 2));
    for (const b of bytes) {
      if (b < limite && salida.length < LARGO_CODIGO) salida += ALFABETO_CODIGO.charAt(b % n);
    }
  }
  return salida;
}

/** Quita guiones y espacios y pasa a mayúsculas. Devuelve `null` si no es un código posible. */
export function normalizarCodigoPropuesta(texto: string): string | null {
  const limpio = texto.replace(/[\s-]/g, '').toUpperCase();
  if (limpio.length !== LARGO_CODIGO) return null;
  for (const c of limpio) if (!ALFABETO_CODIGO.includes(c)) return null;
  return limpio;
}

/** `XXXX-XXXX-XXXX` para mostrarlo. */
export function formatearCodigoPropuesta(codigo: string): string {
  return codigo.replace(/(.{4})(?=.)/g, '$1-');
}

/** sha256 en base64url (43 caracteres) del código ya normalizado. */
export async function hashCodigoPropuesta(codigo: string): Promise<string> {
  const normal = normalizarCodigoPropuesta(codigo);
  if (normal === null) throw new Error('Código de propuesta mal formado');
  const resumen = await entorno.crypto.subtle.digest(
    'SHA-256',
    new entorno.TextEncoder().encode(normal),
  );
  return aBase64Url(new Uint8Array(resumen));
}

async function resumenDe(texto: string): Promise<Uint8Array> {
  return new Uint8Array(
    await entorno.crypto.subtle.digest('SHA-256', new entorno.TextEncoder().encode(texto)),
  );
}

/**
 * El código sale del secreto de subida (D-62): así el servidor puede devolverlo al confirmar sin
 * haberlo guardado en claro. Es determinista, sin sesgo y no se puede adivinar sin el secreto,
 * que son 256 bits al azar.
 */
export async function codigoDesdeSecreto(secreto: string): Promise<string> {
  const n = ALFABETO_CODIGO.length;
  const limite = 256 - (256 % n);
  let salida = '';
  for (let vuelta = 0; salida.length < LARGO_CODIGO; vuelta++) {
    for (const b of await resumenDe(`codigo-propuesta\u0000${vuelta}\u0000${secreto}`)) {
      if (b < limite && salida.length < LARGO_CODIGO) salida += ALFABETO_CODIGO.charAt(b % n);
    }
  }
  return salida;
}

/** sha256 en base64url del secreto de subida; es lo único que la base guarda de él (D-62). */
export async function hashSecretoSubida(secreto: string): Promise<string> {
  return aBase64Url(await resumenDe(`secreto-subida\u0000${secreto}`));
}

/** Secreto de subida nuevo: 256 bits al azar en base64url (43 caracteres). */
export function generarSecretoSubida(): string {
  return aBase64Url(entorno.crypto.getRandomValues(new Uint8Array(32)));
}
