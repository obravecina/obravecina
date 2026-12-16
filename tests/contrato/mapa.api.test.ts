import { readFileSync } from 'node:fs';
import { Ajv2020 } from 'ajv/dist/2020.js';
import addFormatsModulo from 'ajv-formats';
import { parse } from 'yaml';
import { describe, expect, it } from 'vitest';
import type { PuntoFoto } from '@obravecina/ports';
import {
  AlmacenFotosEnMemoria,
  RepositorioPuntosEnMemoria,
} from '../../packages/adapters-local/src/memoria.js';
import { crearApp } from '../../server/src/app.js';
import {
  montar,
  PUNTO,
  PUNTO_CON_SILUETA,
  PUNTO_INACTIVO,
} from '../../server/src/rutas/v1/prueba-apoyo.js';

/**
 * T059: `GET /v1/mapa/puntos` cumple contracts/captura.openapi.yaml. Un bbox válido devuelve
 * puntos activos; uno inválido responde 400; la lista no pasa de 500 (historia 3).
 */

type Documento = { paths: Record<string, Record<string, Operacion>> };
type Operacion = {
  responses: Record<string, { content?: Record<string, { schema: unknown }> }>;
};

const ruta = new URL(
  '../../specs/001-captura-guiada/contracts/captura.openapi.yaml',
  import.meta.url,
);
const documento = parse(readFileSync(ruta, 'utf8')) as Documento;

const addFormats =
  (addFormatsModulo as unknown as { default?: typeof addFormatsModulo }).default ??
  addFormatsModulo;
const ajv = new Ajv2020({ strict: false, allErrors: true });
addFormats(ajv);
ajv.addSchema({ ...documento, $id: 'contrato' });

const CAMINO = '/v1/mapa/puntos';
const METODO = 'get';
const BBOX_VALIDO = '-77.04,-12.11,-77.02,-12.09';

const puntero = (...partes: string[]) =>
  partes.map((p) => p.replaceAll('~', '~0').replaceAll('/', '~1')).join('/');

function operacion(): Operacion {
  const op = documento.paths[CAMINO]?.[METODO];
  if (!op) throw new Error(`El contrato no tiene GET ${CAMINO}`);
  return op;
}

function validar(ref: string, valor: unknown): void {
  const validador = ajv.getSchema(`contrato#/${ref}`) ?? ajv.compile({ $ref: `contrato#/${ref}` });
  expect(validador(valor), JSON.stringify(validador.errors)).toBe(true);
}

async function validarRespuesta(res: Response): Promise<unknown> {
  const op = operacion();
  const estado = String(res.status);
  const declarada = op.responses[estado];
  expect(declarada, `GET ${CAMINO} no declara ${estado}`).toBeDefined();
  const texto = await res.text();
  const contenido = declarada?.content;
  if (!contenido) {
    expect(texto).toBe('');
    return undefined;
  }
  const tipo = (res.headers.get('content-type') ?? '').split(';')[0] ?? '';
  expect(Object.keys(contenido)).toContain(tipo);
  const cuerpo: unknown = JSON.parse(texto);
  validar(puntero('paths', CAMINO, METODO, 'responses', estado, 'content', tipo, 'schema'), cuerpo);
  return cuerpo;
}

/** Cubre el punto de prueba. */
function pedir(app: { request: (ruta: string) => Response | Promise<Response> }, bbox?: string) {
  const consulta = bbox === undefined ? '' : `?bbox=${encodeURIComponent(bbox)}`;
  return app.request(`/api/v1/mapa/puntos${consulta}`);
}

describe('contrato de GET /v1/mapa/puntos (T059)', () => {
  it('bbox válido: 200 con los puntos activos dentro, y el contrato los valida', async () => {
    const m = montar();
    const cuerpo = (await validarRespuesta(await pedir(m.app, BBOX_VALIDO))) as {
      codigo: string;
      estado: string;
      siluetaUrl: string | null;
    }[];
    const codigos = cuerpo.map((p) => p.codigo);
    expect(codigos).toContain(PUNTO.codigo);
    expect(codigos).toContain(PUNTO_CON_SILUETA.codigo);
    expect(codigos).not.toContain(PUNTO_INACTIVO.codigo);
    expect(cuerpo.every((p) => p.estado === 'activo')).toBe(true);
    const conSilueta = cuerpo.find((p) => p.codigo === PUNTO_CON_SILUETA.codigo);
    expect(conSilueta?.siluetaUrl).toMatch(/^https:\/\/.+/);
  });

  it.each([
    undefined,
    '',
    '1,2,3',
    'oeste,sur,este,norte',
    '-77.04,-12.11,-77.02,91',
    '-181,-12.11,-77.02,-12.09',
    '-77.02,-12.11,-77.04,-12.09',
    '-77.04,-12.09,-77.02,-12.11',
    '-77.04,-12.11,-77.02,-12.09,0',
  ])('bbox inválido %s: 400 pedido_invalido', async (bbox) => {
    const m = montar();
    const res = await pedir(m.app, bbox);
    expect(res.status).toBe(400);
    const cuerpo = (await validarRespuesta(res)) as { codigo: string };
    expect(cuerpo.codigo).toBe('pedido_invalido');
  });

  it('un punto fuera del bbox no aparece', async () => {
    const m = montar();
    const cuerpo = (await validarRespuesta(
      await pedir(m.app, '-77.001,-12.001,-77.0005,-12.0005'),
    )) as {
      codigo: string;
    }[];
    expect(cuerpo).toEqual([]);
  });

  it('500 puntos como máximo', async () => {
    const alfabeto = '23456789ABCDEFGHJKMNPQRSTVWXYZ';
    const codigo = (n: number) => {
      let resto = n;
      let texto = '';
      for (let i = 0; i < 8; i++) {
        const letra = alfabeto[resto % alfabeto.length];
        if (!letra) throw new Error('alfabeto del código vacío');
        texto = letra + texto;
        resto = Math.floor(resto / alfabeto.length);
      }
      return texto;
    };
    const puntos: PuntoFoto[] = Array.from({ length: 501 }, (_, i) => ({
      ...PUNTO,
      id: `00000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`,
      codigo: codigo(i),
      lat: PUNTO.lat,
      lng: PUNTO.lng,
    }));
    const m = montar();
    const app = crearApp({
      v1: {
        puntos: new RepositorioPuntosEnMemoria(puntos),
        capturas: m.capturas,
        claves: m.claves,
        almacen: new AlmacenFotosEnMemoria(),
        reloj: m.reloj,
      },
    });
    const cuerpo = (await validarRespuesta(await pedir(app, BBOX_VALIDO))) as unknown[];
    expect(cuerpo).toHaveLength(500);
  });
});
