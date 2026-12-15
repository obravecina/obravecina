import { readFileSync } from 'node:fs';
import { Ajv2020 } from 'ajv/dist/2020.js';
import addFormatsModulo from 'ajv-formats';
import { parse } from 'yaml';
import { describe, expect, it } from 'vitest';
import type { SubidaFirmada } from '@obravecina/ports';
import {
  montar,
  pedidoCaptura,
  posicion,
  PUNTO,
  PUNTO_CON_SILUETA,
  PUNTO_INACTIVO,
  TOKEN,
} from '../../server/src/rutas/v1/prueba-apoyo.js';

/**
 * T032: las rutas de la captura cumplen `specs/001-captura-guiada/contracts/captura.openapi.yaml`.
 * Cada pedido se valida contra su esquema antes de enviarlo, y cada respuesta contra el esquema
 * de su estado. Un estado que el contrato no declara hace fallar la prueba.
 */

type Documento = { paths: Record<string, Record<string, Operacion>> };
type Operacion = {
  requestBody?: { content: Record<string, { schema: unknown }> };
  responses: Record<string, { content?: Record<string, { schema: unknown }> }>;
};

const ruta = new URL(
  '../../specs/001-captura-guiada/contracts/captura.openapi.yaml',
  import.meta.url,
);
const documento = parse(readFileSync(ruta, 'utf8')) as Documento;

// ajv-formats publica CommonJS: con ESM su función llega como `default`.
const addFormats =
  (addFormatsModulo as unknown as { default?: typeof addFormatsModulo }).default ??
  addFormatsModulo;
const ajv = new Ajv2020({ strict: false, allErrors: true });
addFormats(ajv);
ajv.addSchema({ ...documento, $id: 'contrato' });

const puntero = (...partes: string[]) =>
  partes.map((p) => p.replaceAll('~', '~0').replaceAll('/', '~1')).join('/');

function operacion(camino: string, metodo: string): Operacion {
  const op = documento.paths[camino]?.[metodo];
  if (!op) throw new Error(`El contrato no tiene ${metodo.toUpperCase()} ${camino}`);
  return op;
}

function validar(ref: string, valor: unknown): void {
  const validador = ajv.getSchema(`contrato#/${ref}`) ?? ajv.compile({ $ref: `contrato#/${ref}` });
  const ok = validador(valor);
  expect(ok, JSON.stringify(validador.errors)).toBe(true);
}

function validarPedido(camino: string, metodo: string, cuerpo: unknown): void {
  const op = operacion(camino, metodo);
  expect(op.requestBody?.content['application/json']).toBeDefined();
  validar(
    puntero('paths', camino, metodo, 'requestBody', 'content', 'application/json', 'schema'),
    cuerpo,
  );
}

async function validarRespuesta(camino: string, metodo: string, res: Response): Promise<unknown> {
  const op = operacion(camino, metodo);
  const estado = String(res.status);
  const declarada = op.responses[estado];
  expect(declarada, `${metodo.toUpperCase()} ${camino} no declara ${estado}`).toBeDefined();
  const texto = await res.text();
  const contenido = declarada?.content;
  if (!contenido) {
    expect(texto).toBe('');
    return undefined;
  }
  const tipo = (res.headers.get('content-type') ?? '').split(';')[0] ?? '';
  expect(Object.keys(contenido)).toContain(tipo);
  const cuerpo: unknown = JSON.parse(texto);
  validar(puntero('paths', camino, metodo, 'responses', estado, 'content', tipo, 'schema'), cuerpo);
  return cuerpo;
}

