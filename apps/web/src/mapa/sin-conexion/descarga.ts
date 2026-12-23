import type { CopiaZona } from '../zona.js';
import { claveZona } from '../zonas.js';
import type { AlmacenMapa, MetadatosMapa } from './almacen.js';

export type MotivoDescarga = 'red' | 'respuesta' | 'incompleto' | 'sin_espacio' | 'cancelada';

export class ErrorDescarga extends Error {
  constructor(readonly motivo: MotivoDescarga) {
    super(motivo);
    this.name = 'ErrorDescarga';
  }
}

/** `total` ausente = no se conoce el tamaño: la barra es indeterminada, nunca «NaN%». */
export interface Progreso {
  readonly recibido: number;
  readonly total?: number;
}

export interface Remoto {
  readonly tam?: number;
  readonly etag?: string;
  readonly lastModified?: string;
}

export interface Cuota {
  readonly quota?: number;
  readonly usage?: number;
}

export interface OpcionesDescarga {
  readonly url: string;
  readonly copia?: CopiaZona | undefined;
  readonly almacen: AlmacenMapa;
  readonly onProgreso?: (p: Progreso) => void;
  readonly signal?: AbortSignal;
  readonly fetchFn?: typeof fetch;
  readonly estimar?: () => Promise<Cuota | undefined>;
}

const MARGEN_ESPACIO = 1.1;

function longitud(valor: string | null): number | undefined {
  if (valor === null) return undefined;
  const n = Number(valor);
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

function leerCabeceras(r: Response): Remoto {
  const etag = r.headers.get('etag');
  const lastModified = r.headers.get('last-modified');
  // Con `Content-Encoding` el largo no es el de los bytes que se reciben: no sirve para verificar.
  const comprimido = (r.headers.get('content-encoding') ?? 'identity') !== 'identity';
  const tam = comprimido ? undefined : longitud(r.headers.get('content-length'));
  return {
    ...(tam === undefined ? {} : { tam }),
    ...(etag === null ? {} : { etag }),
    ...(lastModified === null ? {} : { lastModified }),
  };
}

/** `HEAD` para conocer tamaño y versión; si falla o no responde, no se sabe nada (`{}`). */
export async function sondearRemoto(
  url: string,
  fetchFn: typeof fetch = fetch,
  signal?: AbortSignal,
): Promise<Remoto> {
  try {
    const r = await fetchFn(url, {
      method: 'HEAD',
      cache: 'no-store',
      ...(signal ? { signal } : {}),
    });
    return r.ok ? leerCabeceras(r) : {};
  } catch {
    return {};
  }
}

async function cuotaDelNavegador(): Promise<Cuota | undefined> {
  try {
    return await navigator.storage?.estimate?.();
  } catch {
    return undefined;
  }
}

/**
 * Baja el archivo completo con una petición normal (`200 OK`, sin `Range`) y lo entrega al almacén
 * por trozos. Si algo sale mal no queda nada guardado como si estuviera completo.
 */
export async function descargarMapa(op: OpcionesDescarga): Promise<MetadatosMapa> {
  const { url, almacen, onProgreso, signal } = op;
  const fetchFn = op.fetchFn ?? fetch;
  const estimar = op.estimar ?? cuotaDelNavegador;
  const senal = signal ? { signal } : {};

  const previo = await sondearRemoto(url, fetchFn, signal);
  if (previo.tam !== undefined) {
    const cuota = await estimar();
    if (
      cuota?.quota !== undefined &&
      cuota.usage !== undefined &&
      cuota.quota - cuota.usage < previo.tam * MARGEN_ESPACIO
    )
      throw new ErrorDescarga('sin_espacio');
  }

  let respuesta: Response;
  try {
    respuesta = await fetchFn(url, { cache: 'no-store', ...senal });
  } catch {
    throw new ErrorDescarga(signal?.aborted ? 'cancelada' : 'red');
  }
  // Un 206 sería solo un pedazo del archivo: la descarga completa exige 200.
  if (respuesta.status !== 200) throw new ErrorDescarga('respuesta');

  const remoto = leerCabeceras(respuesta);
  const total = remoto.tam ?? previo.tam;
  const emitir = (recibido: number) =>
    onProgreso?.({ recibido, ...(total === undefined ? {} : { total }) });

  const escritor = await almacen.abrirEscritor(op.copia?.clave);
  let recibido = 0;
  try {
    emitir(0);
    if (respuesta.body) {
      const lector = respuesta.body.getReader();
      for (;;) {
        const { done, value } = await lector.read();
        if (done) break;
        if (signal?.aborted) throw new ErrorDescarga('cancelada');
        await escritor.escribir(value);
        recibido += value.byteLength;
        emitir(recibido);
      }
    } else {
      const todo = new Uint8Array(await respuesta.arrayBuffer());
      await escritor.escribir(todo);
      recibido = todo.byteLength;
      emitir(recibido);
    }
    if (signal?.aborted) throw new ErrorDescarga('cancelada');
    if (
      (op.copia && recibido !== op.copia.bytes) ||
      (total !== undefined && remoto.tam !== undefined && recibido !== total)
    )
      throw new ErrorDescarga('incompleto');
    const etag = remoto.etag ?? previo.etag;
    const lastModified = remoto.lastModified ?? previo.lastModified;
    const zona = op.copia;
    const meta = await escritor.cerrar({
      ...(zona
        ? {
            municipalidadId: zona.municipalidadId,
            version: zona.version,
            bbox: zona.bbox,
            nombre: zona.nombre,
          }
        : {}),
      url,
      guardadoEn: Date.now(),
      ...(etag === undefined ? {} : { etag }),
      ...(lastModified === undefined ? {} : { lastModified }),
    });
    if (zona) {
      for (const anterior of await almacen.listar().catch(() => [])) {
        if (
          anterior.municipalidadId === zona.municipalidadId &&
          anterior.version !== undefined &&
          anterior.version < zona.version
        )
          await almacen
            .borrar(claveZona(zona.municipalidadId, anterior.version))
            .catch(() => undefined);
      }
    }
    return meta;
  } catch (error) {
    await escritor.abortar().catch(() => undefined);
    if (error instanceof ErrorDescarga) throw error;
    if (signal?.aborted) throw new ErrorDescarga('cancelada');
    if (error instanceof Error && error.name === 'QuotaExceededError')
      throw new ErrorDescarga('sin_espacio');
    throw error instanceof Error && error.name === 'ErrorAlmacen'
      ? error
      : new ErrorDescarga('red');
  }
}

/**
 * ¿Cambió el archivo remoto desde que se guardó? `undefined` si no se puede saber (sin red, sin
 * cabeceras): en ese caso no se avisa nada.
 */
export async function remotoCambio(
  meta: MetadatosMapa,
  fetchFn: typeof fetch = fetch,
): Promise<boolean | undefined> {
  const r = await sondearRemoto(meta.url, fetchFn);
  if (r.etag !== undefined && meta.etag !== undefined) return r.etag !== meta.etag;
  if (r.lastModified !== undefined && meta.lastModified !== undefined)
    return r.lastModified !== meta.lastModified;
  if (r.tam !== undefined) return r.tam !== meta.tam;
  return undefined;
}
