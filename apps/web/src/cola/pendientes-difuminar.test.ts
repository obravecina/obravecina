import { numeroVigente } from '@obravecina/domain';
import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it, vi } from 'vitest';
import { abrirBd, ALMACEN_COLA_ENVIO } from '../dispositivo/token.js';
import { listar } from './cola.js';
import {
  ALMACEN_PENDIENTES,
  guardarPendiente,
  listarPendientes,
  reintentarPendientes,
  vencerPendientes,
  type AlmacenOpfs,
} from './pendientes-difuminar.js';

/**
 * T023: la foto original va a OPFS y nunca a la galería ni a `cola_envio`; reintenta
 * cuando los modelos vuelven; a las horas de `difuminado.pendiente_max_horas` se borra
 * y emite el aviso (FR-007).
 */

const MAX_HORAS = numeroVigente('difuminado.pendiente_max_horas');
const CAPTURA = new Date('2026-12-17T12:00:00Z');
const ORIGINAL = new Uint8Array([0xff, 0xd8, 0xff, 0x11, 0x22, 0x33, 0x44]);

class ArchivoMemoria {
  constructor(public bytes: Uint8Array) {}
  async getFile(): Promise<File> {
    return new File([this.bytes], 'pendiente');
  }
  async createWritable() {
    const archivo = this;
    const trozos: Uint8Array[] = [];
    return {
      async write(dato: BufferSource | Blob) {
        if (dato instanceof Blob) trozos.push(new Uint8Array(await dato.arrayBuffer()));
        else if (ArrayBuffer.isView(dato))
          trozos.push(new Uint8Array(dato.buffer, dato.byteOffset, dato.byteLength));
        else trozos.push(new Uint8Array(dato));
      },
      async close() {
        const total = trozos.reduce((n, t) => n + t.byteLength, 0);
        const bytes = new Uint8Array(total);
        let i = 0;
        for (const t of trozos) {
          bytes.set(t, i);
          i += t.byteLength;
        }
        archivo.bytes = bytes;
      },
    };
  }
}

class DirMemoria implements AlmacenOpfs {
  readonly archivos = new Map<string, ArchivoMemoria>();
  readonly dirs = new Map<string, DirMemoria>();

  async getDirectoryHandle(nombre: string, opciones?: { create?: boolean }): Promise<DirMemoria> {
    const existente = this.dirs.get(nombre);
    if (existente) return existente;
    if (!opciones?.create) throw new DOMException('no está', 'NotFoundError');
    const nuevo = new DirMemoria();
    this.dirs.set(nombre, nuevo);
    return nuevo;
  }

  async getFileHandle(nombre: string, opciones?: { create?: boolean }): Promise<ArchivoMemoria> {
    const existente = this.archivos.get(nombre);
    if (existente) return existente;
    if (!opciones?.create) throw new DOMException('no está', 'NotFoundError');
    const nuevo = new ArchivoMemoria(new Uint8Array());
    this.archivos.set(nombre, nuevo);
    return nuevo;
  }

  async removeEntry(nombre: string): Promise<void> {
    this.archivos.delete(nombre);
    this.dirs.delete(nombre);
  }

  async *keys(): AsyncIterable<string> {
    yield* this.archivos.keys();
    yield* this.dirs.keys();
  }
}

async function filas(fabrica: IDBFactory, almacen: string): Promise<unknown[]> {
  const bd = await abrirBd(fabrica);
  try {
    if (!bd.objectStoreNames.contains(almacen)) return [];
    return await new Promise((resolver, rechazar) => {
      const pedido = bd.transaction(almacen, 'readonly').objectStore(almacen).getAll();
      pedido.onsuccess = () => resolver(pedido.result as unknown[]);
      pedido.onerror = () => rechazar(pedido.error);
    });
  } finally {
    bd.close();
  }
}

function fotoOriginal(): Blob {
  return new Blob([ORIGINAL], { type: 'image/jpeg' });
}

