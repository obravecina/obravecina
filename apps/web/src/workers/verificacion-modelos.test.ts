import { modelosVigentes } from '@obravecina/edge-blur';
import { describe, expect, it, vi } from 'vitest';
import {
  ErrorModelo,
  cargarModeloVerificado,
  nombreCacheModelos,
  urlModeloDelOrigen,
} from './verificacion-modelos.js';

/**
 * T022: un modelo con otra huella se rechaza antes de cargarse; un modelo servido desde
 * otro origen se rechaza (FR-008). Los modelos verificados quedan en Cache Storage
 * `modelos-v<n>` (data-model.md, teléfono).
 */

const ORIGEN = 'https://obravecina.example';
const VERSION = '1';

async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const copia = new Uint8Array(bytes.byteLength);
  copia.set(bytes);
  const digest = await crypto.subtle.digest('SHA-256', copia);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

class CacheMemoria {
  readonly entradas = new Map<string, Response>();
  async match(pedido: RequestInfo | URL): Promise<Response | undefined> {
    const clave =
      typeof pedido === 'string' ? pedido : pedido instanceof URL ? pedido.href : pedido.url;
    const guardada = this.entradas.get(clave);
    return guardada?.clone();
  }
  async put(pedido: RequestInfo | URL, respuesta: Response): Promise<void> {
    const clave =
      typeof pedido === 'string' ? pedido : pedido instanceof URL ? pedido.href : pedido.url;
    this.entradas.set(clave, respuesta.clone());
  }
}

class CachesMemoria {
  readonly almacenes = new Map<string, CacheMemoria>();
  abiertas: string[] = [];
  async open(nombre: string): Promise<CacheMemoria> {
    this.abiertas.push(nombre);
    const existente = this.almacenes.get(nombre);
    if (existente) return existente;
    const nuevo = new CacheMemoria();
    this.almacenes.set(nombre, nuevo);
    return nuevo;
  }
}

function fetchDe(bytes: Uint8Array, urlEsperada: string) {
  return vi.fn(async (entrada: RequestInfo | URL) => {
    const url =
      typeof entrada === 'string' ? entrada : entrada instanceof URL ? entrada.href : entrada.url;
    expect(url).toBe(urlEsperada);
    expect(new URL(url).origin).toBe(ORIGEN);
    return new Response(bytes.slice(), { status: 200 });
  });
}

describe('FR-008: modelos verificados y servidos desde el propio origen', () => {
  it('FR-008: un modelo con otra huella se rechaza antes de cargarse', async () => {
    const modelo = modelosVigentes[0];
    if (!modelo) throw new Error('manifiesto vacío');
    const bytes = new Uint8Array([1, 2, 3, 4, 5]);
    const huellaReal = await sha256Hex(bytes);
    expect(huellaReal).not.toBe(modelo.sha256);

    const fetchFn = fetchDe(bytes, `${ORIGEN}/modelos/${modelo.archivo}`);
    const caches = new CachesMemoria();
    const cargarSesion = vi.fn();

    await expect(
      cargarModeloVerificado({
        modelo,
        origenPagina: ORIGEN,
        versionCache: VERSION,
        fetchFn,
        caches,
        cargarSesion,
      }),
    ).rejects.toMatchObject({ motivo: 'huella_invalida' });

    expect(cargarSesion).not.toHaveBeenCalled();
    expect(caches.almacenes.get(nombreCacheModelos(VERSION))?.entradas.size ?? 0).toBe(0);
  });

  it('FR-008: un modelo servido desde otro origen se rechaza sin pedirlo', async () => {
    const modelo = modelosVigentes[0];
    if (!modelo) throw new Error('manifiesto vacío');
    const fetchFn = vi.fn();
    const cargarSesion = vi.fn();

    expect(() =>
      urlModeloDelOrigen(`https://cdn.example/modelos/${modelo.archivo}`, ORIGEN),
    ).toThrow(ErrorModelo);

    await expect(
      cargarModeloVerificado({
        modelo: { ...modelo, archivo: `https://cdn.example/${modelo.archivo}` },
        origenPagina: ORIGEN,
        versionCache: VERSION,
        fetchFn,
        caches: new CachesMemoria(),
        cargarSesion,
      }),
    ).rejects.toMatchObject({ motivo: 'modelo_no_carga' });

    expect(fetchFn).not.toHaveBeenCalled();
    expect(cargarSesion).not.toHaveBeenCalled();
  });

  it('FR-008: el modelo con la huella del manifiesto se guarda en Cache Storage modelos-v<n>', async () => {
    const modelo = modelosVigentes.find((m) => m.nombre === 'caras');
    if (!modelo) throw new Error('falta el modelo de caras');
    const bytes = new TextEncoder().encode('onnx-de-prueba');
    const huella = await sha256Hex(bytes);
    const fetchFn = fetchDe(bytes, `${ORIGEN}/modelos/${modelo.archivo}`);
    const caches = new CachesMemoria();
    const sesion = { id: 'sesion' };
    const cargarSesion = vi.fn(async (datos: Uint8Array) => {
      expect([...datos]).toEqual([...bytes]);
      return sesion;
    });

    const cargado = await cargarModeloVerificado({
      modelo: { ...modelo, sha256: huella },
      origenPagina: ORIGEN,
      versionCache: VERSION,
      fetchFn,
      caches,
      cargarSesion,
    });

    expect(cargado).toBe(sesion);
    expect(cargarSesion).toHaveBeenCalledOnce();
    expect(caches.abiertas).toContain(nombreCacheModelos(VERSION));
    expect(nombreCacheModelos(VERSION)).toBe(`modelos-v${VERSION}`);
    const cache = caches.almacenes.get(nombreCacheModelos(VERSION));
    expect(cache?.entradas.size).toBe(1);

    fetchFn.mockClear();
    cargarSesion.mockClear();
    const otra = await cargarModeloVerificado({
      modelo: { ...modelo, sha256: huella },
      origenPagina: ORIGEN,
      versionCache: VERSION,
      fetchFn,
      caches,
      cargarSesion,
    });
    expect(otra).toBe(sesion);
    expect(fetchFn).not.toHaveBeenCalled();
    expect(cargarSesion).toHaveBeenCalledOnce();
  });

  it('FR-008: una entrada en caché con otra huella se descarta y no se carga', async () => {
    const modelo = modelosVigentes[0];
    if (!modelo) throw new Error('manifiesto vacío');
    const buenos = new TextEncoder().encode('modelo-bueno');
    const malos = new TextEncoder().encode('modelo-alterado');
    const huella = await sha256Hex(buenos);
    const caches = new CachesMemoria();
    const cache = await caches.open(nombreCacheModelos(VERSION));
    await cache.put(`${ORIGEN}/modelos/${modelo.archivo}`, new Response(malos.slice()));

    const fetchFn = vi.fn();
    const cargarSesion = vi.fn();
    await expect(
      cargarModeloVerificado({
        modelo: { ...modelo, sha256: huella },
        origenPagina: ORIGEN,
        versionCache: VERSION,
        fetchFn,
        caches,
        cargarSesion,
      }),
    ).rejects.toMatchObject({ motivo: 'huella_invalida' });
    expect(cargarSesion).not.toHaveBeenCalled();
  });
});
