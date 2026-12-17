import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it } from 'vitest';
import { encolar, listar, type NuevaEntradaCola } from './cola.js';
import { enviarEntrada } from './envio.js';

const TOKEN = 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';

function nueva(): NuevaEntradaCola {
  return {
    puntoCodigo: 'K7MPQ2RX',
    capturadaEn: new Date('2026-12-17T15:00:00Z'),
    modoGuia: 'completa',
    capturaManual: false,
    foto: new Blob([new Uint8Array([1, 2, 3, 4])], { type: 'image/webp' }),
    difuminada: true,
    ubicacion: { lat: -12.04, lng: -77.04, precisionM: 8 },
    zonasAuto: 3,
    zonasVecino: 1,
    versionDetectoresTel: 'caras-2023mar+placas-2023mar',
    placasBajoMeta: true,
  };
}

describe('FR-016: la cola y la reserva registran el difuminado', () => {
  it('FR-016: la cola guarda zonas y la versión de los detectores del teléfono', async () => {
    const fabrica = new IDBFactory();
    await encolar(nueva(), 24, fabrica);
    const [entrada] = await listar(fabrica);
    expect(entrada).toMatchObject({
      zonasAuto: 3,
      zonasVecino: 1,
      versionDetectoresTel: 'caras-2023mar+placas-2023mar',
      placasBajoMeta: true,
    });
  });

  it('FR-016: la reserva envía zonas, versión y la marca de placas bajo la meta', async () => {
    const cuerpos: unknown[] = [];
    const fetchFalso: typeof fetch = async (_url, init) => {
      if (typeof init?.body === 'string') cuerpos.push(JSON.parse(init.body) as unknown);
      if (cuerpos.length === 1) {
        return new Response(
          JSON.stringify({
            capturaId: '00000000-0000-4000-8000-000000000777',
            ubicacionImprecisa: false,
            expiraEn: '2026-12-17T16:00:00.000Z',
            subida: { url: 'https://almacen.example/subir', campos: { key: 'cuarentena/demo' } },
          }),
          { status: 201, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(null, { status: cuerpos.length === 2 ? 202 : 204 });
    };
    const entrada = {
      ...nueva(),
      id: 'local',
      capturadaEn: '2026-12-17T15:00:00.000Z',
      venceEn: '2026-12-18T15:00:00.000Z',
      difuminada: true as const,
      intentos: 0,
    };
    expect(await enviarEntrada(entrada, TOKEN, { fetch: fetchFalso })).toBe('enviada');
    expect(cuerpos[0]).toMatchObject({
      zonasAuto: 3,
      zonasVecino: 1,
      versionDetectoresTel: 'caras-2023mar+placas-2023mar',
      placasBajoMeta: true,
    });
  });
});
