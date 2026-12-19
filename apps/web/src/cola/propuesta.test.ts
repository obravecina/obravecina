import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it } from 'vitest';
import { abrirBd, ALMACEN_COLA_ENVIO } from '../dispositivo/token.js';
import {
  guardarMiPropuesta,
  listarMisPropuestas,
  actualizarMiPropuesta,
} from '../propuesta/mis-propuestas.js';
import {
  borrar,
  encolarPropuesta,
  enviarPendientes,
  listar,
  type EntradaCola,
  type NuevaPropuestaCola,
} from './cola.js';
import { enviarEntrada } from './envio.js';

/**
 * T020: la propuesta de punto en la cola de envío (005 D-67; FR-021). Guarda la foto difuminada, la
 * ubicación, el rumbo, el motivo y la hora de captura, y la ubicación se va con la entrada.
 */

const MAX_HORAS = 24;
const CAPTURA = new Date('2026-12-15T15:00:00Z');
const UBICACION = { lat: -12.100012345, lng: -77.030098765, precisionM: 4.321 };
const TOKEN = 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
const ID = '00000000-0000-4000-8000-000000000501';

function nueva(cambios: Partial<NuevaPropuestaCola> = {}): NuevaPropuestaCola {
  return {
    cui: '1234567',
    capturadaEn: CAPTURA,
    foto: new Blob([new Uint8Array([1, 2, 3])], { type: 'image/webp' }),
    difuminada: true,
    ubicacion: UBICACION,
    propuesta: { rumbo: 275, rumboOrigen: 'mapa', inclinacion: -4, motivo: 'Se ve toda la obra' },
    ...cambios,
  };
}

async function crudas(fabrica: IDBFactory): Promise<EntradaCola[]> {
  const bd = await abrirBd(fabrica);
  try {
    return await new Promise((resolver, rechazar) => {
      const pedido = bd
        .transaction(ALMACEN_COLA_ENVIO, 'readonly')
        .objectStore(ALMACEN_COLA_ENVIO)
        .getAll();
      pedido.onsuccess = () => resolver(pedido.result as EntradaCola[]);
      pedido.onerror = () => rechazar(pedido.error);
    });
  } finally {
    bd.close();
  }
}

const json = (cuerpo: unknown, status: number) =>
  new Response(JSON.stringify(cuerpo), { status, headers: { 'Content-Type': 'application/json' } });

function red(respuestas: Response[]) {
  const llamadas: { url: string; cuerpo: unknown }[] = [];
  const f: typeof fetch = async (url, init) => {
    llamadas.push({
      url: String(url),
      cuerpo: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
    });
    const r = respuestas.shift();
    if (!r) throw new Error('llamada de más');
    return r;
  };
  return { f, llamadas };
}

