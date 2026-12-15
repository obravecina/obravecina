import { describe, expect, it } from 'vitest';
import { RegistroCronEnMemoria } from '@obravecina/adapters-local';
import { crearApp } from './app.js';

/** T024: API bajo /api, cabeceras de seguridad y errores RFC 9457 (001/research.md D-01 y D-02). */
const BACKEND = 'https://backend-de-prueba.example';

function app() {
  return crearApp({ urlBackend: BACKEND });
}

describe('API', () => {
  it('responde en /api/salud', async () => {
    const res = await app().request('/api/salud');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ estado: 'ok' });
  });

  it('no responde fuera de /api', async () => {
    const res = await app().request('/salud');
    expect(res.status).toBe(404);
  });

  it('envía las cabeceras de seguridad', async () => {
    const res = await app().request('/api/salud');
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('x-frame-options')).toBe('DENY');
    expect(res.headers.get('strict-transport-security')).toMatch(/max-age=\d+/);
    expect(res.headers.get('referrer-policy')).toBe('no-referrer');
  });

  it('la CSP permite el backend en connect-src y nada de terceros', async () => {
    const res = await app().request('/api/salud');
    const csp = res.headers.get('content-security-policy') ?? '';
    expect(csp).toContain("default-src 'self'");
    expect(csp).toMatch(new RegExp(`connect-src 'self' ${BACKEND.replaceAll('.', '\\.')}`));
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).not.toContain('*');
  });

  it('sin URL de backend, connect-src queda en self', async () => {
    const res = await crearApp().request('/api/salud');
    const csp = res.headers.get('content-security-policy') ?? '';
    expect(csp).toContain("connect-src 'self'");
  });

  it('una ruta que no existe responde un Problema (RFC 9457)', async () => {
    const res = await app().request('/api/no-existe');
    expect(res.status).toBe(404);
    expect(res.headers.get('content-type')).toContain('application/problem+json');
    const cuerpo = (await res.json()) as Record<string, unknown>;
    expect(cuerpo).toMatchObject({ status: 404, codigo: 'no_encontrado' });
    expect(typeof cuerpo.title).toBe('string');
  });

  it('un error interno responde un Problema sin detalles internos', async () => {
    const conError = app();
    // La app ya tiene basePath('/api'): la ruta se registra sin el prefijo.
    conError.get('/prueba-error', () => {
      throw new Error('detalle interno que no debe salir');
    });
    const res = await conError.request('/api/prueba-error');
    expect(res.status).toBe(500);
    expect(res.headers.get('content-type')).toContain('application/problem+json');
    const texto = await res.text();
    expect(texto).not.toContain('detalle interno');
    expect(JSON.parse(texto)).toMatchObject({ status: 500, codigo: 'error_interno' });
  });
});

describe('API con /api/cron montado (ADR 0009)', () => {
  it('sin cron en las opciones, /api/cron no existe', async () => {
    const res = await app().request('/api/cron', { method: 'POST' });
    expect(res.status).toBe(404);
  });

  it('con cron en las opciones, /api/cron pide el secreto', async () => {
    const a = crearApp({
      cron: {
        secreto: 'secreto-de-prueba',
        reloj: { ahora: () => new Date('2026-12-15T13:00:00Z') },
        registro: new RegistroCronEnMemoria(),
        tareas: [],
      },
    });
    expect((await a.request('/api/cron', { method: 'POST' })).status).toBe(401);
    const res = await a.request('/api/cron', {
      method: 'POST',
      headers: { 'X-Cron-Secret': 'secreto-de-prueba' },
    });
    expect(res.status).toBe(200);
  });
});
