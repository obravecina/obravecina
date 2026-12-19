import { describe, expect, it } from 'vitest';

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
