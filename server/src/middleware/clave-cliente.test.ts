import { Hono } from 'hono';
import { beforeEach, describe, expect, it } from 'vitest';
import { generarClaveCliente, hashClave, prefijoClave } from '@obravecina/domain';
import { crearMemoriaWebhooks, RelojFijo } from '@obravecina/adapters-local';
import type { AlcanceClaveApi, RepositorioClavesApi } from '@obravecina/ports';
import { registrarPedidos } from './sin-registro-de-cuerpo.js';
import { claveOpcional, exigirClave, type VariablesClave } from './clave-cliente.js';

/**
 * Claves de cliente de la API (008 FR-023, FR-024, FR-025, SC-008): el encabezado Bearer, la
 * clave nunca en la URL, el alcance pedido y el contexto que queda para las rutas.
 */

const AHORA = new Date('2026-12-19T15:00:00Z');
const MUNI = '00000000-0000-4000-8000-0000000000aa';
const HORA_MS = 3_600_000;

interface Cuerpo {
  codigo: string;
  title: string;
  type: string;
  status: number;
}
const cuerpo = async (r: Response) => (await r.json()) as Cuerpo;

const aHex = (b: Uint8Array) => Buffer.from(b).toString('hex');

interface Montaje {
  app: Hono<{ Variables: VariablesClave }>;
  claves: RepositorioClavesApi;
  reloj: RelojFijo;
  marcas: string[];
  registros: unknown[];
  crear(alcances?: AlcanceClaveApi[]): Promise<{ clave: string; id: string }>;
}

function montar(): Montaje {
  const reloj = new RelojFijo(AHORA);
  const memoria = crearMemoriaWebhooks({ reloj });
  const marcas: string[] = [];
  const claves: RepositorioClavesApi = {
    crear: (n) => memoria.claves.crear(n),
    buscarPorHash: (h) => memoria.claves.buscarPorHash(h),
    revocar: (m, id, en) => memoria.claves.revocar(m, id, en),
    rotar: (m, id, n) => memoria.claves.rotar(m, id, n),
    listar: (m) => memoria.claves.listar(m),
    marcarUso: async (id, ahora) => {
      marcas.push(id);
      await memoria.claves.marcarUso(id, ahora);
    },
  };
  const registros: unknown[] = [];
  const app = new Hono<{ Variables: VariablesClave }>().basePath('/api');
  app.use('*', registrarPedidos((e) => registros.push(e)) as never);
  const deps = { claves, reloj };
  app.put('/v1/obras/:cui', exigirClave(deps, 'obras:escribir'), (c) =>
    c.json({ contexto: c.get('claveApi') }),
  );
  app.post('/v1/webhooks', exigirClave(deps, 'webhooks:suscribir'), (c) => c.json({ ok: true }));
  app.get('/v1/lectura', claveOpcional(deps), (c) =>
    c.json({ contexto: c.get('claveApi') ?? null }),
  );
  return {
    app,
    claves,
    reloj,
    marcas,
    registros,
    async crear(alcances = ['obras:escribir']) {
      const clave = generarClaveCliente('demo');
      const fila = await claves.crear({
        municipalidadId: MUNI,
        nombre: 'Clave de prueba',
        prefijo: prefijoClave(clave) as string,
        hashHex: aHex(await hashClave(clave)),
        alcances,
        creadaPor: 'funcionario-1',
        creadaEn: AHORA,
      });
      return { clave, id: fila.id };
    },
  };
}

const PUT = (
  m: Montaje,
  encabezados: Record<string, string> = {},
  ruta = '/api/v1/obras/DEMO-0002',
) => m.app.request(ruta, { method: 'PUT', headers: encabezados });

