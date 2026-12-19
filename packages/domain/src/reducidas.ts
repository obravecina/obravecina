/**
 * Versiones livianas de las fotos aprobadas (007; research.md D-96, FR-018). Solo Web Crypto: sin
 * Node, para que corra igual en el servidor y en las pruebas. Sin dependencias de nube.
 */

const ALFABETO = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

/** Bytes de la clave: 128 bits → 22 caracteres base64url sin relleno. */
const BYTES_CLAVE = 16;

/** Web Crypto del entorno (Node 24, navegadores, Workers); el dominio no declara tipos de DOM. */
function webCrypto(): { getRandomValues(bytes: Uint8Array): Uint8Array } {
  const c = (globalThis as { crypto?: { getRandomValues(bytes: Uint8Array): Uint8Array } }).crypto;
  if (!c) throw new Error('Web Crypto no está disponible');
  return c;
}

/** Clave aleatoria de 22 caracteres base64url (`^[A-Za-z0-9_-]{22}$`), de 128 bits. */
export function claveReducida(): string {
  const bytes = new Uint8Array(BYTES_CLAVE);
  webCrypto().getRandomValues(bytes);
  let texto = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i] ?? 0;
    const b = bytes[i + 1] ?? 0;
    const c = bytes[i + 2] ?? 0;
    const bloque = (a << 16) | (b << 8) | c;
    texto += ALFABETO.charAt((bloque >> 18) & 63) + ALFABETO.charAt((bloque >> 12) & 63);
    if (i + 1 < bytes.length) texto += ALFABETO.charAt((bloque >> 6) & 63);
    if (i + 2 < bytes.length) texto += ALFABETO.charAt(bloque & 63);
  }
  return texto;
}

/** Objeto del bucket de una versión liviana: no choca con `reducidas/{uuid}-silueta.webp`. */
export function objetoReducido(clave: string, ancho: number): string {
  return `reducidas/v-${clave}-${ancho}.webp`;
}