describe('FR-007: foto pendiente sin difuminar', () => {
  it('FR-007: la foto original va a OPFS y nunca a la galería ni a cola_envio', async () => {
    const fabrica = new IDBFactory();
    const opfs = new DirMemoria();
    const id = await guardarPendiente(
      {
        puntoCodigo: 'K7MPQ2RX',
        capturadaEn: CAPTURA,
        foto: fotoOriginal(),
        ultimoError: 'modelo_no_carga',
      },
      { fabrica, opfs },
    );

    const pendientes = opfs.dirs.get('pendientes');
    expect(pendientes).toBeDefined();
    const archivo = pendientes?.archivos.get(id);
    expect(archivo).toBeDefined();
    expect([...(archivo?.bytes ?? [])]).toEqual([...ORIGINAL]);

    const registros = await filas(fabrica, ALMACEN_PENDIENTES);
    expect(registros).toHaveLength(1);
    expect(registros[0]).toMatchObject({
      id,
      punto_codigo: 'K7MPQ2RX',
      capturada_en: CAPTURA.toISOString(),
      intentos: 0,
    });

    expect(await filas(fabrica, ALMACEN_COLA_ENVIO)).toEqual([]);
    expect(await listar(fabrica)).toEqual([]);
    // La foto no se ofrece como descarga ni queda en un almacén visible de la galería.
    expect(opfs.archivos.size).toBe(0);
    const visibles = await listarPendientes({ fabrica, opfs });
    expect(visibles).toHaveLength(1);
    expect(visibles[0]?.id).toBe(id);
  });

  it('FR-007: reintenta cuando los modelos vuelven y saca la foto de pendientes', async () => {
    const fabrica = new IDBFactory();
    const opfs = new DirMemoria();
    const id = await guardarPendiente(
      {
        puntoCodigo: 'K7MPQ2RX',
        capturadaEn: CAPTURA,
        foto: fotoOriginal(),
        ultimoError: 'huella_invalida',
      },
      { fabrica, opfs },
    );

    const fallar = vi.fn(async () => {
      throw new Error('modelo_no_carga');
    });
    const primer = await reintentarPendientes(fallar, { fabrica, opfs, ahora: CAPTURA });
    expect(primer.difuminadas).toEqual([]);
    expect(primer.siguen).toBe(1);
    const despuesFallo = await listarPendientes({ fabrica, opfs });
    expect(despuesFallo[0]).toMatchObject({ id, intentos: 1 });
    expect(opfs.dirs.get('pendientes')?.archivos.has(id)).toBe(true);

    const protegida = new Blob([new Uint8Array([9, 9, 9])], { type: 'image/webp' });
    const ok = vi.fn(async (foto: Blob) => {
      const bytes = new Uint8Array(await foto.arrayBuffer());
      expect([...bytes]).toEqual([...ORIGINAL]);
      return {
        foto: protegida,
        zonasAuto: 2,
        zonasVecino: 0,
        versionDetectoresTel: 'caras-2023mar',
      };
    });
    const segundo = await reintentarPendientes(ok, { fabrica, opfs, ahora: CAPTURA });
    expect(segundo.difuminadas).toHaveLength(1);
    expect(segundo.difuminadas[0]?.id).toBe(id);
    expect(segundo.difuminadas[0]?.foto).toBe(protegida);
    expect(await listarPendientes({ fabrica, opfs })).toEqual([]);
    expect(opfs.dirs.get('pendientes')?.archivos.has(id) ?? false).toBe(false);
    expect(await listar(fabrica)).toEqual([]);
  });

  it('FR-007: a las horas de difuminado.pendiente_max_horas se borra y emite el aviso', async () => {
    const fabrica = new IDBFactory();
    const opfs = new DirMemoria();
    const id = await guardarPendiente(
      {
        puntoCodigo: 'K7MPQ2RX',
        capturadaEn: CAPTURA,
        foto: fotoOriginal(),
        ultimoError: 'fallo_deteccion',
      },
      { fabrica, opfs },
    );

    const casi = new Date(CAPTURA.getTime() + MAX_HORAS * 3_600_000 - 1);
    const antes = await vencerPendientes(casi, MAX_HORAS, { fabrica, opfs });
    expect(antes.borradas).toBe(0);
    expect(antes.aviso).toBe(false);
    expect(await listarPendientes({ fabrica, opfs })).toHaveLength(1);

    const limite = new Date(CAPTURA.getTime() + MAX_HORAS * 3_600_000);
    const despues = await vencerPendientes(limite, MAX_HORAS, { fabrica, opfs });
    expect(despues.borradas).toBe(1);
    expect(despues.aviso).toBe(true);
    expect(await listarPendientes({ fabrica, opfs })).toEqual([]);
    expect(opfs.dirs.get('pendientes')?.archivos.has(id) ?? false).toBe(false);
    expect(await filas(fabrica, ALMACEN_PENDIENTES)).toEqual([]);
  });
});