describe('contrato de la captura guiada (T032)', () => {
  it('GET /v1/puntos/{codigo}: 200 sin silueta, 200 con silueta y 404', async () => {
    const m = montar();
    for (const codigo of [PUNTO.codigo, PUNTO_CON_SILUETA.codigo, PUNTO_INACTIVO.codigo]) {
      await validarRespuesta(
        '/v1/puntos/{codigo}',
        'get',
        await m.app.request(`/api/v1/puntos/${codigo}`),
      );
    }
    await validarRespuesta(
      '/v1/puntos/{codigo}',
      'get',
      await m.app.request('/api/v1/puntos/MMMMMMMM'),
    );
  });

  it('POST /v1/capturas/disponibilidad: 200, 400 y 404', async () => {
    const m = montar();
    const camino = '/v1/capturas/disponibilidad';
    for (const puntoCodigo of [PUNTO.codigo, PUNTO_INACTIVO.codigo, 'MMMMMMMM']) {
      const pedido = { puntoCodigo, tokenDispositivo: TOKEN };
      validarPedido(camino, 'post', pedido);
      await validarRespuesta(camino, 'post', await m.post(`/api${camino}`, pedido));
    }
    await validarRespuesta(camino, 'post', await m.post(`/api${camino}`, { puntoCodigo: 'x' }));
  });

  it('POST /v1/capturas y /confirmar: el recorrido completo y sus errores', async () => {
    const m = montar();
    const camino = '/v1/capturas';
    const pedido = pedidoCaptura({ desdeCola: true, capturaManual: false });
    validarPedido(camino, 'post', pedido);
    const reserva = (await validarRespuesta(
      camino,
      'post',
      await m.post('/api/v1/capturas', pedido),
    )) as {
      capturaId: string;
      expiraEn: string;
      subida: { url: string; campos: Record<string, string> };
    };

    const confirmar = '/v1/capturas/{id}/confirmar';
    const rutaConfirmar = `/api/v1/capturas/${reserva.capturaId}/confirmar`;
    const pedidoConfirmar = { tokenDispositivo: TOKEN };
    validarPedido(confirmar, 'post', pedidoConfirmar);
    // 409: todavía no subió el archivo.
    await validarRespuesta(confirmar, 'post', await m.post(rutaConfirmar, pedidoConfirmar));
    const subida: SubidaFirmada = { ...reserva.subida, expiraEn: new Date(reserva.expiraEn) };
    expect(await m.almacen.subir(subida, new Uint8Array([1]), 'image/webp')).toBe(true);
    await validarRespuesta(confirmar, 'post', await m.post(rutaConfirmar, pedidoConfirmar)); // 202
    await validarRespuesta(confirmar, 'post', await m.post(rutaConfirmar, {})); // 400
    await validarRespuesta(
      confirmar,
      'post',
      await m.post(
        '/api/v1/capturas/00000000-0000-4000-8000-000000000999/confirmar',
        pedidoConfirmar,
      ),
    ); // 404

    const errores = [
      pedidoCaptura(), // 409 ya_capturado_hoy
      pedidoCaptura({ ubicacion: posicion(500) }), // 422 fuera_del_radio
      pedidoCaptura({ puntoCodigo: PUNTO_INACTIVO.codigo }), // 422 punto_inactivo
      pedidoCaptura({ puntoCodigo: 'MMMMMMMM' }), // 404
      pedidoCaptura({ capturadaEn: '2026-12-01T00:00:00Z' }), // 422 captura_vencida
    ];
    for (const p of errores) {
      validarPedido(camino, 'post', p);
      await validarRespuesta(camino, 'post', await m.post('/api/v1/capturas', p));
    }
    await validarRespuesta(camino, 'post', await m.post('/api/v1/capturas', { bytes: 0 })); // 400
  });

  it('el contrato rechaza lo que las rutas rechazan', () => {
    const esquema = puntero(
      'paths',
      '/v1/capturas',
      'post',
      'requestBody',
      'content',
      'application/json',
      'schema',
    );
    const v = ajv.compile({ $ref: `contrato#/${esquema}` });
    expect(v(pedidoCaptura({ nombreArchivo: 'foto.jpg' }))).toBe(false);
    expect(v(pedidoCaptura({ puntoCodigo: 'K7MPQ2RO' }))).toBe(false);
    expect(v(pedidoCaptura({ bytes: 1_048_577 }))).toBe(false);
  });
});
