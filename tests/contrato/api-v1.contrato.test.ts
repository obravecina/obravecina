/**
 * Contrato de la API pública v1 (008 FR-019, SC-002; tasks.md T071 y T077): cada respuesta de
 * `PUT /api/v1/obras/{cui}` y de las lecturas `GET …/resumen` y `GET …/time-lapse` valida con Ajv contra `server/src/contrato/openapi.v1.json`. Corre
 * contra:
 *  - memoria, siempre (`pnpm test`);
 *  - PostgREST, si hay `OBRAVECINA_POSTGREST_URL` y `PGRST_JWT_SECRET` (`pnpm test:docker`);
 *  - Amplify local, si `OBRAVECINA_CONTRATO_AWS=1` (stack de `aws amplifygen3 local run`).
 * Los CUI son demo y al azar en cada corrida, así que se puede repetir sobre la misma base.
 */
import { readFileSync } from 'node:fs';
import { Ajv2020 } from 'ajv/dist/2020.js';
import addFormatsModulo from 'ajv-formats';
import { describe, expect, it } from 'vitest';
import {
  AlmacenFotosEnMemoria,
  ContadorLimitesPostgrest,
  ProveedorClavesEnMemoria,
  RelojFijo,
  RepositorioCapturasEnMemoria,
  RepositorioClavesApiPostgrest,
  RepositorioObrasApiPostgrest,
  RepositorioPaginaPublicaEnMemoria,
  RepositorioPaginaPublicaPostgrest,
  RepositorioPuntosEnMemoria,
  crearMemoriaWebhooks,
  crearOrigenPedidoLocal,
  opcionesPostgrestDesdeEntorno,
} from '../../packages/adapters-local/src/index.js';
import {
  ContadorLimitesAmplify,
  RepositorioClavesApiAmplify,
  RepositorioObrasApiAmplify,
  RepositorioPaginaPublicaAmplify,
} from '../../packages/adapters-aws/src/index.js';
import {
  generarClaveCliente,
  hashClave,
  numeroVigente,
  prefijoClave,
} from '../../packages/domain/src/index.js';
import type {
  AlcanceClaveApi,
  ContadorLimites,
  RepositorioClavesApi,
  RepositorioObrasApi,
  RepositorioPaginaPublica,
} from '../../packages/ports/src/index.js';
import { crearApp } from '../../server/src/app.js';

const MUNI_A = 'd0000000-0000-4000-8000-000000000001';
const MUNI_B = 'e0000000-0000-4000-8000-000000000001';

type Respuestas = Record<string, { $ref?: string; content?: Record<string, { schema: unknown }> }>;
interface Documento {
  paths: Record<string, Record<string, { responses: Respuestas }>>;
  components: { responses: Respuestas };
}

const documento = JSON.parse(
  readFileSync(new URL('../../server/src/contrato/openapi.v1.json', import.meta.url), 'utf8'),
) as Documento;

const addFormats =
  (addFormatsModulo as unknown as { default?: typeof addFormatsModulo }).default ??
  addFormatsModulo;
const ajv = new Ajv2020({ strict: false, allErrors: true });
addFormats(ajv);
ajv.addSchema({ ...documento, $id: 'contrato-api-v1' });

/** La respuesta declarada para ese estado, con su `$ref` a `components.responses` resuelto. */
function declarada(camino: string, metodo: string, estado: number) {
  const r = documento.paths[camino]?.[metodo]?.responses[String(estado)];
  if (!r)
    throw new Error(`El contrato no declara ${estado} para ${metodo.toUpperCase()} ${camino}`);
  if (!r.$ref) return r;
  const nombre = r.$ref.split('/').pop() as string;
  const resuelta = documento.components.responses[nombre];
  if (!resuelta) throw new Error(`El contrato no tiene la respuesta ${nombre}`);
  return resuelta;
}

