import { randomInt, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { Ajv2020 } from 'ajv/dist/2020.js';
import addFormatsModulo from 'ajv-formats';
import { parse } from 'yaml';
import { describe, expect, it } from 'vitest';
import {
  IdentidadEnMemoria,
  RelojFijo,
  RepositorioOpinionesEnMemoria,
  RepositorioResultadosEnMemoria,
  RepositorioTemasEnMemoria,
} from '../../packages/adapters-local/src/memoria.js';
import { lunesSemanaLima, numeroVigente } from '../../packages/domain/src/index.js';
import type {
  ActividadPanel,
  PerfilPanel,
  RepositorioPanel,
} from '../../packages/ports/src/index.js';
import { crearApp } from '../../server/src/app.js';
import { AHORA, MUNICIPALIDAD_ID, PUNTO, TEMA } from '../../server/src/rutas/v1/prueba-apoyo.js';

/**
 * T022 (US3): `GET /v1/panel/obras` y `GET /v1/panel/obras/{obraId}` cumplen
 * `specs/004-panel-municipal/contracts/panel.openapi.yaml` (FR-005, FR-006, FR-011, FR-016).
 */

type Documento = { paths: Record<string, Record<string, Operacion>> };
type Operacion = {
  responses: Record<string, { content?: Record<string, { schema: unknown }> }>;
};

function normalizarNullable(nodo: unknown): unknown {
  if (Array.isArray(nodo)) return nodo.map(normalizarNullable);
  if (!nodo || typeof nodo !== 'object') return nodo;
  const copia: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(nodo)) {
    if (k === 'nullable') continue;
    copia[k] = normalizarNullable(v);
  }
  const orig = nodo as Record<string, unknown>;
  if (orig['nullable'] === true && typeof copia['type'] === 'string') {
    copia['type'] = [copia['type'], 'null'];
  }
  return copia;
}

const ruta = new URL(
  '../../specs/004-panel-municipal/contracts/panel.openapi.yaml',
  import.meta.url,
);
const documento = normalizarNullable(parse(readFileSync(ruta, 'utf8'))) as Documento;

const addFormats =
  (addFormatsModulo as unknown as { default?: typeof addFormatsModulo }).default ??
  addFormatsModulo;
const ajv = new Ajv2020({ strict: false, allErrors: true });
addFormats(ajv);
ajv.addSchema({ ...documento, $id: 'contrato-panel' });

const puntero = (...partes: string[]) =>
  partes.map((p) => p.replaceAll('~', '~0').replaceAll('/', '~1')).join('/');

function validar(ref: string, valor: unknown): void {
  const validador =
    ajv.getSchema(`contrato-panel#/${ref}`) ?? ajv.compile({ $ref: `contrato-panel#/${ref}` });
  expect(validador(valor), JSON.stringify(validador.errors)).toBe(true);
}

async function validarRespuesta(camino: string, metodo: string, res: Response): Promise<unknown> {
  const op = documento.paths[camino]?.[metodo];
  if (!op) throw new Error(`El contrato no tiene ${metodo.toUpperCase()} ${camino}`);
  const estado = String(res.status);
  const declarada = op.responses[estado];
  expect(declarada, `${metodo.toUpperCase()} ${camino} no declara ${estado}`).toBeDefined();
  const texto = await res.text();
  const contenido = declarada?.content;
  if (!contenido) return undefined;
  const tipo = (res.headers.get('content-type') ?? '').split(';')[0] ?? '';
  expect(Object.keys(contenido)).toContain(tipo);
  const cuerpo: unknown = JSON.parse(texto);
  validar(puntero('paths', camino, metodo, 'responses', estado, 'content', tipo, 'schema'), cuerpo);
  return cuerpo;
}

const OBRA_ID = PUNTO.obraId;
const OBRA_AJENA_ID = '00000000-0000-4000-8000-000000000999';
const PUNTO_RECIENTE = '00000000-0000-4000-8000-000000000105';
const PUNTO_VIEJO = '00000000-0000-4000-8000-000000000106';
const PUNTO_NUNCA = '00000000-0000-4000-8000-000000000107';
const DIA_MS = 86_400_000;

