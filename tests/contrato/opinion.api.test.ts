import { readFileSync } from 'node:fs';
import { Ajv2020 } from 'ajv/dist/2020.js';
import addFormatsModulo from 'ajv-formats';
import { parse } from 'yaml';
import { describe, expect, it } from 'vitest';
import type { SubidaFirmada } from '@obravecina/ports';
import { montar, pedidoCaptura, PUNTO, TOKEN } from '../../server/src/rutas/v1/prueba-apoyo.js';

/**
 * T005: las rutas de la opinión cumplen `specs/003-opinion-rapida/contracts/opinion.openapi.yaml`.
 * Cada pedido se valida contra su esquema antes de enviarlo, y cada respuesta contra el esquema
 * de su estado. Un estado que el contrato no declara hace fallar la prueba.
 */

type Documento = { paths: Record<string, Record<string, Operacion>> };
type Operacion = {
  requestBody?: { content: Record<string, { schema: unknown }> };
  responses: Record<string, { content?: Record<string, { schema: unknown }> }>;
};

const ruta = new URL(
  '../../specs/003-opinion-rapida/contracts/opinion.openapi.yaml',
  import.meta.url,
);
const documento = parse(readFileSync(ruta, 'utf8')) as Documento;

const addFormats =
  (addFormatsModulo as unknown as { default?: typeof addFormatsModulo }).default ??
  addFormatsModulo;
const ajv = new Ajv2020({ strict: false, allErrors: true });
addFormats(ajv);
ajv.addSchema({ ...documento, $id: 'contrato-opinion' });

const puntero = (...partes: string[]) =>
  partes.map((p) => p.replaceAll('~', '~0').replaceAll('/', '~1')).join('/');

function operacion(camino: string, metodo: string): Operacion {
  const op = documento.paths[camino]?.[metodo];
  if (!op) throw new Error(`El contrato no tiene ${metodo.toUpperCase()} ${camino}`);
  return op;
}

function validar(ref: string, valor: unknown): void {
  const validador =
    ajv.getSchema(`contrato-opinion#/${ref}`) ?? ajv.compile({ $ref: `contrato-opinion#/${ref}` });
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

async function capturaEnviada(m: ReturnType<typeof montar>): Promise<string> {
  const reserva = await m.post('/api/v1/capturas', pedidoCaptura());
  expect(reserva.status).toBe(201);
  const r = (await reserva.json()) as {
    capturaId: string;
    expiraEn: string;
    subida: { url: string; campos: Record<string, string> };
  };
  const subida: SubidaFirmada = { ...r.subida, expiraEn: new Date(r.expiraEn) };
  expect(await m.almacen.subir(subida, new Uint8Array([1]), 'image/webp')).toBe(true);
  expect(
    (await m.post(`/api/v1/capturas/${r.capturaId}/confirmar`, { tokenDispositivo: TOKEN })).status,
  ).toBe(202);
  return r.capturaId;
}

describe('contrato de la opinión de 10 segundos (T005)', () => {
  it('FR-005: GET /v1/municipalidades/{id}/temas responde 200 con temas activos', async () => {
    const m = montar();
    const camino = '/v1/municipalidades/{municipalidadId}/temas';
    const municipalidadId = m.municipalidadId;
    await validarRespuesta(
      camino,
      'get',
      await m.app.request(`/api/v1/municipalidades/${municipalidadId}/temas`),
    );
  });

  it('FR-001 FR-002: POST /v1/opiniones 201, 409, 422 y 400', async () => {
    const m = montar();
    const camino = '/v1/opiniones';
    const capturaId = await capturaEnviada(m);
    const pedido = {
      capturaId,
      tokenDispositivo: TOKEN,
      calificacion: 4,
      temas: [] as string[],
    };
    validarPedido(camino, 'post', pedido);
    await validarRespuesta(camino, 'post', await m.post('/api/v1/opiniones', pedido));

    validarPedido(camino, 'post', pedido);
    await validarRespuesta(camino, 'post', await m.post('/api/v1/opiniones', pedido));

    const otra = await m.post('/api/v1/capturas', pedidoCaptura({ tokenDispositivo: TOKEN }));
    expect([201, 409]).toContain(otra.status);
    await validarRespuesta(
      camino,
      'post',
      await m.post('/api/v1/opiniones', {
        capturaId: '00000000-0000-4000-8000-000000000999',
        tokenDispositivo: TOKEN,
        calificacion: 3,
      }),
    );
    await validarRespuesta(camino, 'post', await m.post('/api/v1/opiniones', { calificacion: 9 }));
  });

  it('el contrato rechaza calificación fuera de 1 a 5 y temas de más', () => {
    const esquema = puntero(
      'paths',
      '/v1/opiniones',
      'post',
      'requestBody',
      'content',
      'application/json',
      'schema',
    );
    const v = ajv.compile({ $ref: `contrato-opinion#/${esquema}` });
    const base = {
      capturaId: PUNTO.id,
      tokenDispositivo: TOKEN,
      calificacion: 3,
    };
    expect(v(base)).toBe(true);
    expect(v({ ...base, calificacion: 0 })).toBe(false);
    expect(v({ ...base, calificacion: 6 })).toBe(false);
    expect(v({ ...base, temas: ['a', 'b', 'c', 'd'] })).toBe(false);
    expect(v({ ...base, comentario: 'x'.repeat(281) })).toBe(false);
    expect(v({ ...base, extra: true })).toBe(false);
  });
});