/** Valida el cuerpo y el tipo de la respuesta contra lo que declara el contrato. */
async function validar(camino: string, res: Response, metodo = 'put'): Promise<unknown> {
  const r = declarada(camino, metodo, res.status);
  const tipo = (res.headers.get('content-type') ?? '').split(';')[0] ?? '';
  const contenido = r.content?.[tipo];
  expect(contenido, `${metodo} ${camino} ${res.status} no declara ${tipo}`).toBeDefined();
  const cuerpo: unknown = await res.json();
  const validador = ajv.compile({
    $ref:
      'contrato-api-v1#/components/schemas/' +
      ((contenido?.schema as { $ref: string }).$ref.split('/').pop() as string),
  });
  expect(validador(cuerpo), JSON.stringify(validador.errors)).toBe(true);
  return cuerpo;
}

const aHex = (b: Uint8Array): string => Buffer.from(b).toString('hex');

const OBRA = {
  nombre: 'Obra de contrato API v1',
  descripcion: 'Prueba de contrato de la API.',
  ejecutor: 'Constructora Demo S.A.',
  monto: { valor: 1000, moneda: 'PEN' },
  plazo: { inicio: '2026-01-15', fin: '2026-12-31' },
  avance_pct: 10,
  estado: 'activa',
  area: {
    type: 'Polygon',
    coordinates: [
      [
        [-77.05, -12.05],
        [-77.04, -12.05],
        [-77.04, -12.04],
        [-77.05, -12.04],
        [-77.05, -12.05],
      ],
    ],
  },
};

interface Contexto {
  readonly claves: RepositorioClavesApi;
  readonly obras: RepositorioObrasApi;
  readonly contador: ContadorLimites;
  readonly paginaPublica: RepositorioPaginaPublica;
  /**
   * Deja la obra visible, con un punto y fotos, antes de que el `PUT` genere su instantánea. Solo
   * la memoria lo sabe hacer; con base real la obra nace sin puntos (`undefined`).
   */
  readonly prepararVisible?: (cui: string) => void;
}

