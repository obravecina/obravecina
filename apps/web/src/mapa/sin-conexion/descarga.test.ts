import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it, vi } from 'vitest';
import { almacenIndexedDb, almacenOpfs } from './almacen.js';
import { opfsEnMemoria, respuestaEnTrozos } from './apoyo.js';
import { descargarMapa, remotoCambio, sondearRemoto, type Progreso } from './descarga.js';

const URL_MAPA = '/mapas/zona.pmtiles';
const trozos = () => [new Uint8Array([1, 2, 3]), new Uint8Array([4, 5])];

/** `HEAD` → cabeceras; `GET` → cuerpo en trozos. */
function servidor(opciones: {
  head?: Record<string, string> | 'falla';
  get?: Record<string, string>;
  estado?: number;
  trozos?: Uint8Array[];
}) {
  return vi.fn((_url: string | URL | Request, init?: RequestInit) => {
    if (init?.method === 'HEAD') {
      if (opciones.head === 'falla') return Promise.reject(new TypeError('sin red'));
      return Promise.resolve(new Response(null, { headers: opciones.head ?? {} }));
    }
    return Promise.resolve(
      respuestaEnTrozos(opciones.trozos ?? trozos(), opciones.get ?? {}, opciones.estado ?? 200),
    );
  }) as unknown as typeof fetch & ReturnType<typeof vi.fn>;
}

describe('descargarMapa', () => {
  it('baja con 200 (sin Range), reporta el avance y guarda tamaño, etag y fecha', async () => {
    const fetchFn = servidor({
      head: {
        'content-length': '5',
        etag: '"abc"',
        'last-modified': 'Mon, 01 Jan 2026 00:00:00 GMT',
      },
      get: { 'content-length': '5', etag: '"abc"' },
    });
    const almacen = almacenOpfs(opfsEnMemoria().dir);
    const avances: Progreso[] = [];
    const meta = await descargarMapa({
      url: URL_MAPA,
      almacen,
      fetchFn,
      estimar: () => Promise.resolve({ quota: 1e9, usage: 0 }),
      onProgreso: (p) => avances.push(p),
    });
    expect(meta).toMatchObject({
      tam: 5,
      etag: '"abc"',
      lastModified: 'Mon, 01 Jan 2026 00:00:00 GMT',
    });
    expect(avances.at(-1)).toEqual({ recibido: 5, total: 5 });
    const get = fetchFn.mock.calls.find(([, i]) => i?.method !== 'HEAD');
    expect(get?.[1]?.cache).toBe('no-store');
    expect(new Headers(get?.[1]?.headers).has('range')).toBe(false);
    expect((await almacen.leer())?.meta.tam).toBe(5);
  });

  it('sin Content-Length (HEAD y GET): el progreso no trae total y no hay NaN', async () => {
    const almacen = almacenIndexedDb(new IDBFactory());
    const avances: Progreso[] = [];
    const meta = await descargarMapa({
      url: URL_MAPA,
      almacen,
      fetchFn: servidor({ head: {}, get: {} }),
      onProgreso: (p) => avances.push(p),
    });
    expect(meta.tam).toBe(5);
    expect(avances.length).toBeGreaterThan(1);
    for (const p of avances) {
      expect('total' in p).toBe(false);
      expect(Number.isNaN(p.recibido)).toBe(false);
    }
  });

  it('HEAD sin red pero GET con Content-Length: usa el del GET', async () => {
    const avances: Progreso[] = [];
    await descargarMapa({
      url: URL_MAPA,
      almacen: almacenIndexedDb(new IDBFactory()),
      fetchFn: servidor({ head: 'falla', get: { 'content-length': '5' } }),
      onProgreso: (p) => avances.push(p),
    });
    expect(avances.at(-1)?.total).toBe(5);
  });

  it('avisa sin_espacio antes de bajar nada si la cuota no alcanza', async () => {
    const fetchFn = servidor({ head: { 'content-length': '1000' } });
    await expect(
      descargarMapa({
        url: URL_MAPA,
        almacen: almacenIndexedDb(new IDBFactory()),
        fetchFn,
        estimar: () => Promise.resolve({ quota: 1500, usage: 1000 }),
      }),
    ).rejects.toMatchObject({ motivo: 'sin_espacio' });
    expect(fetchFn.mock.calls.every(([, i]) => i?.method === 'HEAD')).toBe(true);
  });

  it('un 206 no sirve: se exige la respuesta completa', async () => {
    await expect(
      descargarMapa({
        url: URL_MAPA,
        almacen: almacenIndexedDb(new IDBFactory()),
        fetchFn: servidor({ estado: 206 }),
      }),
    ).rejects.toMatchObject({ motivo: 'respuesta' });
  });

  it('si llegan menos bytes que el Content-Length, falla y no deja nada guardado', async () => {
    const almacen = almacenOpfs(opfsEnMemoria().dir);
    await expect(
      descargarMapa({
        url: URL_MAPA,
        almacen,
        fetchFn: servidor({ get: { 'content-length': '9' }, head: { 'content-length': '9' } }),
        estimar: () => Promise.resolve(undefined),
      }),
    ).rejects.toMatchObject({ motivo: 'incompleto' });
    expect(await almacen.leer()).toBeUndefined();
  });

  it('con Content-Encoding el largo no se usa para verificar', async () => {
    const meta = await descargarMapa({
      url: URL_MAPA,
      almacen: almacenIndexedDb(new IDBFactory()),
      fetchFn: servidor({ get: { 'content-length': '2', 'content-encoding': 'gzip' }, head: {} }),
    });
    expect(meta.tam).toBe(5);
  });

  it('cancelar con AbortSignal deja el almacén vacío', async () => {
    const almacen = almacenOpfs(opfsEnMemoria().dir);
    const control = new AbortController();
    await expect(
      descargarMapa({
        url: URL_MAPA,
        almacen,
        fetchFn: servidor({}),
        signal: control.signal,
        onProgreso: (p) => p.recibido > 0 && control.abort(),
      }),
    ).rejects.toMatchObject({ motivo: 'cancelada' });
    expect(await almacen.leer()).toBeUndefined();
  });

  it('un error de red al pedir el archivo da el motivo red', async () => {
    const fetchFn = vi.fn((_u: string | URL | Request, i?: RequestInit) =>
      i?.method === 'HEAD'
        ? Promise.resolve(new Response(null))
        : Promise.reject(new TypeError('sin red')),
    ) as unknown as typeof fetch;
    await expect(
      descargarMapa({ url: URL_MAPA, almacen: almacenIndexedDb(new IDBFactory()), fetchFn }),
    ).rejects.toMatchObject({ motivo: 'red' });
  });
});

