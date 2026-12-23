import { expect, it, vi } from 'vitest';
import { montar, OBRA_CUI, OBRA_SIN_FICHA_CUI, AREA_OBRA } from './prueba-apoyo.js';

const ruta = (cui: string) => `/api/v1/obras/${cui}/area`;

it('FR-001 FR-002 FR-003 SC-001 SC-002 solo consulta el CUI y revalida el área pública', async () => {
  const { app, puntos } = montar();
  const leer = vi.spyOn(puntos, 'areaDeObra');
  const r = await app.request(ruta(OBRA_CUI) + '?dato=ignorar', {
    headers: { 'X-Dato': 'ignorar' },
  });
  expect(r.status).toBe(200);
  expect(leer).toHaveBeenCalledWith(OBRA_CUI);
  expect(await r.json()).toEqual({ cui: OBRA_CUI, area: AREA_OBRA });
  expect(r.headers.get('cache-control')).toBe('public, max-age=300');
  const tag = r.headers.get('etag') ?? '';
  expect(tag).toMatch(/^W\/"[a-f0-9]+"$/);
  const igual = await app.request(ruta(OBRA_CUI), { headers: { 'If-None-Match': tag } });
  expect(igual.status).toBe(304);
  expect(igual.headers.get('etag')).toBe(tag);
  expect(await igual.text()).toBe('');
  const sin = await app.request(ruta(OBRA_SIN_FICHA_CUI));
  expect(sin.status).toBe(200);
  expect(await sin.json()).toEqual({ cui: OBRA_SIN_FICHA_CUI, area: null });
  expect(sin.headers.get('etag')).not.toBe(tag);
});

it.each(['1111111', '2222222'])('FR-001 SC-002 obra inactiva o ausente %s', async (cui) => {
  const r = await montar().app.request(ruta(cui));
  expect(r.status).toBe(404);
  expect(await r.json()).toMatchObject({ codigo: 'obra_no_encontrada' });
});