function probarApiV1(nombre: string, preparar: () => Contexto, saltar = false): void {
  describe.skipIf(saltar)(`API v1 PUT /obras/{cui}: ${nombre}`, () => {
    const opciones = { timeout: 30_000 };

    function montar() {
      const c = preparar();
      const app = crearApp({
        v1: {
          puntos: new RepositorioPuntosEnMemoria([]),
          capturas: new RepositorioCapturasEnMemoria(),
          claves: new ProveedorClavesEnMemoria(),
          almacen: new AlmacenFotosEnMemoria(),
          reloj: new RelojFijo(new Date()),
          origen: crearOrigenPedidoLocal(),
          clavesApi: c.claves,
          obrasApi: c.obras,
          contadorLimites: c.contador,
          paginaPublica: c.paginaPublica,
        },
      });
      async function sembrar(
        municipalidadId: string,
        alcances: AlcanceClaveApi[] = ['obras:escribir'],
      ) {
        const clave = generarClaveCliente('demo');
        const fila = await c.claves.crear({
          municipalidadId,
          nombre: 'Contrato API v1',
          prefijo: prefijoClave(clave) as string,
          hashHex: aHex(await hashClave(clave)),
          alcances,
          creadaPor: 'contrato-api-v1',
          creadaEn: new Date(),
        });
        return { clave, id: fila.id };
      }
      const cui = () => `DEMO-${String(Math.floor(Math.random() * 10_000)).padStart(4, '0')}`;
      const put = (
        clave: string | null,
        cuiPedido: string,
        cuerpo: unknown = OBRA,
        extra: Record<string, string> = {},
        tipo = 'application/json',
      ) =>
        app.request(`/api/v1/obras/${cuiPedido}`, {
          method: 'PUT',
          headers: {
            'Content-Type': tipo,
            ...(clave && { Authorization: `Bearer ${clave}` }),
            ...extra,
          },
          body: JSON.stringify(cuerpo),
        });
      return { c, sembrar, cui, put };
    }

    it(
      '201 creada, 200 sin_cambios y 200 actualizada validan con ResultadoGuardar',
      opciones,
      async () => {
        const m = montar();
        const { clave } = await m.sembrar(MUNI_A);
        const cui = m.cui();
        const creada = await m.put(clave, cui);
        expect(creada.status).toBe(201);
        expect(creada.headers.get('etag')).toBe('"1"');
        expect(creada.headers.get('location')).toBe(`/api/v1/obras/${cui}`);
        expect(await validar('/obras/{cui}', creada)).toMatchObject({
          resultado: 'creada',
          version: 1,
        });

        const igual = await m.put(clave, cui);
        expect(igual.status).toBe(200);
        expect(await validar('/obras/{cui}', igual)).toMatchObject({ resultado: 'sin_cambios' });

        const cambio = await m.put(clave, cui, { ...OBRA, avance_pct: 55 }, { 'If-Match': '"1"' });
        expect(cambio.status).toBe(200);
        expect(cambio.headers.get('etag')).toBe('"2"');
        expect(await validar('/obras/{cui}', cambio)).toMatchObject({
          resultado: 'actualizada',
          version: 2,
        });
      },
    );

    it(
      '412 con If-Match viejo y con If-None-Match: * sobre una obra existente',
      opciones,
      async () => {
        const m = montar();
        const { clave } = await m.sembrar(MUNI_A);
        const cui = m.cui();
        await m.put(clave, cui);
        const viejo = await m.put(clave, cui, { ...OBRA, avance_pct: 20 }, { 'If-Match': '"9"' });
        expect(viejo.status).toBe(412);
        expect(await validar('/obras/{cui}', viejo)).toMatchObject({ codigo: 'version_distinta' });
        const existe = await m.put(
          clave,
          cui,
          { ...OBRA, avance_pct: 20 },
          { 'If-None-Match': '*' },
        );
        expect(existe.status).toBe(412);
        await validar('/obras/{cui}', existe);
      },
    );

    it('422 con todos los errores, 400 con CUI inválido y 415 sin JSON', opciones, async () => {
      const m = montar();
      const { clave } = await m.sembrar(MUNI_A);
      const invalida = await m.put(clave, m.cui(), { ...OBRA, nombre: '', avance_pct: 300 });
      expect(invalida.status).toBe(422);
      const cuerpo = (await validar('/obras/{cui}', invalida)) as { errors: unknown[] };
      expect(cuerpo.errors.length).toBeGreaterThanOrEqual(2);
      const cuiMalo = await m.put(clave, 'DEMO-1');
      expect(cuiMalo.status).toBe(400);
      await validar('/obras/{cui}', cuiMalo);
      const texto = await m.put(clave, m.cui(), OBRA, {}, 'text/plain');
      expect(texto.status).toBe(415);
      await validar('/obras/{cui}', texto);
    });

    it(
      '404 para un CUI de otra municipalidad; 401 sin clave; 403 sin alcance',
      opciones,
      async () => {
        const m = montar();
        const a = await m.sembrar(MUNI_A);
        const b = await m.sembrar(MUNI_B);
        const cui = m.cui();
        expect((await m.put(a.clave, cui)).status).toBe(201);
        const ajena = await m.put(b.clave, cui, { ...OBRA, nombre: 'Intento ajeno' });
        expect(ajena.status).toBe(404);
        await validar('/obras/{cui}', ajena);

        const sinClave = await m.put(null, cui);
        expect(sinClave.status).toBe(401);
        await validar('/obras/{cui}', sinClave);

        const soloWebhooks = await m.sembrar(MUNI_A, ['webhooks:suscribir']);
        const sinAlcance = await m.put(soloWebhooks.clave, cui);
        expect(sinAlcance.status).toBe(403);
        await validar('/obras/{cui}', sinAlcance);
      },
    );
  });

  describe.skipIf(saltar)(`API v1 GET resumen y time-lapse: ${nombre}`, () => {
    const opciones = { timeout: 30_000 };

    async function montarLecturas() {
      const c = preparar();
      const reloj = new RelojFijo(new Date());
      const app = crearApp({
        v1: {
          puntos: new RepositorioPuntosEnMemoria([]),
          capturas: new RepositorioCapturasEnMemoria(),
          claves: new ProveedorClavesEnMemoria(),
          almacen: new AlmacenFotosEnMemoria(),
          reloj,
          origen: crearOrigenPedidoLocal(),
          clavesApi: c.claves,
          obrasApi: c.obras,
          contadorLimites: c.contador,
          paginaPublica: c.paginaPublica,
        },
      });
      const clave = generarClaveCliente('demo');
      await c.claves.crear({
        municipalidadId: MUNI_A,
        nombre: 'Contrato lecturas',
        prefijo: prefijoClave(clave) as string,
        hashHex: aHex(await hashClave(clave)),
        alcances: ['obras:escribir'],
        creadaPor: 'contrato-api-v1',
        creadaEn: new Date(),
      });
      const cui = `DEMO-${String(Math.floor(Math.random() * 10_000)).padStart(4, '0')}`;
      c.prepararVisible?.(cui);
      const creada = await app.request(`/api/v1/obras/${cui}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${clave}` },
        body: JSON.stringify(OBRA),
      });
      expect(creada.status).toBe(201);
      const leer = (ruta: string, cabeceras: Record<string, string> = {}) =>
        app.request(`/api/v1/obras/${ruta}`, { headers: cabeceras });
      return { c, cui, leer };
    }

    it('200 del resumen valida con ResumenObra y 304 con su ETag', opciones, async () => {
      const m = await montarLecturas();
      const res = await m.leer(`${m.cui}/resumen`);
      expect(res.status).toBe(200);
      expect(res.headers.get('set-cookie')).toBeNull();
      const cuerpo = (await validar('/obras/{cui}/resumen', res.clone(), 'get')) as {
        cui: string;
        animo: { pocas_opiniones: boolean };
      };
      expect(cuerpo.cui).toBe(m.cui);
      expect(cuerpo.animo.pocas_opiniones).toBe(true);

      const igual = await m.leer(`${m.cui}/resumen`, {
        'If-None-Match': res.headers.get('etag') ?? '',
      });
      expect(igual.status).toBe(304);
      declarada('/obras/{cui}/resumen', 'get', 304);
    });

    it(
      '200 del time-lapse valida con TimeLapse, de la más antigua a la más nueva',
      opciones,
      async () => {
        const m = await montarLecturas();
        if (!m.c.prepararVisible) {
          // Con base real la obra nace sin puntos: solo se comprueba el 404 de un punto ajeno.
          const sin = await m.leer(`${m.cui}/puntos/K7MPQ2RX/time-lapse`);
          expect(sin.status).toBe(404);
          await validar('/obras/{cui}/puntos/{codigo}/time-lapse', sin, 'get');
          return;
        }
        const res = await m.leer(`${m.cui}/puntos/K7MPQ2RX/time-lapse`);
        expect(res.status).toBe(200);
        const cuerpo = (await validar('/obras/{cui}/puntos/{codigo}/time-lapse', res, 'get')) as {
          fotos: { fecha: string }[];
        };
        expect(cuerpo.fotos.length).toBeGreaterThanOrEqual(2);
        const fechas = cuerpo.fotos.map((f) => Date.parse(f.fecha));
        expect([...fechas].sort((a, b) => a - b)).toEqual(fechas);
      },
    );

    it(
      '404 de un CUI inexistente y 400 de un CUI mal formado validan con Problema',
      opciones,
      async () => {
        const m = await montarLecturas();
        for (const camino of ['resumen', 'puntos/K7MPQ2RX/time-lapse']) {
          const ruta =
            camino === 'resumen'
              ? '/obras/{cui}/resumen'
              : '/obras/{cui}/puntos/{codigo}/time-lapse';
          const noExiste = await m.leer(`DEMO-9998/${camino}`);
          expect(noExiste.status).toBe(404);
          await validar(ruta, noExiste, 'get');
          const malo = await m.leer(`DEMO-1/${camino}`);
          expect(malo.status).toBe(400);
          await validar(ruta, malo, 'get');
        }
      },
    );

    it(
      '429 al superar el límite sin clave valida con Problema y trae Retry-After',
      opciones,
      async () => {
        const m = await montarLecturas();
        const limite = numeroVigente('api.limite_sin_clave_por_min');
        for (let i = 0; i < limite; i++) {
          expect((await m.leer(`DEMO-9998/resumen`)).status).toBe(404);
        }
        const res = await m.leer(`${m.cui}/resumen`);
        expect(res.status).toBe(429);
        expect(Number(res.headers.get('retry-after'))).toBeGreaterThan(0);
        await validar('/obras/{cui}/resumen', res, 'get');
      },
    );
  });
}

