import { describe, expect, it } from 'vitest';
import type { EntradaCola } from './cola.js';
import { enviarEntrada } from './envio.js';

/**
 * T053: envío de una foto de la cola (contracts/captura.openapi.yaml): reserva, sube con el POST
 * firmado y confirma. Decide si la entrada se borra (`enviada`, `rechazada`) o se reintenta.
 */

const TOKEN = 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
const ID = '00000000-0000-4000-8000-000000000777';

const entrada: EntradaCola = {
  id: 'local-1',
  puntoCodigo: 'K7MPQ2RX',
  capturadaEn: '2026-12-15T15:00:00.000Z',
  venceEn: '2026-12-16T15:00:00.000Z',
  modoGuia: 'manual',
  capturaManual: true,
  difuminada: true,
  foto: new Blob([new Uint8Array([9, 9, 9, 9])], { type: 'image/webp' }),
  ubicacion: { lat: -12.1, lng: -77.03, precisionM: 8 },
  intentos: 2,
};

interface Llamada {
  url: string;
  metodo: string;
  cuerpo: unknown;
}

function red(respuestas: Array<Response | Error>) {
  const llamadas: Llamada[] = [];
  const f = async (url: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const cuerpo = typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : init?.body;
    llamadas.push({ url: String(url), metodo: init?.method ?? 'GET', cuerpo });
    const r = respuestas.shift();
    if (!r) throw new Error('llamada de más');
    if (r instanceof Error) throw r;
    return r;
  };
  return { f, llamadas };
}

const json = (cuerpo: unknown, status: number, tipo = 'application/json') =>
  new Response(JSON.stringify(cuerpo), { status, headers: { 'Content-Type': tipo } });

const reservada = json(
  {
    capturaId: ID,
    ubicacionImprecisa: false,
    expiraEn: '2026-12-15T16:05:00.000Z',
    subida: {
      url: 'https://almacen.example/subir',
      campos: { key: `cuarentena/${ID}`, firma: 'f' },
    },
  },
  201,
);

describe('enviarEntrada', () => {
  it('FR-018: reserva desde la cola, sube el archivo después de los campos y confirma', async () => {
    const { f, llamadas } = red([
      reservada,
      new Response(null, { status: 204 }),
      new Response(null, { status: 202 }),
    ]);
    expect(await enviarEntrada(entrada, TOKEN, { fetch: f })).toBe('enviada');

    expect(llamadas.map((l) => [l.metodo, l.url])).toEqual([
      ['POST', '/api/v1/capturas'],
      ['POST', 'https://almacen.example/subir'],
      ['POST', `/api/v1/capturas/${ID}/confirmar`],
    ]);
    expect(llamadas[0]?.cuerpo).toEqual({
      puntoCodigo: 'K7MPQ2RX',
      tokenDispositivo: TOKEN,
      ubicacion: entrada.ubicacion,
      capturadaEn: entrada.capturadaEn,
      modoGuia: 'manual',
      capturaManual: true,
      desdeCola: true,
      tipoMime: 'image/webp',
      bytes: 4,
    });
    const formulario = llamadas[1]?.cuerpo as FormData;
    expect([...formulario.keys()]).toEqual(['key', 'firma', 'file']);
    expect(llamadas[2]?.cuerpo).toEqual({ tokenDispositivo: TOKEN });
  });

  it.each([
    ['ya_capturado_hoy', 409],
    ['fuera_del_radio', 422],
    ['captura_vencida', 422],
    ['punto_no_encontrado', 404],
    ['pedido_invalido', 400],
  ])('un rechazo %s (%i) no se reintenta', async (codigo, status) => {
    const { f } = red([json({ codigo, status }, status, 'application/problem+json')]);
    expect(await enviarEntrada(entrada, TOKEN, { fetch: f })).toBe('rechazada');
  });

  it.each([
    ['sin red', [new TypeError('Failed to fetch')]],
    ['error del servidor', [json({ codigo: 'error_interno' }, 500)]],
    ['demasiados pedidos', [new Response(null, { status: 429 })]],
    ['la subida falla', [reservada.clone(), new Response(null, { status: 403 })]],
    [
      'la confirmación no ve el archivo',
      [
        reservada.clone(),
        new Response(null, { status: 204 }),
        json({ codigo: 'archivo_no_recibido' }, 409),
      ],
    ],
  ])('%s: se reintenta', async (_nombre, respuestas) => {
    const { f } = red([...respuestas]);
    expect(await enviarEntrada(entrada, TOKEN, { fetch: f })).toBe('reintentar');
  });
});
