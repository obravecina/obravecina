import { describe, expect, it } from 'vitest';
import { crearApp } from '../../app.js';
import openapi from '../../contrato/openapi.v1.json' with { type: 'json' };

/** 008 T099 (FR-001): el documento OpenAPI se publica sin sesión y con caché pública. */
describe('GET /api/v1/openapi.json (FR-001)', () => {
  it('devuelve el documento sin sesión, con Cache-Control público y sin cookies', async () => {
    const res = await crearApp().request('/api/v1/openapi.json');
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toMatch(/^application\/json/);
    expect(res.headers.get('cache-control')).toMatch(/^public, max-age=\d+/);
    expect(res.headers.get('set-cookie')).toBeNull();
    const cuerpo = (await res.json()) as typeof openapi;
    expect(cuerpo.openapi).toBe(openapi.openapi);
    expect(Object.keys(cuerpo.paths)).toEqual(Object.keys(openapi.paths));
  });

  it('solo admite lectura', async () => {
    const res = await crearApp().request('/api/v1/openapi.json', { method: 'POST' });
    expect(res.status).not.toBe(200);
  });
});