// --- Memoria: pnpm test ---------------------------------------------------------------------

probarApiV1('memoria', () => {
  const m = crearMemoriaWebhooks();
  const paginaPublica = new RepositorioPaginaPublicaEnMemoria();
  return {
    claves: m.claves,
    obras: m.obras,
    contador: m.contadores,
    paginaPublica,
    prepararVisible: (cui) => {
      const ahora = Date.now();
      paginaPublica.sembrarObra(`obra-${cui}`, cui, 'activa', {
        obra: { cui, nombre: OBRA.nombre, estado: 'activa', municipalidad: 'Muni Demo' },
        ficha: null,
        resultados: {
          obra: {
            base: 0,
            pocasOpiniones: true,
            promedio: null,
            distribucion: null,
            temasTop: null,
          },
          puntos: {},
        },
        temas: [],
        puntos: [{ id: 'p1', codigo: 'K7MPQ2RX', nombre: 'Entrada', estado: 'activo' }],
        fotos: [1, 2, 3].map((n) => ({
          puntoId: 'p1',
          clave: String(n).padStart(22, 'A'),
          capturadaEn: new Date(ahora - n * 86_400_000),
        })),
        respuestas: [],
        preguntasFrecuentes: [],
      });
    },
  };
});

// --- PostgREST: pnpm test:docker ------------------------------------------------------------

