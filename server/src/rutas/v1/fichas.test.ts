import { describe, expect, it } from 'vitest';
import type { ObraParaCaso } from '@obravecina/ports';
import { montar, OBRA_CUI, OBRA_SIN_FICHA_CUI } from './prueba-apoyo.js';

/** T043: ficha oficial de la obra con caché de la última versión leída (006 FR-004, M4). */

describe('GET /api/v1/obras/:cui/ficha', () => {
  it('FR-004: obra sin ficha responde null y obra desconocida 404', async () => {
    const m = montar();
    const sin = await m.app.request(`/api/v1/obras/${OBRA_SIN_FICHA_CUI}/ficha`);
    expect(sin.status).toBe(200);
    expect(await sin.json()).toBeNull();
    expect((await m.app.request('/api/v1/obras/9999999/ficha')).status).toBe(404);
  });

  it('FR-004: si la lectura falla devuelve la última ficha leída, con su fecha', async () => {
    const m = montar();
    const ok = await m.app.request(`/api/v1/obras/${OBRA_CUI}/ficha`);
    const antes = (await ok.json()) as { datosAl: string };
    expect(ok.headers.get('cache-control')).toContain('max-age');
    m.casos.obraParaCaso = (async (): Promise<ObraParaCaso | undefined> => {
      throw new Error('fuente caída');
    }) as typeof m.casos.obraParaCaso;
    const caida = await m.app.request(`/api/v1/obras/${OBRA_CUI}/ficha`);
    expect(caida.status).toBe(200);
    expect(((await caida.json()) as { datosAl: string }).datosAl).toBe(antes.datosAl);
  });

  it('FR-004: si falla y nunca se leyó, responde null', async () => {
    const m = montar();
    m.casos.obraParaCaso = (async () => {
      throw new Error('fuente caída');
    }) as typeof m.casos.obraParaCaso;
    const res = await m.app.request(`/api/v1/obras/${OBRA_CUI}/ficha`);
    expect(res.status).toBe(200);
    expect(await res.json()).toBeNull();
  });
});
