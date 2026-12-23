import type { BboxZona } from '@obravecina/domain';
export const CLAVE_RESPALDO = 'actual';
/**
 * Dónde se guarda el `.pmtiles` descargado a propósito (opt-in): OPFS si de verdad funciona
 * (se sondea al ejecutar: Safari puede tener `getDirectory` y no `createWritable`) y, si no,
 * IndexedDB. Un mapa solo cuenta como guardado si su metadato se escribió al final y el tamaño del
 * archivo coincide: una descarga cortada nunca se abre como si estuviera completa.
 */

export interface MetadatosMapa {
  readonly municipalidadId?: string;
  readonly version?: number;
  readonly nombre?: string;
  readonly bbox?: BboxZona;
  readonly url: string;
  /** Bytes realmente guardados. */
  readonly tam: number;
  readonly etag?: string;
  readonly lastModified?: string;
  readonly guardadoEn: number;
}

export interface MapaGuardado {
  readonly blob: Blob;
  readonly meta: MetadatosMapa;
}

export type DatosCierre = Omit<MetadatosMapa, 'tam'>;

export interface Escritor {
  escribir(trozo: Uint8Array): Promise<void>;
  cerrar(datos: DatosCierre): Promise<MetadatosMapa>;
  abortar(): Promise<void>;
}

export interface AlmacenMapa {
  readonly tipo: 'opfs' | 'indexeddb';
  leer(clave?: string): Promise<MapaGuardado | undefined>;
  listar(): Promise<MetadatosMapa[]>;
  abrirEscritor(clave?: string): Promise<Escritor>;
  borrar(clave?: string): Promise<void>;
}

export type MotivoAlmacen = 'sin_soporte' | 'sin_espacio' | 'incompleto';

export class ErrorAlmacen extends Error {
  constructor(readonly motivo: MotivoAlmacen) {
    super(motivo);
    this.name = 'ErrorAlmacen';
  }
}

function archivos(clave: string) {
  const base = clave === CLAVE_RESPALDO ? 'mapa' : clave;
  return { archivo: base + '.pmtiles', metadatos: base + '.json' };
}

// --- OPFS ---------------------------------------------------------------------------------

/** Lo mínimo de la API de OPFS que se usa (y que las pruebas simulan). */
export interface EscribibleOpfs {
  write(datos: Uint8Array): Promise<void>;
  close(): Promise<void>;
  abort?(): Promise<void>;
}
export interface ArchivoOpfs {
  getFile(): Promise<File>;
  createWritable?: () => Promise<EscribibleOpfs>;
}
export interface DirectorioOpfs {
  keys(): AsyncIterable<string>;
  getFileHandle(nombre: string, opciones?: { create?: boolean }): Promise<ArchivoOpfs>;
  removeEntry(nombre: string): Promise<void>;
}

const ignorar = (): void => undefined;

async function escribirTexto(dir: DirectorioOpfs, nombre: string, texto: string): Promise<void> {
  const h = await dir.getFileHandle(nombre, { create: true });
  if (typeof h.createWritable !== 'function') throw new ErrorAlmacen('sin_soporte');
  const w = await h.createWritable();
  await w.write(new TextEncoder().encode(texto));
  await w.close();
}

/** Solo borra el archivo de datos y el metadato: nunca recorre ni borra nada más del origen. */
async function quitarArchivos(dir: DirectorioOpfs, clave: string): Promise<void> {
  await dir.removeEntry(archivos(clave).metadatos).catch(ignorar);
  await dir.removeEntry(archivos(clave).archivo).catch(ignorar);
}

export function almacenOpfs(dir: DirectorioOpfs): AlmacenMapa {
  return {
    tipo: 'opfs',
    async listar() {
      const lista: MetadatosMapa[] = [];
      for await (const nombre of dir.keys()) {
        if (!/^(mapa|zona-[\w-]+-v\d+)\.json$/.test(nombre)) continue;
        const copia = await this.leer(
          nombre === 'mapa.json' ? CLAVE_RESPALDO : nombre.slice(0, -5),
        );
        if (copia) lista.push(copia.meta);
      }
      return lista;
    },
    async leer(clave = CLAVE_RESPALDO) {
      try {
        const meta = JSON.parse(
          await (await (await dir.getFileHandle(archivos(clave).metadatos)).getFile()).text(),
        ) as MetadatosMapa;
        const archivo = await (await dir.getFileHandle(archivos(clave).archivo)).getFile();
        if (archivo.size !== meta.tam || meta.tam <= 0) {
          await quitarArchivos(dir, clave);
          return undefined;
        }
        return { blob: archivo, meta };
      } catch {
        return undefined;
      }
    },
    async abrirEscritor(clave = CLAVE_RESPALDO) {
      // Sin metadato no hay mapa guardado: una descarga cortada queda invisible.
      await quitarArchivos(dir, clave);
      const h = await dir.getFileHandle(archivos(clave).archivo, { create: true });
      if (typeof h.createWritable !== 'function') throw new ErrorAlmacen('sin_soporte');
      const w = await h.createWritable();
      let escritos = 0;
      return {
        async escribir(trozo) {
          await w.write(trozo);
          escritos += trozo.byteLength;
        },
        async cerrar(datos) {
          await w.close();
          // Sin `move()`: se comprueba el tamaño final y solo entonces se escribe el metadato.
          const tam = (await h.getFile()).size;
          if (tam !== escritos || tam === 0) {
            await quitarArchivos(dir, clave);
            throw new ErrorAlmacen('incompleto');
          }
          const meta: MetadatosMapa = { ...datos, tam };
          await escribirTexto(dir, archivos(clave).metadatos, JSON.stringify(meta));
          return meta;
        },
        async abortar() {
          await w.abort?.().catch(ignorar);
          await quitarArchivos(dir, clave);
        },
      };
    },
    borrar: (clave = CLAVE_RESPALDO) => quitarArchivos(dir, clave),
  };
}