describe('exigirClave (FR-023, FR-024, FR-025)', () => {
  let m: Montaje;
  beforeEach(() => {
    m = montar();
  });

  it('sin Authorization: 401 sin_credencial con WWW-Authenticate: Bearer', async () => {
    const res = await PUT(m);
    expect(res.status).toBe(401);
    expect(res.headers.get('www-authenticate')).toMatch(/^Bearer/);
    expect(res.headers.get('content-type')).toContain('application/problem+json');
    expect(await res.json()).toMatchObject({ status: 401, codigo: 'sin_credencial' });
  });

  it('un Authorization que no trae una clave con el formato: 401 clave_invalida', async () => {
    const res = await PUT(m, { Authorization: 'Bearer cualquier-cosa' });
    expect(res.status).toBe(401);
    expect(res.headers.get('www-authenticate')).toMatch(/^Bearer/);
    expect((await cuerpo(res)).codigo).toBe('clave_invalida');
  });

  it('clave inexistente: 401 clave_revocada', async () => {
    const res = await PUT(m, { Authorization: `Bearer ${generarClaveCliente('demo')}` });
    expect(res.status).toBe(401);
    expect((await cuerpo(res)).codigo).toBe('clave_revocada');
  });

  it('clave revocada: 401 clave_revocada', async () => {
    const { clave, id } = await m.crear();
    await m.claves.revocar(MUNI, id, AHORA);
    const res = await PUT(m, { Authorization: `Bearer ${clave}` });
    expect(res.status).toBe(401);
    expect((await cuerpo(res)).codigo).toBe('clave_revocada');
  });

  it('clave en la URL: 400 clave_en_url, aunque también venga en el encabezado', async () => {
    const { clave } = await m.crear();
    const solo = await PUT(m, {}, `/api/v1/obras/DEMO-0002?api_key=${clave}`);
    expect(solo.status).toBe(400);
    expect((await cuerpo(solo)).codigo).toBe('clave_en_url');
    const ambas = await PUT(
      m,
      { Authorization: `Bearer ${clave}` },
      `/api/v1/obras/DEMO-0002?x=${clave}`,
    );
    expect(ambas.status).toBe(400);
    expect((await cuerpo(ambas)).codigo).toBe('clave_en_url');
    expect(m.marcas).toEqual([]);
  });

  it('sin el alcance pedido: 403 sin_alcance', async () => {
    const { clave } = await m.crear(['obras:escribir']);
    const res = await m.app.request('/api/v1/webhooks', {
      method: 'POST',
      headers: { Authorization: `Bearer ${clave}` },
    });
    expect(res.status).toBe(403);
    expect((await cuerpo(res)).codigo).toBe('sin_alcance');
  });

  it('con clave válida deja {claveId, claveHash, municipalidadId, alcances} en c.var', async () => {
    const { clave, id } = await m.crear(['obras:escribir', 'webhooks:suscribir']);
    const res = await PUT(m, { Authorization: `Bearer ${clave}` });
    expect(res.status).toBe(200);
    const { contexto } = (await res.json()) as { contexto: Record<string, unknown> };
    expect(contexto).toMatchObject({
      claveId: id,
      claveHash: aHex(await hashClave(clave)),
      municipalidadId: MUNI,
      alcances: ['obras:escribir', 'webhooks:suscribir'],
    });
  });

  it('el título y el detalle siguen Accept-Language', async () => {
    const es = await PUT(m, { 'Accept-Language': 'es-PE' });
    expect((await cuerpo(es)).title).toBe('Falta la credencial');
    const en = await PUT(m, { 'Accept-Language': 'en-US' });
    const c = await cuerpo(en);
    expect(c.title).toBe('Missing credential');
    expect(c.type).toBe('https://obravecina.org/problemas/sin_credencial');
  });

  it('marca ultimo_uso_en como mucho una vez por hora', async () => {
    const { clave, id } = await m.crear();
    const h = { Authorization: `Bearer ${clave}` };
    await PUT(m, h);
    await PUT(m, h);
    expect(m.marcas).toEqual([id]);
    m.reloj.avanzar(HORA_MS - 1000);
    await PUT(m, h);
    expect(m.marcas).toEqual([id]);
    m.reloj.avanzar(2000);
    await PUT(m, h);
    expect(m.marcas).toEqual([id, id]);
  });

  it('si marcar el uso falla, el pedido sigue', async () => {
    const { clave } = await m.crear();
    const original = m.claves.marcarUso.bind(m.claves);
    (m.claves as { marcarUso: unknown }).marcarUso = async () => {
      throw new Error('base caída');
    };
    const res = await PUT(m, { Authorization: `Bearer ${clave}` });
    expect(res.status).toBe(200);
    (m.claves as { marcarUso: unknown }).marcarUso = original;
  });

  it('SC-008: la clave nunca aparece en los registros ni en las respuestas de error', async () => {
    const { clave } = await m.crear();
    await PUT(m, { Authorization: `Bearer ${clave}` });
    const respuestas = [
      await PUT(m, {}, `/api/v1/obras/DEMO-0002?api_key=${clave}`),
      await m.app.request('/api/v1/webhooks', {
        method: 'POST',
        headers: { Authorization: `Bearer ${clave}` },
      }),
    ];
    const textos = await Promise.all(respuestas.map((r) => r.text()));
    const visible = JSON.stringify(m.registros) + textos.join('');
    expect(visible).not.toContain(clave);
    expect(visible).not.toContain(prefijoClave(clave) as string);
  });
});

describe('claveOpcional (lecturas)', () => {
  it('sin Authorization sigue sin contexto', async () => {
    const m = montar();
    const res = await m.app.request('/api/v1/lectura');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ contexto: null });
  });

  it('con clave válida deja el contexto; con clave inválida o en la URL, responde el error', async () => {
    const m = montar();
    const { clave, id } = await m.crear();
    const ok = await m.app.request('/api/v1/lectura', {
      headers: { Authorization: `Bearer ${clave}` },
    });
    expect(((await ok.json()) as { contexto: { claveId: string } }).contexto.claveId).toBe(id);
    const mala = await m.app.request('/api/v1/lectura', {
      headers: { Authorization: `Bearer ${generarClaveCliente('demo')}` },
    });
    expect(mala.status).toBe(401);
    const url = await m.app.request(`/api/v1/lectura?token=${clave}`);
    expect(url.status).toBe(400);
  });
});
