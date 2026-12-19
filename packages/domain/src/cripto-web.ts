/**
 * Utilidades internas sobre WebCrypto (HMAC, SHA-256, AES-GCM), sin `node:*` ni SDK de nube:
 * corren igual en Node, en un worker y en el navegador. No se exportan desde `index.ts`.
 */

interface SubtleWeb {
  importKey(
    formato: 'raw',
    clave: Uint8Array,
    algoritmo: { name: 'HMAC'; hash: 'SHA-256' } | { name: 'AES-GCM' },
    extraible: false,
    usos: readonly string[],
  ): Promise<unknown>;
  sign(algoritmo: 'HMAC', clave: unknown, datos: Uint8Array): Promise<ArrayBuffer>;
  digest(algoritmo: 'SHA-256', datos: Uint8Array): Promise<ArrayBuffer>;
  encrypt(
    algoritmo: { name: 'AES-GCM'; iv: Uint8Array; additionalData: Uint8Array },
    clave: unknown,
    datos: Uint8Array,
  ): Promise<ArrayBuffer>;
  decrypt(
    algoritmo: { name: 'AES-GCM'; iv: Uint8Array; additionalData: Uint8Array },
    clave: unknown,
    datos: Uint8Array,
  ): Promise<ArrayBuffer>;
}

interface Entorno {
  crypto: { subtle: SubtleWeb; getRandomValues(bytes: Uint8Array): Uint8Array };
  TextEncoder: new () => { encode(texto: string): Uint8Array };
  TextDecoder: new () => { decode(bytes: Uint8Array): string };
}

const entorno = globalThis as unknown as Entorno;

export const subtle = (): SubtleWeb => entorno.crypto.subtle;

export function aleatorios(n: number): Uint8Array {
  return entorno.crypto.getRandomValues(new Uint8Array(n));
}

export const aBytes = (texto: string): Uint8Array => new entorno.TextEncoder().encode(texto);
export const aTexto = (bytes: Uint8Array): string => new entorno.TextDecoder().decode(bytes);

export function aHex(bytes: Uint8Array): string {
  let salida = '';
  for (const b of bytes) salida += b.toString(16).padStart(2, '0');
  return salida;
}

export async function sha256(datos: Uint8Array | string): Promise<Uint8Array> {
  const bytes = typeof datos === 'string' ? aBytes(datos) : datos;
  return new Uint8Array(await subtle().digest('SHA-256', bytes));
}

export async function hmacSha256Hex(secreto: Uint8Array, mensaje: Uint8Array): Promise<string> {
  const clave = await subtle().importKey('raw', secreto, { name: 'HMAC', hash: 'SHA-256' }, false, [
    'sign',
  ]);
  return aHex(new Uint8Array(await subtle().sign('HMAC', clave, mensaje)));
}

/** Compara dos textos recorriendo siempre todo el más largo (tiempo independiente del contenido). */
export function igualesEnTiempoConstante(a: string, b: string): boolean {
  const x = aBytes(a);
  const y = aBytes(b);
  let diferencia = x.length ^ y.length;
  const n = Math.max(x.length, y.length);
  for (let i = 0; i < n; i++) diferencia |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diferencia === 0;
}

const B64URL = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

export function aBase64UrlBytes(bytes: Uint8Array): string {
  let salida = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const n = ((bytes[i] ?? 0) << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0);
    const quedan = bytes.length - i;
    salida += B64URL.charAt((n >> 18) & 63) + B64URL.charAt((n >> 12) & 63);
    if (quedan > 1) salida += B64URL.charAt((n >> 6) & 63);
    if (quedan > 2) salida += B64URL.charAt(n & 63);
  }
  return salida;
}

/** Decodifica base64 estándar o base64url, con o sin relleno. `null` si no es válido. */
export function deBase64(texto: string): Uint8Array | null {
  const limpio = texto.replace(/=+$/, '').replaceAll('+', '-').replaceAll('/', '_');
  if (!/^[A-Za-z0-9_-]*$/.test(limpio) || limpio.length % 4 === 1) return null;
  const bytes: number[] = [];
  let acumulado = 0;
  let bits = 0;
  for (const c of limpio) {
    acumulado = (acumulado << 6) | B64URL.indexOf(c);
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      bytes.push((acumulado >> bits) & 255);
    }
  }
  return Uint8Array.from(bytes);
}

interface UrlMinima {
  readonly username: string;
  readonly password: string;
  readonly hash: string;
  readonly hostname: string;
  readonly port: string;
  readonly searchParams: Iterable<[string, string]>;
}

/** `new URL(texto, base)` del entorno (WHATWG), con solo los campos que usa el dominio. */
export function analizarUrl(texto: string, base?: string): UrlMinima {
  const { URL } = globalThis as unknown as {
    URL: new (texto: string, base?: string) => UrlMinima;
  };
  return new URL(texto, base);
}
