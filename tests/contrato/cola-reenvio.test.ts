import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it } from 'vitest';
import type { TipoFoto } from '@obravecina/ports';
import {
  encolar,
  enviarPendientes,
  listar,
  type EntradaCola,
} from '../../apps/web/src/cola/cola.js';
import { enviarEntrada } from '../../apps/web/src/cola/envio.js';
import {
  AHORA,
  montar,
  pedidoCaptura,
  PUNTO,
  TOKEN,
} from '../../server/src/rutas/v1/prueba-apoyo.js';

/**
 * FR-017 y FR-018: si el teléfono se cae entre el envío y el borrado de la cola, la captura se
 * vuelve a enviar al abrir la app. El servidor no la duplica, y la cola queda vacía.
 */

type Montaje = ReturnType<typeof montar>;

/** `fetch` del teléfono contra la app en memoria: la API y el POST firmado al almacén. */
function telefono(m: Montaje, { caerEnConfirmar = false } = {}) {
  const reservas: string[] = [];
  let caer = caerEnConfirmar;
  const f = async (url: string, init: RequestInit): Promise<Response> => {
    if (url === 'memoria://fotos') {
      const campos: Record<string, string> = {};
      let foto: Blob | undefined;
      for (const [k, v] of init.body as FormData) {
        if (k === 'file') foto = v as Blob;
        else campos[k] = v as string;
      }
      if (!foto) throw new Error('La subida no trae el archivo');
      const ok = await m.almacen.subir(
        { url, campos, expiraEn: new Date(Date.now() + 60_000) },
        new Uint8Array(await foto.arrayBuffer()),
        foto.type as TipoFoto,
      );
      return new Response(null, { status: ok ? 204 : 403 });
    }
    if (caer && url.endsWith('/confirmar')) {
      caer = false;
      throw new TypeError('sin red');
    }
    const res = await m.app.request(url, init);
    if (url === '/api/v1/capturas' && res.status === 201) {
      reservas.push(((await res.clone().json()) as { capturaId: string }).capturaId);
    }
    return res;
  };
  const enviar = (e: EntradaCola) => enviarEntrada(e, TOKEN, { fetch: f as typeof fetch });
  return { enviar, reservas };
}

async function conUnaFoto(): Promise<IDBFactory> {
  const fabrica = new IDBFactory();
  const p = pedidoCaptura();
  await encolar(
    {
      puntoCodigo: PUNTO.codigo,
      capturadaEn: new Date(p.capturadaEn),
      modoGuia: 'completa',
      capturaManual: false,
      foto: new Blob([new Uint8Array([1, 2, 3])], { type: 'image/webp' }),
      difuminada: true,
      ubicacion: p.ubicacion,
    },
    24,
    fabrica,
  );
  return fabrica;
}

describe('reenvío desde la cola', () => {
  it('FR-017: caída después de confirmar y antes de borrar: el reenvío no duplica', async () => {
    const m = montar();
    const fabrica = await conUnaFoto();
    const { enviar, reservas } = telefono(m);

    // La API confirmó, pero el teléfono se cayó antes de borrar la entrada.
    const primera = await enviarPendientes(
      async (e) => {
        expect(await enviar(e)).toBe('enviada');
        throw new Error('caída');
      },
      AHORA,
      fabrica,
    );
    expect(primera.pendientes).toBe(1);

    // Al abrir la app otra vez: el servidor ya la tiene (409) y la cola la borra.
    const segunda = await enviarPendientes(enviar, AHORA, fabrica);
    expect(segunda).toMatchObject({ enviadas: 0, rechazadas: 1, pendientes: 0 });
    expect(await listar(fabrica)).toEqual([]);
    expect(reservas).toHaveLength(1);
    expect((await m.capturas.obtener(reservas[0] ?? ''))?.estado).toBe('en_cuarentena');
  });

  it('FR-018: caída antes de confirmar: el reenvío retoma la misma reserva', async () => {
    const m = montar();
    const fabrica = await conUnaFoto();
    const { enviar, reservas } = telefono(m, { caerEnConfirmar: true });

    expect((await enviarPendientes(enviar, AHORA, fabrica)).pendientes).toBe(1);
    expect(await enviarPendientes(enviar, AHORA, fabrica)).toMatchObject({
      enviadas: 1,
      pendientes: 0,
    });
    expect(await listar(fabrica)).toEqual([]);
    expect(new Set(reservas).size).toBe(1);
    expect((await m.capturas.obtener(reservas[0] ?? ''))?.estado).toBe('en_cuarentena');
  });
});