probarApiV1(
  'PostgREST (Docker)',
  () => {
    const o = opcionesPostgrestDesdeEntorno();
    return {
      claves: new RepositorioClavesApiPostgrest(o),
      obras: new RepositorioObrasApiPostgrest(o),
      contador: new ContadorLimitesPostgrest(o),
      paginaPublica: new RepositorioPaginaPublicaPostgrest(o),
    };
  },
  !(process.env['OBRAVECINA_POSTGREST_URL'] && process.env['PGRST_JWT_SECRET']),
);

// --- Amplify local: a mano --------------------------------------------------------------------

probarApiV1(
  'Amplify local (stack de aws amplifygen3 local)',
  () => {
    const o = {
      urlBackend: process.env['AMPLIFY_BACKEND_URL'] ?? 'http://localhost:3001',
      clavePublicable: process.env['AMPLIFY_BACKEND_PUBLISHABLE_KEY'] ?? 'hpk_v1.local',
    };
    return {
      claves: new RepositorioClavesApiAmplify(o),
      obras: new RepositorioObrasApiAmplify(o),
      contador: new ContadorLimitesAmplify(o),
      paginaPublica: new RepositorioPaginaPublicaAmplify(o),
    };
  },
  process.env['OBRAVECINA_CONTRATO_AWS'] !== '1',
);
