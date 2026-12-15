import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it } from 'vitest';
import { esTokenDispositivo } from '@obravecina/domain';
import { ALMACEN_DISPOSITIVO, CLAVE_TOKEN, NOMBRE_BD, abrirBd, tokenDispositivo } from './token.js';

/**
 * T030: el `tokenDispositivo` (001/data-model.md, teléfono, almacén `dispositivo`; research.md
 * D-07). Son 256 bits al azar en base64url, se generan una sola vez y nunca salen del teléfono
 * en claro: el servidor solo ve el id anónimo que se deriva de él (FR-017).
 */

function guardar(fabrica: IDBFactory, valor: unknown): Promise<void> {
  return abrirBd(fabrica).then(
    (bd) =>
      new Promise((resolver, rechazar) => {
        const tx = bd.transaction(ALMACEN_DISPOSITIVO, 'readwrite');
        tx.objectStore(ALMACEN_DISPOSITIVO).put(valor, CLAVE_TOKEN);
        tx.oncomplete = () => {
          bd.close();
          resolver();
        };
        tx.onerror = () => rechazar(tx.error);
      }),
  );
}

describe('tokenDispositivo', () => {
  it('FR-017: genera 256 bits en base64url (43 caracteres)', async () => {
    const token = await tokenDispositivo(new IDBFactory());
    expect(esTokenDispositivo(token)).toBe(true);
    expect(token).toHaveLength(43);
  });

  it('FR-017: lo genera una sola vez y después devuelve el mismo', async () => {
    const fabrica = new IDBFactory();
    const primero = await tokenDispositivo(fabrica);
    expect(await tokenDispositivo(fabrica)).toBe(primero);
  });

  it('dos pedidos a la vez reciben el mismo token', async () => {
    const fabrica = new IDBFactory();
    const [a, b, c] = await Promise.all([
      tokenDispositivo(fabrica),
      tokenDispositivo(fabrica),
      tokenDispositivo(fabrica),
    ]);
    expect(b).toBe(a);
    expect(c).toBe(a);
  });

  it('otro teléfono (otra base) recibe otro token', async () => {
    const a = await tokenDispositivo(new IDBFactory());
    const b = await tokenDispositivo(new IDBFactory());
    expect(b).not.toBe(a);
  });

  it('si el valor guardado está dañado, lo reemplaza por uno válido', async () => {
    const fabrica = new IDBFactory();
    await guardar(fabrica, 'no-es-un-token');
    const token = await tokenDispositivo(fabrica);
    expect(esTokenDispositivo(token)).toBe(true);
    expect(await tokenDispositivo(fabrica)).toBe(token);
  });

  it('vive en la base de la app, en el almacén dispositivo', async () => {
    const fabrica = new IDBFactory();
    await tokenDispositivo(fabrica);
    const bases = await fabrica.databases();
    expect(bases.map((b) => b.name)).toEqual([NOMBRE_BD]);
    const bd = await abrirBd(fabrica);
    expect(Array.from(bd.objectStoreNames)).toContain(ALMACEN_DISPOSITIVO);
    bd.close();
  });
});
