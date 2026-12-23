// @vitest-environment happy-dom
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AlmacenMapa, MetadatosMapa } from './sin-conexion/almacen.js';
import type { ConfigMapa } from './zona.js';

const orden: string[] = [];
const protocoloFalso = { id: 'unico' };

vi.mock('./protocolo.js', () => ({
  protocoloPmtiles: () => protocoloFalso,
  centroDelArchivo: (url: string) => {
    orden.push(`centro:${url}`);
    return Promise.resolve({ lng: -77.04, lat: -12.05, zoom: 14 });
  },
}));

vi.mock('./sin-conexion/copia.js', () => ({
  usarCopiaLocal: (_p: unknown, url: string) => orden.push(`copia:usar:${url}`),
  quitarCopiaLocal: (_p: unknown, url: string) => orden.push(`copia:quitar:${url}`),
}));

let copiaGuardada: { blob: Blob; meta: MetadatosMapa } | undefined;
const almacenFalso = (): AlmacenMapa => ({
  tipo: 'indexeddb',
  listar: async () => [],
  leer: () => {
    orden.push('almacen:leer');
    return Promise.resolve(copiaGuardada);
  },
  abrirEscritor: () => Promise.reject(new Error('no se usa')),
  borrar: () => Promise.resolve(),
});

vi.mock('./sin-conexion/almacen.js', () => ({
  crearAlmacen: () => {
    orden.push('almacen:crear');
    return Promise.resolve(almacenFalso());
  },
}));

import { useFuenteMapa } from './useFuenteMapa.js';

const REAL: ConfigMapa = {
  modo: 'real',
  pmtilesUrl: '/mapas/zona.pmtiles',
};

beforeEach(() => {
  orden.length = 0;
  copiaGuardada = undefined;
});

afterEach(() => {
  cleanup();
});

describe('useFuenteMapa (FR-003)', () => {
  it('FR-003: en modo demo está listo de inmediato y no abre el almacén', () => {
    const { result } = renderHook(() => useFuenteMapa({ modo: 'demo' }));
    expect(result.current.listo).toBe(true);
    expect(orden).toEqual([]);
  });

  it('FR-003: con copia guardada llama a usarCopiaLocal antes de marcar listo', async () => {
    copiaGuardada = {
      blob: new Blob([new Uint8Array(8)]),
      meta: { url: '/mapas/zona.pmtiles', tam: 8, guardadoEn: 10 },
    };
    const eventos: string[] = [];
    const { result } = renderHook(() => {
      const f = useFuenteMapa(REAL);
      if (f.listo && !eventos.includes('hook:listo')) {
        orden.push('hook:listo');
        eventos.push('hook:listo');
      }
      return f;
    });

    expect(result.current.listo).toBe(false);
    await waitFor(() => expect(result.current.listo).toBe(true));

    const idxUsar = orden.indexOf('copia:usar:/mapas/zona.pmtiles');
    const idxListo = orden.indexOf('hook:listo');
    expect(idxUsar).toBeGreaterThanOrEqual(0);
    expect(idxUsar).toBeLessThan(idxListo);
    expect(result.current.guardado).toEqual(copiaGuardada.meta);
    expect(result.current.centro).toEqual({ lng: -77.04, lat: -12.05, zoom: 14 });
  });

  it('FR-003: guardarCopia y borrarCopia actualizan el Protocol e incrementan la versión', async () => {
    const { result } = renderHook(() => useFuenteMapa(REAL));
    await waitFor(() => expect(result.current.listo).toBe(true));
    const v0 = result.current.version;

    const meta: MetadatosMapa = { url: '/mapas/zona.pmtiles', tam: 4, guardadoEn: 20 };
    act(() => {
      result.current.guardarCopia(new Blob([new Uint8Array(4)]), meta);
    });
    expect(result.current.guardado).toEqual(meta);
    expect(result.current.version).toBe(v0 + 1);
    expect(orden).toContain('copia:usar:/mapas/zona.pmtiles');

    act(() => {
      result.current.borrarCopia();
    });
    expect(result.current.guardado).toBeUndefined();
    expect(result.current.version).toBe(v0 + 2);
    expect(orden).toContain('copia:quitar:/mapas/zona.pmtiles');
  });
});
