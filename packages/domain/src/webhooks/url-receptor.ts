/**
 * Validación de la URL del receptor y clasificación de IP (D-114, FR-020): protección contra
 * SSRF, pura y sin `node:net`. Un parser propio de IPv4 e IPv6 clasifica cada dirección; el
 * emisor vuelve a resolver el DNS en cada envío y llama a `clasificarIp` con cada resultado.
 * No existe interruptor para desactivar esta validación.
 */
import { analizarUrl } from '../cripto-web.js';

/** Largo máximo de la columna `suscripciones_webhook.url` (límite de almacenamiento). */
export const URL_RECEPTOR_MAX = 2048;

export type MotivoIp =
  | 'publica'
  | 'formato_invalido'
  | 'esta_red'
  | 'privada'
  | 'compartida'
  | 'loopback'
  | 'enlace_local'
  | 'reservada'
  | 'documentacion'
  | 'pruebas_red'
  | 'multicast'
  | 'difusion'
  | 'no_especificada'
  | 'unica_local'
  | 'descarte'
  | 'teredo';

export type MotivoUrl =
  | 'demasiado_larga'
  | 'url_invalida'
  | 'solo_https'
  | 'host_vacio'
  | 'credenciales_en_url'
  | 'fragmento'
  | 'host_no_permitido'
  | 'ip_no_permitida';

export type ResultadoUrl =
  | {
      readonly ok: true;
      readonly host: string;
      /** `null` si la URL no trae puerto (el de https). */
      readonly puerto: number | null;
      /** La IP, si el host es una IP literal pública; `null` si es un nombre. */
      readonly ip: string | null;
    }
  | { readonly ok: false; readonly motivo: MotivoUrl };

function ipv4ABytes(texto: string): readonly number[] | null {
  const partes = texto.split('.');
  if (partes.length !== 4) return null;
  const bytes: number[] = [];
  for (const p of partes) {
    if (!/^(0|[1-9][0-9]{0,2})$/.test(p)) return null;
    const n = Number(p);
    if (n > 255) return null;
    bytes.push(n);
  }
  return bytes;
}

/** Ocho grupos de 16 bits, o `null` si no es una IPv6 bien formada. */
function ipv6AGrupos(texto: string): readonly number[] | null {
  if (!/^[0-9A-Fa-f:.]+$/.test(texto)) return null;
  let t = texto;
  // IPv4 incrustada al final: se vuelve dos grupos.
  const ultimoDosPuntos = t.lastIndexOf(':');
  if (t.includes('.')) {
    const v4 = ipv4ABytes(t.slice(ultimoDosPuntos + 1));
    if (!v4) return null;
    const [a, b, c, d] = v4 as [number, number, number, number];
    t = `${t.slice(0, ultimoDosPuntos + 1)}${((a << 8) | b).toString(16)}:${((c << 8) | d).toString(16)}`;
  }
  const mitades = t.split('::');
  if (mitades.length > 2) return null;
  const grupos = (s: string): number[] | null => {
    if (s === '') return [];
    const salida: number[] = [];
    for (const g of s.split(':')) {
      if (!/^[0-9A-Fa-f]{1,4}$/.test(g)) return null;
      salida.push(parseInt(g, 16));
    }
    return salida;
  };
  const izquierda = grupos(mitades[0] ?? '');
  const derecha = mitades.length === 2 ? grupos(mitades[1] ?? '') : [];
  if (!izquierda || !derecha) return null;
  if (mitades.length === 1) return izquierda.length === 8 ? izquierda : null;
  const faltan = 8 - izquierda.length - derecha.length;
  if (faltan < 1) return null; // `::` representa al menos un grupo
  return [...izquierda, ...new Array<number>(faltan).fill(0), ...derecha];
}

function clasificarBytesV4(a: number, b: number, c: number, d: number): MotivoIp {
  if (a === 0) return 'esta_red';
  if (a === 10) return 'privada';
  if (a === 100 && b >= 64 && b <= 127) return 'compartida';
  if (a === 127) return 'loopback';
  if (a === 169 && b === 254) return 'enlace_local';
  if (a === 172 && b >= 16 && b <= 31) return 'privada';
  if (a === 192 && b === 0 && c === 0) return 'reservada';
  if (a === 192 && b === 0 && c === 2) return 'documentacion';
  if (a === 192 && b === 168) return 'privada';
  if (a === 198 && (b === 18 || b === 19)) return 'pruebas_red';
  if (a === 198 && b === 51 && c === 100) return 'documentacion';
  if (a === 203 && b === 0 && c === 113) return 'documentacion';
  if (a >= 224 && a <= 239) return 'multicast';
  if (a === 255 && b === 255 && c === 255 && d === 255) return 'difusion';
  if (a >= 240) return 'reservada';
  return 'publica';
}

const v4DeGrupos = (alto: number, bajo: number): MotivoIp =>
  clasificarBytesV4(alto >> 8, alto & 255, bajo >> 8, bajo & 255);

