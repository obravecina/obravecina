import { generarClaveCliente, hashClave } from '@obravecina/domain';
import { describe, expect, it } from 'vitest';
import { RepositorioClavesApiAmplify } from './webhooks.js';
import { RepositorioObrasApiAmplify } from './obras-api.js';

/**
 * V-1 (specs/008-api-webhooks/research.md D-113; tasks.md T010): contra la Data API del stack local
 * de Amplify (`aws amplifygen3 local run`), con la clave publicable (rol `anon`):
 * - una función `SECURITY INVOKER` corre como `anon`, con `rolbypassrls = false`;
 * - puede fijar el contexto de la clave con `set_config(..., true)`;
 * - la RLS y los privilegios de `anon` se aplican (no lee tablas privadas).
 * Solo corre a mano: `OBRAVECINA_CONTRATO_AWS=1 pnpm exec vitest run packages/adapters-aws/src/obras-api.v1.test.ts`.
 * `AMPLIFY_BACKEND_URL` y `AMPLIFY_BACKEND_PUBLISHABLE_KEY` cambian el stack al que apunta.
 */
const entorno = process.env;
const saltar = entorno['OBRAVECINA_CONTRATO_AWS'] !== '1';
const base = entorno['AMPLIFY_BACKEND_URL'] ?? 'http://localhost:3001';
const clavePublicable = entorno['AMPLIFY_BACKEND_PUBLISHABLE_KEY'] ?? 'hpk_v1.local';

function pedir(ruta: string, cuerpo?: object): Promise<Response> {
  return fetch(`${base}/rest/${ruta}`, {
    method: cuerpo ? 'POST' : 'GET',
    headers: { apikey: clavePublicable, 'Content-Type': 'application/json' },
    ...(cuerpo && { body: JSON.stringify(cuerpo) }),
  });
}

describe.skipIf(saltar)('V-1: Data API local como anon + función SECURITY INVOKER', () => {
  it('la función corre como anon, sin saltar la RLS, y fija el hash de la clave', async () => {
    const respuesta = await pedir('rpc/verificar_contexto_api', { p_clave: 'ovk_demo_ABCDEFGH_x' });
    expect(respuesta.status).toBe(200);
    expect(await respuesta.json()).toEqual({ rol: 'anon', salta_rls: false, hash_fijado: true });
  });

  it('el contexto no sobrevive al pedido: la siguiente llamada vuelve a fijarlo', async () => {
    const primera = await pedir('rpc/verificar_contexto_api', { p_clave: 'ovk_demo_AAAAAAAA_a' });
    const segunda = await pedir('rpc/verificar_contexto_api', { p_clave: 'ovk_demo_BBBBBBBB_b' });
    expect(await primera.json()).toMatchObject({ hash_fijado: true });
    expect(await segunda.json()).toMatchObject({ hash_fijado: true });
  });

  it('anon no lee tablas privadas (los privilegios y la RLS se aplican)', async () => {
    const respuesta = await pedir('auditoria');
    expect(respuesta.status).toBeGreaterThanOrEqual(400);
    expect(await respuesta.json()).toMatchObject({ code: '42501' });
  });
});

/**
 * T048: el adaptador contra el stack local, sin `db-js` ni `SET ROLE`. Siembra dos claves en dos
 * municipalidades de semilla y comprueba lo que decide la RLS de `anon` dentro de la base.
 */
const MUNI_DEMO = 'd0000000-0000-4000-8000-000000000001';
const MUNI_EJEMPLO = 'e0000000-0000-4000-8000-000000000001';
const aHex = (b: Uint8Array): string =>
  Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
const OBRA = {
  nombre: 'Obra de contrato V-1',
  descripcion: 'Prueba de contrato.',
  ejecutor: 'Constructora Demo S.A.',
  monto: { valor: 1000, moneda: 'PEN' },
  plazo: { inicio: '2026-01-15', fin: '2026-12-31' },
  avance_pct: 10,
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
  estado: 'activa',
};

describe.skipIf(saltar)('T048: RepositorioObrasApiAmplify contra el stack local', () => {
  const opciones = { urlBackend: base, clavePublicable };
  const claves = new RepositorioClavesApiAmplify(opciones);
  const obras = new RepositorioObrasApiAmplify(opciones);

  async function sembrar(municipalidadId: string) {
    const clave = generarClaveCliente('demo');
    const hash = aHex(await hashClave(clave));
    const fila = await claves.crear({
      municipalidadId,
      nombre: 'Contrato V-1',
      prefijo: clave.split('_')[2] ?? '',
      hashHex: hash,
      alcances: ['obras:escribir'],
      creadaPor: 'contrato-v1',
      creadaEn: new Date(),
    });
    return { clave, hash, fila };
  }

  it('creada, sin cambios, ajena y revocada', async () => {
    const cui = `DEMO-V1-${Date.now()}`;
    const a = await sembrar(MUNI_DEMO);
    const b = await sembrar(MUNI_EJEMPLO);
    const ctxA = { clave: a.clave, claveHash: a.hash, municipalidadId: MUNI_DEMO };
    const ctxB = { clave: b.clave, claveHash: b.hash, municipalidadId: MUNI_EJEMPLO };

    expect(await obras.guardar(ctxA, cui, OBRA, null)).toEqual({ resultado: 'creada', version: 1 });
    expect(await obras.guardar(ctxA, cui, OBRA, 1)).toEqual({
      resultado: 'sin_cambios',
      version: 1,
    });
    expect(await obras.guardar(ctxB, cui, OBRA, null)).toEqual({ resultado: 'ajena' });
    expect(
      await obras.guardar({ ...ctxA, municipalidadId: MUNI_EJEMPLO }, cui, OBRA, null),
    ).toEqual({ resultado: 'sin_permiso' });

    expect(await claves.revocar(MUNI_DEMO, a.fila.id, new Date())).toBe(true);
    expect(await obras.guardar(ctxA, cui, { ...OBRA, avance_pct: 20 }, null)).toEqual({
      resultado: 'sin_permiso',
    });
  });
});
