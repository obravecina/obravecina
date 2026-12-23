import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it } from 'vitest';
import {
  almacenIndexedDb,
  almacenOpfs,
  ErrorAlmacen,
  sondearOpfs,
  type AlmacenMapa,
} from './almacen.js';
import { opfsEnMemoria } from './apoyo.js';

const bytes = (...n: number[]) => new Uint8Array(n);
const leerBytes = async (blob: Blob) => [...new Uint8Array(await blob.arrayBuffer())];

async function guardar(almacen: AlmacenMapa, trozos: Uint8Array[]) {
  const e = await almacen.abrirEscritor();
  for (const t of trozos) await e.escribir(t);
  return e.cerrar({ url: '/mapas/zona.pmtiles', guardadoEn: 1, etag: '"v1"' });
}

describe.each([
  ['OPFS', () => almacenOpfs(opfsEnMemoria().dir)],
  ['IndexedDB', () => almacenIndexedDb(new IDBFactory())],
])('almacén %s', (_nombre, crear) => {
  it('FR-017 SC-005 separa zonas, lista bbox y conserva actual', async () => {
    const almacen = crear();
    const base = await guardar(almacen, [bytes(1)]);
    const escritor = await almacen.abrirEscritor('zona-a-v1');
    await escritor.escribir(bytes(2));
    const meta = await escritor.cerrar({
      municipalidadId: 'a',
      version: 1,
      bbox: [0, 0, 1, 1],
      nombre: 'A',
      url: '/mapas/a.pmtiles',
      guardadoEn: 2,
    });
    expect(await almacen.listar()).toEqual(expect.arrayContaining([base, meta]));
    expect((await almacen.leer('actual'))?.meta).toEqual(base);
    expect(await almacen.leer('zona-b-v1')).toBeUndefined();
    await almacen.borrar('zona-a-v1');
    expect(await almacen.listar()).toEqual([base]);
  });
  it('guarda por trozos, lee el mismo contenido y conserva los metadatos', async () => {
    const almacen = crear();
    expect(await almacen.leer()).toBeUndefined();
    const meta = await guardar(almacen, [bytes(1, 2, 3), bytes(4, 5)]);
    expect(meta).toMatchObject({ tam: 5, etag: '"v1"', url: '/mapas/zona.pmtiles' });
    const guardado = await almacen.leer();
    expect(guardado?.meta).toEqual(meta);
    expect(await leerBytes((guardado as { blob: Blob }).blob)).toEqual([1, 2, 3, 4, 5]);
  });

  it('borrar deja el almacén vacío y no falla si ya estaba vacío', async () => {
    const almacen = crear();
    await guardar(almacen, [bytes(9)]);
    await almacen.borrar();
    expect(await almacen.leer()).toBeUndefined();
    await expect(almacen.borrar()).resolves.toBeUndefined();
  });

  it('una descarga abortada no deja un mapa a medias', async () => {
    const almacen = crear();
    const e = await almacen.abrirEscritor();
    await e.escribir(bytes(1, 2));
    await e.abortar();
    expect(await almacen.leer()).toBeUndefined();
  });

  it('guardar de nuevo reemplaza el mapa anterior', async () => {
    const almacen = crear();
    await guardar(almacen, [bytes(1, 1, 1)]);
    await guardar(almacen, [bytes(7)]);
    expect(await leerBytes(((await almacen.leer()) as { blob: Blob }).blob)).toEqual([7]);
  });
});

describe('OPFS: no abre descargas parciales', () => {
  it('sin metadato (descarga cortada) no hay mapa guardado', async () => {
    const { dir } = opfsEnMemoria();
    const almacen = almacenOpfs(dir);
    const e = await almacen.abrirEscritor();
    await e.escribir(bytes(1, 2, 3));
    // Nunca se llama a `cerrar`: el metadato no existe.
    expect(await almacen.leer()).toBeUndefined();
  });

  it('si el tamaño del archivo no coincide con el metadato, se descarta y se limpia', async () => {
    const { dir, archivos } = opfsEnMemoria();
    const almacen = almacenOpfs(dir);
    await guardar(almacen, [bytes(1, 2, 3, 4)]);
    archivos.set('mapa.pmtiles', bytes(1, 2));
    expect(await almacen.leer()).toBeUndefined();
    expect(archivos.has('mapa.pmtiles')).toBe(false);
  });

  it('sin createWritable (Safari) no se puede escribir: lanza sin_soporte', async () => {
    const almacen = almacenOpfs(opfsEnMemoria({ sinCrearEscribible: true }).dir);
    await expect(almacen.abrirEscritor()).rejects.toMatchObject({ motivo: 'sin_soporte' });
    expect(ErrorAlmacen).toBeDefined();
  });
});

describe('sondearOpfs', () => {
  it('devuelve el directorio si escribir funciona', async () => {
    const { dir } = opfsEnMemoria();
    expect(await sondearOpfs(() => Promise.resolve(dir))).toBe(dir);
  });

  it('devuelve undefined si falta createWritable o getDirectory falla', async () => {
    const sin = opfsEnMemoria({ sinCrearEscribible: true }).dir;
    expect(await sondearOpfs(() => Promise.resolve(sin))).toBeUndefined();
    expect(await sondearOpfs(() => Promise.reject(new Error('SecurityError')))).toBeUndefined();
  });
});
