import { readFileSync } from 'node:fs';
import { Ajv2020 } from 'ajv/dist/2020.js';
import addFormatsModulo from 'ajv-formats';
import { parse } from 'yaml';
import { describe, expect, it } from 'vitest';
import { numeroVigente } from '../../packages/domain/src/configuracion/catalogo.js';
import { montar, PUNTO } from '../../server/src/rutas/v1/prueba-apoyo.js';

/**
 * T024: `GET /v1/puntos/{codigo}/resultado` y `GET /v1/obras/{cui}/resultado` cumplen
 * `specs/003-opinion-rapida/contracts/opinion.openapi.yaml`. Las respuestas nunca incluyen
 * comentarios, identificadores anónimos ni huellas de red (FR-009, FR-010, FR-022, FR-023).
 */

type Documento = { paths: Record<string, Record<string, Operacion>> };
type Operacion = {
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
ajv.addSchema({ ...documento, $id: 'contrato-resultado' });

const puntero = (...partes: string[]) =>
  partes.map((p) => p.replaceAll('~', '~0').replaceAll('/', '~1')).join('/');

function operacion(camino: string, metodo: string): Operacion {
  const op = documento.paths[camino]?.[metodo];
  if (!op) throw new Error(`El contrato no tiene ${metodo.toUpperCase()} ${camino}`);
  return op;
}

function validar(ref: string, valor: unknown): void {
  const validador =
    ajv.getSchema(`contrato-resultado#/${ref}`) ??
    ajv.compile({ $ref: `contrato-resultado#/${ref}` });
  const ok = validador(valor);
  expect(ok, JSON.stringify(validador.errors)).toBe(true);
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

function sinDatosPrivados(cuerpo: unknown): void {
  const texto = JSON.stringify(cuerpo);
  for (const prohibido of ['comentario', 'idAnonimo', 'id_anonimo', 'huella', 'tokenDispositivo']) {
    expect(texto).not.toContain(prohibido);
  }
}

describe('contrato de resultados de la opinión (T024)', () => {
  it('FR-010 SC-005: GET /v1/puntos/{codigo}/resultado responde 200 con la regla de mínimo', async () => {
    const m = montar();
    const camino = '/v1/puntos/{codigo}/resultado';
    const cuerpo = (await validarRespuesta(
      camino,
      'get',
      await m.app.request(`/api/v1/puntos/${PUNTO.codigo}/resultado`),
    )) as {
      base: number;
      pocasOpiniones: boolean;
      ventana: string;
      promedio: number | null;
    };
    sinDatosPrivados(cuerpo);
    const minimo = numeroVigente('opinion.minimo_publicar');
    expect(cuerpo.ventana).toBe(`ultimas_${numeroVigente('opinion.ventana_semanas')}_semanas`);
    if (cuerpo.base < minimo) {
      expect(cuerpo.pocasOpiniones).toBe(true);
      expect(cuerpo.promedio).toBeNull();
    } else {
      expect(cuerpo.pocasOpiniones).toBe(false);
      expect(cuerpo.promedio).not.toBeNull();
    }
  });

  it('FR-022 FR-023: GET /v1/obras/{cui}/resultado responde 200 con tendencia semanal', async () => {
    const m = montar();
    const camino = '/v1/obras/{cui}/resultado';
    const cuerpo = (await validarRespuesta(
      camino,
      'get',
      await m.app.request(`/api/v1/obras/${m.obraCui}/resultado`),
    )) as {
      base: number;
      pocasOpiniones: boolean;
      tendencia: {
        semana: string;
        base: number;
        pocasOpiniones: boolean;
        promedio: number | null;
      }[];
    };
    sinDatosPrivados(cuerpo);
    expect(Array.isArray(cuerpo.tendencia)).toBe(true);
    const minimo = numeroVigente('opinion.minimo_publicar');
    for (const semana of cuerpo.tendencia) {
      if (semana.base < minimo) {
        expect(semana.pocasOpiniones).toBe(true);
        expect(semana.promedio).toBeNull();
      }
    }
  });

  it('el contrato de resultado exige base, pocasOpiniones y ventana', () => {
    const esquema = puntero('components', 'schemas', 'Resultado');
    const v = ajv.compile({ $ref: `contrato-resultado#/${esquema}` });
    expect(
      v({
        ventana: 'ultimas_4_semanas',
        base: 9,
        pocasOpiniones: true,
        promedio: null,
        distribucion: null,
        temasTop: null,
      }),
    ).toBe(true);
    expect(v({ base: 9, pocasOpiniones: true })).toBe(false);
    expect(
      v({
        ventana: 'ultimas_4_semanas',
        base: 10,
        pocasOpiniones: false,
        promedio: 3.5,
        distribucion: [1, 2, 3, 2, 2],
        temasTop: [{ temaId: PUNTO.id, cantidad: 4 }],
      }),
    ).toBe(true);
  });
});
