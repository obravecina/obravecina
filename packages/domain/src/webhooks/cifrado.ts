/**
 * Cifrado en reposo del secreto de una suscripción (D-115): AES-256-GCM con el id de la
 * suscripción como dato asociado, así que un secreto cifrado no sirve en otra suscripción.
 * Formato guardado: `v1.<nonce base64url, 12 bytes>.<texto cifrado y etiqueta, base64url>`.
 */
import { aBase64UrlBytes, aBytes, aTexto, aleatorios, deBase64, subtle } from '../cripto-web.js';

const BYTES_CLAVE = 32;
const BYTES_NONCE = 12;
const BYTES_SECRETO = 32;
const VERSION = 'v1';

async function importar(clave: Uint8Array) {
  if (clave.length !== BYTES_CLAVE) throw new Error('La clave de cifrado debe tener 32 bytes');
  return subtle().importKey('raw', clave, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
}

export async function cifrarSecreto(
  clave: Uint8Array,
  idSuscripcion: string,
  secreto: string,
): Promise<string> {
  const k = await importar(clave);
  const nonce = aleatorios(BYTES_NONCE);
  const cifrado = await subtle().encrypt(
    { name: 'AES-GCM', iv: nonce, additionalData: aBytes(idSuscripcion) },
    k,
    aBytes(secreto),
  );
  return `${VERSION}.${aBase64UrlBytes(nonce)}.${aBase64UrlBytes(new Uint8Array(cifrado))}`;
}

/** Falla si la clave, el id o cualquier byte del texto cifrado no coinciden. */
export async function descifrarSecreto(
  clave: Uint8Array,
  idSuscripcion: string,
  cifrado: string,
): Promise<string> {
  const partes = cifrado.split('.');
  const nonce = partes.length === 3 && partes[0] === VERSION ? deBase64(partes[1] ?? '') : null;
  const datos = partes.length === 3 ? deBase64(partes[2] ?? '') : null;
  if (!nonce || nonce.length !== BYTES_NONCE || !datos)
    throw new Error('Secreto cifrado mal formado');
  const k = await importar(clave);
  const abierto = await subtle().decrypt(
    { name: 'AES-GCM', iv: nonce, additionalData: aBytes(idSuscripcion) },
    k,
    datos,
  );
  return aTexto(new Uint8Array(abierto));
}

/** `whsec_<base64url de 32 bytes>`: se muestra una sola vez al crear o rotar. */
export function generarSecretoWebhook(): string {
  return `whsec_${aBase64UrlBytes(aleatorios(BYTES_SECRETO))}`;
}
