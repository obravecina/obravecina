import { PMTiles, Protocol } from 'pmtiles';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { quitarCopiaLocal, usarCopiaLocal } from './copia.js';
import { FuenteBlob } from './fuente.js';

const URL_MAPA = '/mapas/zona.pmtiles';

afterEach(() => vi.unstubAllGlobals());

describe('FuenteBlob', () => {
  it('getBytes devuelve exactamente la rebanada pedida y getKey es la URL', async () => {
    const fuente = new FuenteBlob(URL_MAPA, new Blob([new Uint8Array([0, 1, 2, 3, 4, 5, 6, 7])]));
    expect(fuente.getKey()).toBe(URL_MAPA);
    const { data } = await fuente.getBytes(2, 3);
    expect([...new Uint8Array(data)]).toEqual([2, 3, 4]);
    // Pedir más allá del final no falla: devuelve lo que haya.
    expect([...new Uint8Array((await fuente.getBytes(6, 100)).data)]).toEqual([6, 7]);
  });
});

describe('Protocol con copia local', () => {
  it('usarCopiaLocal reemplaza a la lectura remota; quitarCopiaLocal la restaura', async () => {
    const protocolo = new Protocol();
    // La lectura remota ya creada de forma perezosa por un pedido anterior.
    protocolo.add(new PMTiles(URL_MAPA));
    expect(protocolo.get(URL_MAPA)?.source).not.toBeInstanceOf(FuenteBlob);

    usarCopiaLocal(protocolo, URL_MAPA, new Blob([new Uint8Array(16)]));
    expect(protocolo.get(URL_MAPA)?.source).toBeInstanceOf(FuenteBlob);

    quitarCopiaLocal(protocolo, URL_MAPA);
    expect(protocolo.get(URL_MAPA)).toBeUndefined();
  });

  it('tras quitar la copia, el siguiente pedido de teselas vuelve a leer por red (rangos)', async () => {
    const protocolo = new Protocol();
    usarCopiaLocal(protocolo, URL_MAPA, new Blob([new Uint8Array(16)]));
    quitarCopiaLocal(protocolo, URL_MAPA);

    const red = vi.fn(() => Promise.reject(new TypeError('sin red de prueba')));
    vi.stubGlobal('fetch', red);
    await expect(
      protocolo.tilev4({ url: `pmtiles://${URL_MAPA}`, type: 'json' }, new AbortController()),
    ).rejects.toBeDefined();
    expect(red).toHaveBeenCalled();
    expect((red.mock.calls[0] as unknown as [string])[0]).toBe(URL_MAPA);
    expect(protocolo.get(URL_MAPA)?.source).not.toBeInstanceOf(FuenteBlob);
  });
});