async function montar(cantidadOpiniones: number) {
  const reloj = new RelojFijo(AHORA);
  const identidad = new IdentidadEnMemoria({
    ahora: () => reloj.ahora(),
    duracionSesionSegundos: 43_200,
  });
  const correo = 'lectura@example.test';
  const clave = randomUUID();
  const codigo = String(randomInt(100_000, 1_000_000));
  identidad.registrar({ id: 'u1', correo, nombre: 'Luisa', contrasena: clave, codigo });

  const perfil: PerfilPanel = {
    id: 'u1',
    nombre: 'Luisa',
    municipalidadId: MUNICIPALIDAD_ID,
    rol: 'lectura',
    estado: 'activo',
    cuentaDemo: false,
    municipioDemo: false,
    funcionarioPrueba: false,
    maxHoras: 12,
    inactividadMin: 30,
    conservacionAnios: 5,
  };
  const actividad = new Map<string, ActividadPanel>();
  const dias = numeroVigente('panel.punto_sin_fotos_dias');

  const datos: RepositorioPanel = {
    perfil: async (id) => (id === 'u1' ? perfil : null),
    actividad: async (id) => actividad.get(id) ?? null,
    registrar: async (id, valor) => {
      actividad.set(id, valor);
    },
    activar: async () => {},
    auditar: async () => {},
    reiniciarDemostracion: async () => 0,
    obras: async (muni) =>
      muni === MUNICIPALIDAD_ID ? [{ id: OBRA_ID, nombre: 'Parque de prueba' }] : [],
    obra: async (muni, id) => {
      if (muni !== MUNICIPALIDAD_ID || id !== OBRA_ID) return null;
      return {
        obra: { id: OBRA_ID, nombre: 'Parque de prueba' },
        diasSinFotos: dias,
        contadores: { fotos: 3, comentarios: 5, preguntas: 0, propuestas: 0 },
        puntos: [
          {
            id: PUNTO_RECIENTE,
            nombre: 'Reciente',
            ultimaFoto: new Date(AHORA.getTime() - 2 * DIA_MS),
          },
          {
            id: PUNTO_VIEJO,
            nombre: 'Sin foto reciente',
            ultimaFoto: new Date(AHORA.getTime() - (dias + 1) * DIA_MS),
          },
          { id: PUNTO_NUNCA, nombre: 'Nunca fotografiado', ultimaFoto: null },
        ],
        grupoAdvertencia: { cantidad: 21, dia: '2026-12-14' },
      };
    },
    colaFotos: async () => [],
    capturaParaModerar: async () => null,
    aprobarCaptura: async () => false,
    rechazarCaptura: async () => false,
    comentariosPendientes: async () => [],
    comentarioParaModerar: async () => null,
    decidirComentario: async () => false,
    grupoParaDecidir: async () => null,
    decidirGrupo: async () => false,
    anonimizarAuditoria: async () => 0,
    respuestas: async () => [],
    respuesta: async () => null,
    crearRespuesta: async () => {
      throw new Error('no usado');
    },
    actualizarRespuesta: async () => false,
    publicarRespuesta: async () => false,
    retirarRespuesta: async () => false,
    comentariosAprobados: async () => [],
    capturasAprobadas: async () => [],
    publicarEnIngles: async () => false,
    fijarPublicarEnIngles: async () => {},
    auditoria: async () => [],
    funcionarios: async () => [],
    crearFuncionario: async () => {
      throw new Error('no usado');
    },
    cambiarRol: async () => false,
    darDeBajaFuncionario: async () => false,
  };

  const opiniones = new RepositorioOpinionesEnMemoria();
  const semana = lunesSemanaLima(AHORA);
  for (let i = 0; i < cantidadOpiniones; i++) {
    await opiniones.registrar({
      puntoId: PUNTO.id,
      obraId: OBRA_ID,
      semana,
      calificacion: i % 2 === 0 ? 4 : 3,
      temas: [TEMA.id],
      comentario: null,
      comentarioTuvoOcultamiento: false,
      estadoComentario: null,
      idAnonimoSemana: `anonimo-semana-${String(i).padStart(4, '0')}`,
      creadaEn: AHORA,
    });
  }
  const temas = new RepositorioTemasEnMemoria();
  await temas.guardar(TEMA);
  const resultados = new RepositorioResultadosEnMemoria(
    opiniones,
    [{ id: PUNTO.id, obraId: OBRA_ID }],
    [{ id: OBRA_ID, cui: '1234567' }],
    reloj,
  );

  const app = crearApp({
    panel: { identidad, reloj, datos, resultados, temas },
  });

  const inicio = await app.request('/api/v1/panel/sesion', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ correo, contrasena: clave, codigo }),
  });
  expect(inicio.status).toBe(200);
  const cookie = (inicio.headers.get('set-cookie') ?? '').split(';')[0] ?? '';
  return { app, cookie };
}

