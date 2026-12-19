import { describe, expect, it } from 'vitest';
import { ErrorDatos, type OpcionesBackendAmplify } from './backend.js';
import { RepositorioObrasApiAmplify } from './obras-api.js';

/** D-113 revisada (T048): sin `db-js`, `pg` ni `SET ROLE`; la Data API con la clave publicable. */

interface Pedido {
  readonly url: URL;
  readonly cabeceras: Headers;
  readonly cuerpo: unknown;
}

function transporteFalso(estado: number, cuerpo: unknown) {
  const pedidos: Pedido[] = [];
  const transporte = async (entrada: string | URL | Request, init?: RequestInit) => {
    const r = new Request(entrada, init);
    const texto = await r.text();
    // El cliente pregunta primero si hay una sesión de usuario; sin ella, sigue como `anon`.
    if (new URL(r.url).pathname.startsWith('/auth/')) {
      return new Response('null', { status: 200, headers: { 'content-type': 'application/json' } });
    }
    pedidos.push({
      url: new URL(r.url),
      cabeceras: r.headers,
      cuerpo: texto ? JSON.parse(texto) : undefined,
    });
    return new Response(JSON.stringify(cuerpo), {
      status: estado,
      headers: { 'content-type': 'application/json' },
    });
  };
  const opciones: OpcionesBackendAmplify = {
    urlBackend: 'http://localhost:3001',
    clavePublicable: 'hpk_v1.local',
    fetch: transporte as typeof fetch,
  };
  return { opciones, pedidos };
}

const contexto = {
  claveHash: 'aa'.repeat(32),
  clave: 'ovk_demo_AAAAAAAA_x',
  municipalidadId: '00000000-0000-4000-8000-0000000000a1',
};

describe('RepositorioObrasApiAmplify (FR-008, D-113 revisada)', () => {
  it('llama a rpc/guardar_obra_api con la clave publicable y sin token de funcionaria', async () => {
    const { opciones, pedidos } = transporteFalso(200, { resultado: 'creada', version: 1 });
    const r = await new RepositorioObrasApiAmplify(opciones).guardar(
      contexto,
      'DEMO-0001',
      { nombre: 'Obra' },
      null,
    );
    expect(r).toEqual({ resultado: 'creada', version: 1 });
    expect(pedidos).toHaveLength(1);
    expect(pedidos[0]?.url.pathname).toBe('/rest/rpc/guardar_obra_api');
    expect(pedidos[0]?.cabeceras.get('apikey')).toBe('hpk_v1.local');
    expect(pedidos[0]?.cabeceras.get('authorization') ?? '').not.toMatch(/service_role/);
    expect(pedidos[0]?.cuerpo).toEqual({
      p_clave: contexto.clave,
      p_municipalidad_id: contexto.municipalidadId,
      p_cui: 'DEMO-0001',
      p_datos: { nombre: 'Obra' },
      p_version_esperada: null,
    });
  });

  it.each([
    [{ resultado: 'ajena' }, { resultado: 'ajena' }],
    [{ resultado: 'sin_permiso' }, { resultado: 'sin_permiso' }],
    [
      { resultado: 'version_distinta', version: 5 },
      { resultado: 'version_distinta', version: 5 },
    ],
    [
      { resultado: 'sin_cambios', version: 3 },
      { resultado: 'sin_cambios', version: 3 },
    ],
    [
      { resultado: 'actualizada', version: '4' },
      { resultado: 'actualizada', version: 4 },
    ],
  ])('traduce %j', async (cuerpo, esperado) => {
    const { opciones } = transporteFalso(200, cuerpo);
    expect(
      await new RepositorioObrasApiAmplify(opciones).guardar(contexto, 'DEMO-0001', {}, 1),
    ).toEqual(esperado);
  });

  it('una clave revocada o ajena llega como sin_permiso (la RLS de anon no deja pasar nada)', async () => {
    const { opciones } = transporteFalso(200, { resultado: 'sin_permiso' });
    expect(
      (await new RepositorioObrasApiAmplify(opciones).guardar(contexto, 'DEMO-0001', {}, null))
        .resultado,
    ).toBe('sin_permiso');
  });

  it('sin la clave en claro o sin clave publicable no llama a la Data API', async () => {
    const { opciones, pedidos } = transporteFalso(200, {});
    await expect(
      new RepositorioObrasApiAmplify(opciones).guardar(
        { claveHash: contexto.claveHash, municipalidadId: contexto.municipalidadId },
        'DEMO-1',
        {},
        null,
      ),
    ).rejects.toThrow(/clave en claro/);
    const sinClave: OpcionesBackendAmplify = { urlBackend: opciones.urlBackend };
    expect(() => new RepositorioObrasApiAmplify(sinClave)).toThrow(
      /AMPLIFY_BACKEND_PUBLISHABLE_KEY/,
    );
    expect(pedidos).toHaveLength(0);
  });

  it('un error de la base no filtra los datos de la obra', async () => {
    const { opciones } = transporteFalso(400, { code: '22023', message: 'x' });
    await expect(
      new RepositorioObrasApiAmplify(opciones).guardar(
        contexto,
        'DEMO-1',
        { secreto: 'no-sale' },
        null,
      ),
    ).rejects.toSatisfy((e: unknown) => e instanceof ErrorDatos && !e.message.includes('no-sale'));
  });
});