describe('remotoCambio', () => {
  const meta = { url: URL_MAPA, tam: 5, etag: '"a"', guardadoEn: 1 };
  it('compara el etag; sin etag usa fecha; sin nada usa el tamaño; sin respuesta no sabe', async () => {
    expect(await remotoCambio(meta, servidor({ head: { etag: '"a"' } }))).toBe(false);
    expect(await remotoCambio(meta, servidor({ head: { etag: '"b"' } }))).toBe(true);
    expect(
      await remotoCambio(
        { ...meta, lastModified: 'x' },
        servidor({ head: { 'last-modified': 'y' } }),
      ),
    ).toBe(true);
    expect(
      await remotoCambio(
        { url: URL_MAPA, tam: 5, guardadoEn: 1 },
        servidor({ head: { 'content-length': '7' } }),
      ),
    ).toBe(true);
    expect(await remotoCambio(meta, servidor({ head: 'falla' }))).toBeUndefined();
  });
});

describe('sondearRemoto', () => {
  it('lee tamaño y versión; un HEAD fallido da {}', async () => {
    expect(
      await sondearRemoto(URL_MAPA, servidor({ head: { 'content-length': '12', etag: '"q"' } })),
    ).toEqual({ tam: 12, etag: '"q"' });
    expect(await sondearRemoto(URL_MAPA, servidor({ head: 'falla' }))).toEqual({});
  });
});
it.each(['opfs', 'idb'])(
  'FR-017 FR-018 SC-005 %s conserva la versión hasta completar el reemplazo',
  async (tipo) => {
    const almacen =
      tipo === 'opfs' ? almacenOpfs(opfsEnMemoria().dir) : almacenIndexedDb(new IDBFactory());
    const guardar = (version: number, corte = false) =>
      descargarMapa({
        url: URL_MAPA,
        almacen,
        copia: {
          nombre: 'A',
          municipalidadId: 'a',
          version,
          clave: 'zona-a-v' + version,
          bbox: [0, 0, 1, 1],
          bytes: 5,
        },
        fetchFn: servidor(corte ? { trozos: [new Uint8Array([1])] } : {}),
      });
    const uno = await guardar(1);
    await expect(guardar(2, true)).rejects.toMatchObject({ motivo: 'incompleto' });
    expect(await almacen.listar()).toEqual([uno]);
    const dos = await guardar(2);
    expect(await almacen.listar()).toEqual([dos]);
    expect(await almacen.leer('zona-a-v1')).toBeUndefined();
  },
);