describe('contrato de obras del panel (T022)', () => {
  it('FR-005 FR-016: GET /v1/panel/obras lista solo las obras de la municipalidad', async () => {
    const { app, cookie } = await montar(0);
    const sinSesion = await app.request('/api/v1/panel/obras');
    expect(sinSesion.status).toBe(401);

    const cuerpo = await validarRespuesta(
      '/v1/panel/obras',
      'get',
      await app.request('/api/v1/panel/obras', { headers: { cookie } }),
    );
    expect(cuerpo).toEqual([{ id: OBRA_ID, nombre: 'Parque de prueba' }]);
  });

  it('FR-005 FR-006 FR-011: GET /v1/panel/obras/{obraId} oculta cifras con menos del mínimo y lista puntos sin fotos', async () => {
    const { app, cookie } = await montar(9);
    const cuerpo = (await validarRespuesta(
      '/v1/panel/obras/{obraId}',
      'get',
      await app.request(`/api/v1/panel/obras/${OBRA_ID}`, { headers: { cookie } }),
    )) as {
      pocasOpiniones: boolean;
      promedio: number | null;
      contadores: { fotos: number; comentarios: number; preguntas: number; propuestas: number };
      puntosSinFotos: { puntoId: string; ultimaFoto: string | null }[];
      grupoAdvertencia: { cantidad: number; dia: string } | null;
    };

    expect(cuerpo.pocasOpiniones).toBe(true);
    expect(cuerpo.promedio).toBeNull();
    expect(cuerpo.contadores).toEqual({ fotos: 3, comentarios: 5, preguntas: 0, propuestas: 0 });
    expect(cuerpo.puntosSinFotos.map((p) => p.puntoId)).toEqual([PUNTO_VIEJO, PUNTO_NUNCA]);
    expect(cuerpo.grupoAdvertencia).toEqual({ cantidad: 21, dia: '2026-12-14' });
  });

  it('FR-005 FR-016: con 10 o más opiniones entrega el promedio; otra municipalidad o id inválido responde 404', async () => {
    const { app, cookie } = await montar(10);
    const cuerpo = (await validarRespuesta(
      '/v1/panel/obras/{obraId}',
      'get',
      await app.request(`/api/v1/panel/obras/${OBRA_ID}`, { headers: { cookie } }),
    )) as { pocasOpiniones: boolean; promedio: number | null };
    expect(cuerpo.pocasOpiniones).toBe(false);
    expect(cuerpo.promedio).toBe(3.5);

    const ajena = await app.request(`/api/v1/panel/obras/${OBRA_AJENA_ID}`, {
      headers: { cookie },
    });
    await validarRespuesta('/v1/panel/obras/{obraId}', 'get', ajena);
    expect(ajena.status).toBe(404);

    const invalido = await app.request('/api/v1/panel/obras/no-es-uuid', { headers: { cookie } });
    expect(invalido.status).toBe(404);
  });
});