describe('cola de propuestas', () => {
  it('FR-021: guarda foto difuminada, ubicación, rumbo, motivo y hora de captura', async () => {
    const fabrica = new IDBFactory();
    await encolarPropuesta(nueva(), MAX_HORAS, fabrica);
    const [e] = await crudas(fabrica);
    expect(e).toMatchObject({
      puntoCodigo: '1234567',
      capturadaEn: CAPTURA.toISOString(),
      difuminada: true,
      ubicacion: UBICACION,
      propuesta: { rumbo: 275, rumboOrigen: 'mapa', inclinacion: -4, motivo: 'Se ve toda la obra' },
    });
    expect(e?.foto.size).toBe(3);
    expect(e?.venceEn).toBe(new Date(CAPTURA.getTime() + MAX_HORAS * 3_600_000).toISOString());
  });

  it('FR-021: sin la marca de difuminado la foto no entra', async () => {
    await expect(
      encolarPropuesta(nueva({ difuminada: false }), MAX_HORAS, new IDBFactory()),
    ).rejects.toThrow();
  });

  it('FR-021: borrar la entrada borra la ubicación con ella', async () => {
    const fabrica = new IDBFactory();
    const id = await encolarPropuesta(nueva(), MAX_HORAS, fabrica);
    await borrar(id, fabrica);
    expect(await crudas(fabrica)).toEqual([]);
  });

  it('FR-021: la lista de pendientes no trae ubicación ni motivo, y la marca como propuesta', async () => {
    const fabrica = new IDBFactory();
    await encolarPropuesta(nueva(), MAX_HORAS, fabrica);
    const [visible] = await listar(fabrica);
    expect(visible?.tipo).toBe('propuesta');
    const texto = JSON.stringify({ ...visible, foto: undefined });
    expect(texto).not.toContain('-12.1000');
    expect(texto).not.toContain('-77.0300');
    expect(texto).not.toContain('Se ve toda la obra');
  });

  it('FR-021: al enviarse con éxito la entrada y su ubicación se borran y queda el código', async () => {
    const fabrica = new IDBFactory();
    await encolarPropuesta(nueva(), MAX_HORAS, fabrica);
    const { f, llamadas } = red([
      json(
        {
          id: ID,
          secretoSubida: 'S'.repeat(43),
          subida: { url: 'https://almacen.example/s', campos: { key: 'k' } },
        },
        201,
      ),
      new Response(null, { status: 204 }),
      json({ codigo: 'ABCD-EFGH-JKMN' }, 201),
    ]);
    const resumen = await enviarPendientes(
      async (entrada) =>
        enviarEntrada(entrada, TOKEN, {
          fetch: f,
          onCodigoPropuesta: (codigo) =>
            void guardarMiPropuesta(
              { cui: entrada.puntoCodigo, enviadaEn: entrada.capturadaEn, codigo },
              fabrica,
            ),
        }),
      CAPTURA,
      fabrica,
    );
    expect(resumen).toMatchObject({ enviadas: 1, pendientes: 0 });
    expect(await crudas(fabrica)).toEqual([]);
    expect(llamadas[0]?.url).toBe('/api/v1/propuestas');
    expect(llamadas[0]?.cuerpo).toMatchObject({
      cui: '1234567',
      lat: UBICACION.lat,
      rumbo: 275,
      rumboOrigen: 'mapa',
      motivo: 'Se ve toda la obra',
      capturadaEn: CAPTURA.toISOString(),
      desdeCola: true,
    });
    expect(llamadas[2]?.url).toBe(`/api/v1/propuestas/${ID}/confirmar`);
    expect(llamadas[2]?.cuerpo).toMatchObject({ tokenDispositivo: TOKEN });
    // «Mis propuestas» guarda el código y nunca el token.
    await new Promise((r) => setTimeout(r, 20));
    const mias = await listarMisPropuestas(fabrica);
    expect(mias[0]?.codigo).toBe('ABCD-EFGH-JKMN');
    expect(JSON.stringify(mias)).not.toContain(TOKEN);
  });

  it('FR-021: si el servidor la rechaza al llegar, la entrada se borra y queda el motivo sin código', async () => {
    const fabrica = new IDBFactory();
    await encolarPropuesta(nueva(), MAX_HORAS, fabrica);
    const { f } = red([json({ codigo: 'captura_vencida' }, 422)]);
    const resumen = await enviarPendientes(
      async (entrada) =>
        enviarEntrada(entrada, TOKEN, {
          fetch: f,
          onPropuestaRechazada: (codigo) =>
            void guardarMiPropuesta(
              { cui: entrada.puntoCodigo, enviadaEn: entrada.capturadaEn, noAceptada: codigo },
              fabrica,
            ),
        }),
      CAPTURA,
      fabrica,
    );
    expect(resumen).toMatchObject({ rechazadas: 1, enviadas: 0 });
    expect(await crudas(fabrica)).toEqual([]);
    await new Promise((r) => setTimeout(r, 20));
    const [mia] = await listarMisPropuestas(fabrica);
    expect(mia).toMatchObject({ noAceptada: 'captura_vencida' });
    expect(mia?.codigo).toBeUndefined();
  });

  it('FR-021: sin red o con archivo no recibido se queda en la cola para reintentar', async () => {
    const fabrica = new IDBFactory();
    await encolarPropuesta(nueva(), MAX_HORAS, fabrica);
    const { f } = red([
      json(
        {
          id: ID,
          secretoSubida: 'S'.repeat(43),
          subida: { url: 'https://almacen.example/s', campos: {} },
        },
        201,
      ),
      new Response(null, { status: 204 }),
      json({ codigo: 'archivo_no_recibido' }, 409),
    ]);
    const resumen = await enviarPendientes(
      (entrada) => enviarEntrada(entrada, TOKEN, { fetch: f }),
      CAPTURA,
      fabrica,
    );
    expect(resumen).toMatchObject({ pendientes: 1, enviadas: 0, rechazadas: 0 });
    expect(await crudas(fabrica)).toHaveLength(1);
  });

  it('FR-005: actualizar «Mis propuestas» conserva el resto de los datos', async () => {
    const fabrica = new IDBFactory();
    const id = await guardarMiPropuesta(
      { cui: '1234567', enviadaEn: CAPTURA.toISOString(), codigo: 'ABCD-EFGH-JKMN' },
      fabrica,
    );
    await actualizarMiPropuesta(id, { estado: 'aprobada' }, fabrica);
    expect((await listarMisPropuestas(fabrica))[0]).toMatchObject({
      codigo: 'ABCD-EFGH-JKMN',
      estado: 'aprobada',
    });
  });
});