/** Prueba de verdad que OPFS escribe (no basta con que exista `getDirectory`). */
export async function sondearOpfs(
  obtener: () => Promise<DirectorioOpfs> = () =>
    (navigator.storage.getDirectory as () => Promise<unknown>)() as Promise<DirectorioOpfs>,
): Promise<DirectorioOpfs | undefined> {
  try {
    const dir = await obtener();
    const h = await dir.getFileHandle('.sonda', { create: true });
    if (typeof h.createWritable !== 'function') return undefined;
    const w = await h.createWritable();
    await w.write(new Uint8Array([1]));
    await w.close();
    await dir.removeEntry('.sonda').catch(ignorar);
    return dir;
  } catch {
    return undefined;
  }
}

// --- IndexedDB ----------------------------------------------------------------------------

const BD = 'obravecina-mapa';
const TIENDA = 'mapa';

function abrirBd(fabrica: IDBFactory): Promise<IDBDatabase> {
  return new Promise((resolver, rechazar) => {
    const pedido = fabrica.open(BD, 1);
    pedido.onupgradeneeded = () => pedido.result.createObjectStore(TIENDA);
    pedido.onsuccess = () => resolver(pedido.result);
    pedido.onerror = () => rechazar(pedido.error);
  });
}

async function transaccion<T>(
  fabrica: IDBFactory,
  modo: IDBTransactionMode,
  accion: (tienda: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const bd = await abrirBd(fabrica);
  try {
    return await new Promise<T>((resolver, rechazar) => {
      const tx = bd.transaction(TIENDA, modo);
      const pedido = accion(tx.objectStore(TIENDA));
      tx.oncomplete = () => resolver(pedido.result);
      tx.onerror = () => rechazar(tx.error);
      tx.onabort = () => rechazar(tx.error);
    });
  } finally {
    bd.close();
  }
}

interface RegistroIdb {
  readonly blob: Blob;
  readonly meta: MetadatosMapa;
}

export function almacenIndexedDb(fabrica: IDBFactory): AlmacenMapa {
  return {
    tipo: 'indexeddb',
    async listar() {
      const registros = await transaccion<RegistroIdb[]>(fabrica, 'readonly', (t) => t.getAll());
      return registros
        .filter((r) => r.blob.size === r.meta.tam && r.meta.tam > 0)
        .map((r) => r.meta);
    },
    async leer(clave = CLAVE_RESPALDO) {
      try {
        const r = await transaccion<RegistroIdb | undefined>(fabrica, 'readonly', (t) =>
          t.get(clave),
        );
        if (!r || r.blob.size !== r.meta.tam || r.meta.tam <= 0) return undefined;
        return { blob: r.blob, meta: r.meta };
      } catch {
        return undefined;
      }
    },
    async abrirEscritor(clave = CLAVE_RESPALDO) {
      // Los trozos se juntan en memoria y el `Blob` se arma al final, en una sola escritura.
      const trozos: Uint8Array[] = [];
      let escritos = 0;
      return {
        escribir(trozo) {
          trozos.push(trozo);
          escritos += trozo.byteLength;
          return Promise.resolve();
        },
        async cerrar(datos) {
          if (escritos === 0) throw new ErrorAlmacen('incompleto');
          const meta: MetadatosMapa = { ...datos, tam: escritos };
          const blob = new Blob(trozos as BlobPart[], { type: 'application/octet-stream' });
          trozos.length = 0;
          try {
            await transaccion(fabrica, 'readwrite', (t) => t.put({ blob, meta }, clave));
          } catch (error) {
            if (error instanceof DOMException && error.name === 'QuotaExceededError')
              throw new ErrorAlmacen('sin_espacio');
            throw error;
          }
          return meta;
        },
        abortar() {
          trozos.length = 0;
          return Promise.resolve();
        },
      };
    },
    async borrar(clave = CLAVE_RESPALDO) {
      await transaccion(fabrica, 'readwrite', (t) => t.delete(clave)).catch(ignorar);
    },
  };
}

/** OPFS si funciona de verdad; si no, IndexedDB; si tampoco hay, `undefined` (no se ofrece guardar). */
export async function crearAlmacen(): Promise<AlmacenMapa | undefined> {
  const dir = await sondearOpfs();
  if (dir) return almacenOpfs(dir);
  if (typeof indexedDB !== 'undefined') return almacenIndexedDb(indexedDB);
  return undefined;
}