/** `publica` o el motivo por el que la dirección no puede ser destino de un webhook. */
export function clasificarIp(ip: string): MotivoIp {
  const v4 = ipv4ABytes(ip);
  if (v4) return clasificarBytesV4(...(v4 as [number, number, number, number]));
  const g = ipv6AGrupos(ip);
  if (!g) return 'formato_invalido';
  const [g0, g1, g2, g3, g4, g5, g6, g7] = g as [
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
  ];

  const ceroHasta5 = g0 === 0 && g1 === 0 && g2 === 0 && g3 === 0 && g4 === 0 && g5 === 0;
  if (ceroHasta5 && g6 === 0 && g7 === 0) return 'no_especificada';
  if (ceroHasta5 && g6 === 0 && g7 === 1) return 'loopback';
  // ::ffff:0:0/96 (IPv4 mapeada) y ::/96 (IPv4 compatible): se reducen a la IPv4.
  if (g0 === 0 && g1 === 0 && g2 === 0 && g3 === 0 && g4 === 0 && (g5 === 0xffff || g5 === 0))
    return v4DeGrupos(g6, g7);
  // 64:ff9b::/96 (NAT64) se reduce a la IPv4; 64:ff9b:1::/48 (uso local) no es pública.
  if (g0 === 0x64 && g1 === 0xff9b) {
    if (g2 === 0 && g3 === 0 && g4 === 0 && g5 === 0) return v4DeGrupos(g6, g7);
    if (g2 === 1) return 'reservada';
  }
  // 2002::/16 (6to4): la IPv4 va en los grupos 1 y 2.
  if (g0 === 0x2002) return v4DeGrupos(g1, g2);
  if ((g0 & 0xfe00) === 0xfc00) return 'unica_local';
  if ((g0 & 0xffc0) === 0xfe80) return 'enlace_local';
  if ((g0 & 0xff00) === 0xff00) return 'multicast';
  if (g0 === 0x2001 && g1 === 0x0db8) return 'documentacion';
  if (g0 === 0x0100 && g1 === 0 && g2 === 0 && g3 === 0) return 'descarte';
  if (g0 === 0x2001 && g1 === 0) return 'teredo';
  return 'publica';
}

/**
 * Valida la URL del receptor al suscribir (y al editar). La resolución de DNS no se hace aquí
 * (el dominio no tiene red): el servidor resuelve y llama a `clasificarIp` con **cada** dirección,
 * al suscribir y de nuevo en cada envío.
 */
export function validarUrlReceptor(texto: string): ResultadoUrl {
  const no = (motivo: MotivoUrl): ResultadoUrl => ({ ok: false, motivo });
  if (texto.length > URL_RECEPTOR_MAX) return no('demasiado_larga');

  const esquema = /^([A-Za-z][A-Za-z0-9+.-]*):/.exec(texto);
  if (!esquema) return no('url_invalida');
  if (esquema[1]?.toLowerCase() !== 'https') return no('solo_https');
  if (texto.includes('#')) return no('fragmento');

  // Tras `https://` debe haber una autoridad con host; el parser WHATWG tolera `https:///x`.
  const tras = texto.slice('https:'.length);
  if (!/^[/\\]{2}/.test(tras)) return no('url_invalida');
  const resto = tras.slice(2);
  const autoridad = resto.split(/[/?\\]/, 1)[0] ?? '';
  const hostYPuerto = autoridad.slice(autoridad.lastIndexOf('@') + 1);
  const sinPuerto = hostYPuerto.startsWith('[')
    ? hostYPuerto.slice(0, hostYPuerto.indexOf(']') + 1)
    : (hostYPuerto.split(':', 1)[0] ?? '');
  if (autoridad === '' || sinPuerto === '') return no('host_vacio');

  let url: ReturnType<typeof analizarUrl>;
  try {
    url = analizarUrl(texto);
  } catch {
    return no('url_invalida');
  }
  if (url.username !== '' || url.password !== '' || autoridad.includes('@'))
    return no('credenciales_en_url');
  if (url.hash !== '') return no('fragmento');

  const host = url.hostname;
  if (host === '') return no('host_vacio');
  const puerto = url.port === '' ? null : Number(url.port);

  if (host.startsWith('[')) {
    const ip = host.slice(1, -1);
    return clasificarIp(ip) === 'publica'
      ? { ok: true, host: ip, puerto, ip }
      : no('ip_no_permitida');
  }
  if (ipv4ABytes(host)) {
    // El parser WHATWG ya normalizó formas como `2130706433` o `0x7f.1` a `a.b.c.d`.
    return clasificarIp(host) === 'publica'
      ? { ok: true, host, puerto, ip: host }
      : no('ip_no_permitida');
  }
  if (host === 'localhost' || host.endsWith('.localhost')) return no('host_no_permitido');
  return { ok: true, host, puerto, ip: null };
}
