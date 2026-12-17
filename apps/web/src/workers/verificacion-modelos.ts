/**
 * Descarga y verificación de modelos (T025; FR-008; D-36).
 * La huella se compara con el manifiesto incluido en el JavaScript, nunca con un archivo
 * servido aparte. Solo se acepta el propio origen. Los bytes verificados van a Cache Storage.
 */

export class ErrorModelo extends Error {
  override readonly name = 'ErrorModelo';
  readonly motivo: 'huella_invalida' | 'modelo_no_carga';

  constructor(motivo: 'huella_invalida' | 'modelo_no_carga') {
    super(motivo);
    this.motivo = motivo;
  }
}

export function nombreCacheModelos(version: string): string {
  return `modelos-v${version}`;
}

/** Resuelve la URL del modelo y rechaza cualquier origen distinto del de la página. */
export function urlModeloDelOrigen(archivo: string, origenPagina: string): URL {
  const base = new URL(origenPagina);
  const url =
    archivo.includes('://') || archivo.startsWith('//')
      ? new URL(archivo, base)
      : new URL(`/modelos/${archivo.replace(/^\/+/, '')}`, base);
  if (url.origin !== base.origin) throw new ErrorModelo('modelo_no_carga');
  return url;
}

export async function sha256Hex(bytes: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

interface CacheModelos {
  match(pedido: RequestInfo | URL): Promise<Response | undefined>;
  put(pedido: RequestInfo | URL, respuesta: Response): Promise<void>;
}

interface CachesModelos {
  open(nombre: string): Promise<CacheModelos>;
}

export interface OpcionesCargaModelo<T> {
  readonly modelo: { readonly archivo: string; readonly sha256: string };
  readonly origenPagina: string;
  readonly versionCache: string;
  readonly fetchFn?: typeof fetch;
  readonly caches?: CachesModelos;
  readonly cargarSesion: (bytes: Uint8Array) => Promise<T>;
}

async function bytesVerificados(bytes: ArrayBuffer, sha256: string): Promise<Uint8Array> {
  if ((await sha256Hex(bytes)) !== sha256) throw new ErrorModelo('huella_invalida');
  return new Uint8Array(bytes);
}

/**
 * Devuelve la sesión solo si los bytes pasan la huella del manifiesto.
 * Una entrada en caché también se vuelve a verificar antes de cargarse.
 */
export async function cargarModeloVerificado<T>(opciones: OpcionesCargaModelo<T>): Promise<T> {
  const url = urlModeloDelOrigen(opciones.modelo.archivo, opciones.origenPagina);
  const nombre = nombreCacheModelos(opciones.versionCache);
  const cache = opciones.caches ? await opciones.caches.open(nombre) : undefined;

  const enCache = cache ? await cache.match(url.href) : undefined;
  if (enCache) {
    const bytes = await bytesVerificados(await enCache.arrayBuffer(), opciones.modelo.sha256);
    return opciones.cargarSesion(bytes);
  }

  const pedir = opciones.fetchFn ?? fetch;
  let respuesta: Response;
  try {
    respuesta = await pedir(url.href);
  } catch {
    throw new ErrorModelo('modelo_no_carga');
  }
  if (!respuesta.ok) throw new ErrorModelo('modelo_no_carga');
  const crudos = await respuesta.arrayBuffer();
  const bytes = await bytesVerificados(crudos, opciones.modelo.sha256);
  if (cache) {
    await cache.put(
      url.href,
      new Response(bytes.slice(), { headers: { 'Content-Type': 'application/octet-stream' } }),
    );
  }
  return opciones.cargarSesion(bytes);
}
