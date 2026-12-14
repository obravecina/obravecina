import { describe, expect, it } from 'vitest';
import { crearApp } from './app.js';

describe('API', () => {
  it('responde en /salud', async () => {
    const res = await crearApp().request('/salud');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ estado: 'ok' });
  });

  it('envía cabeceras de seguridad', async () => {
    const res = await crearApp().request('/salud');
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
  });
});
