/**
 * Identificadores anónimos que rotan (001/research.md D-07). Cada teléfono genera una vez un
 * `tokenDispositivo` de 256 bits. El servidor calcula
 * `id = HMAC-SHA256(clavePeriodo, tokenDispositivo ‖ ámbito ‖ periodo)` y guarda solo `id`.
 * Sin la clave del periodo, que el cron borra al vencer, los ids de periodos distintos no se
 * pueden unir. Usa la API Web Crypto, igual en el teléfono, en Node y en cualquier nube.
 */

export type AmbitoIdentificador =
  'captura_dia' | 'opinion_semana' | 'propuesta_semana' | 'huella_red_dia' | 'caso_dia';

/** El token del teléfono: 32 bytes en base64url, sin relleno (43 caracteres). */
const PATRON_TOKEN = /^[A-Za-z0-9_-]{43}$/;
const BYTES_CLAVE = 32;
const SEPARADOR = '\u0000';

// Solo la parte de Web Crypto que se usa. Se declara aquí para que el dominio no dependa de los
// tipos del navegador ni de Node.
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

const ALFABETO = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

/** base64url sin relleno (RFC 4648, sección 5). */
export function aBase64Url(bytes: Uint8Array): string {
  let salida = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i] ?? 0;
    const b = bytes[i + 1] ?? 0;
    const c = bytes[i + 2] ?? 0;
    const n = (a << 16) | (b << 8) | c;
    const quedan = bytes.length - i;
    salida += ALFABETO.charAt((n >> 18) & 63) + ALFABETO.charAt((n >> 12) & 63);
    if (quedan > 1) salida += ALFABETO.charAt((n >> 6) & 63);
    if (quedan > 2) salida += ALFABETO.charAt(n & 63);
  }
  return salida;
}

export function esTokenDispositivo(valor: string): boolean {
  return PATRON_TOKEN.test(valor);
}

/**
 * El id anónimo de un teléfono en un ámbito y un periodo. Nunca contiene el token, y el token no
 * se puede recuperar a partir del id.
 */
export async function identificadorRotativo(
  clavePeriodo: Uint8Array,
  tokenDispositivo: string,
  ambito: AmbitoIdentificador,
  periodo: string,
): Promise<string> {
  if (clavePeriodo.length !== BYTES_CLAVE)
    throw new Error('La clave del periodo debe tener 32 bytes');
  if (!esTokenDispositivo(tokenDispositivo)) throw new Error('Token del dispositivo mal formado');
  if (periodo.length === 0 || periodo.includes(SEPARADOR)) throw new Error('Periodo no válido');

  const { subtle } = entorno.crypto;
  const clave = await subtle.importKey(
    'raw',
    clavePeriodo,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const datos = new entorno.TextEncoder().encode(
    [tokenDispositivo, ambito, periodo].join(SEPARADOR),
  );
  return aBase64Url(new Uint8Array(await subtle.sign('HMAC', clave, datos)));
}

/** Fecha local `AAAA-MM-DD` en la zona horaria del país (la `zonaHoraria` de su perfil). */
export function periodoDia(fecha: Date, zonaHoraria: string): string {
  const partes = new Intl.DateTimeFormat('en-CA', {
    timeZone: zonaHoraria,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(fecha);
  const parte = (tipo: string) => partes.find((p) => p.type === tipo)?.value ?? '';
  return `${parte('year')}-${parte('month')}-${parte('day')}`;
}

/** Semana ISO 8601 `AAAA-Www` de la fecha local en la zona horaria del país. */
export function periodoSemana(fecha: Date, zonaHoraria: string): string {
  const [anio = 0, mes = 1, dia = 1] = periodoDia(fecha, zonaHoraria).split('-').map(Number);
  const local = new Date(Date.UTC(anio, mes - 1, dia));
  const diaSemana = local.getUTCDay() || 7; // lunes = 1 … domingo = 7
  local.setUTCDate(local.getUTCDate() + 4 - diaSemana); // el jueves de esa semana
  const anioIso = local.getUTCFullYear();
  const semana = Math.ceil(((local.getTime() - Date.UTC(anioIso, 0, 1)) / 86_400_000 + 1) / 7);
  return `${anioIso}-W${String(semana).padStart(2, '0')}`;
}
