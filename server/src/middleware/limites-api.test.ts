import { createHmac } from 'node:crypto';
import { Hono } from 'hono';
import { describe, expect, it } from 'vitest';
import { generarClaveCliente, hashClave, numeroVigente, prefijoClave } from '@obravecina/domain';
import {
  crearMemoriaWebhooks,
  crearOrigenPedidoLocal,
  ProveedorClavesEnMemoria,
  RelojFijo,
} from '@obravecina/adapters-local';
import type { ContadorLimites } from '@obravecina/ports';
import { exigirClave, claveOpcional, type VariablesClave } from './clave-cliente.js';
import { limitesApi } from './limites-api.js';
import { registrarPedidos } from './sin-registro-de-cuerpo.js';

/**
 * Límites de uso de la API (008 FR-007): por IP sin clave y por clave con ella. La IP no se
 * guarda ni se registra: el contador solo ve un HMAC con la clave rotativa `limite_api_dia`.
 */

const AHORA = new Date('2026-12-19T15:00:10Z'); // 10 s dentro del minuto
const MUNI = '00000000-0000-4000-8000-0000000000aa';
const IP = '203.0.113.7';
const SIN_CLAVE = numeroVigente('api.limite_sin_clave_por_min');
const CON_CLAVE = numeroVigente('api.limite_con_clave_por_min');

function montar(opciones: { limiteConClave?: (m: string) => number } = {}) {
  const reloj = new RelojFijo(AHORA);
  const memoria = crearMemoriaWebhooks({ reloj });
  const sujetos: string[] = [];
  const contador: ContadorLimites = {
    contar: (s, v) => {
      sujetos.push(s);
      return memoria.contadores.contar(s, v);
    },
  };
  const claves = new ProveedorClavesEnMemoria();
  const registros: unknown[] = [];
  const app = new Hono<{ Variables: VariablesClave }>().basePath('/api');
  app.use('*', registrarPedidos((e) => registros.push(e)) as never);
  const deps = { claves: memoria.claves, reloj };
  app.use(
    '/v1/*',
    claveOpcional(deps),
    limitesApi({
      contador,
      claves,
      reloj,
      origen: crearOrigenPedidoLocal(),
      ...opciones,
    }),
  );
  app.get('/v1/lectura', (c) => c.json({ ok: true }));
  app.put('/v1/obras/:cui', exigirClave(deps, 'obras:escribir'), (c) => c.json({ ok: true }));
  return {
    app,
    reloj,
    sujetos,
    registros,
    claves,
    async crearClave() {
      const clave = generarClaveCliente('demo');
      const fila = await memoria.claves.crear({
        municipalidadId: MUNI,
        nombre: 'Prueba',
        prefijo: prefijoClave(clave) as string,
        hashHex: Buffer.from(await hashClave(clave)).toString('hex'),
        alcances: ['obras:escribir'],
        creadaPor: 'f1',
        creadaEn: AHORA,
      });
      return { clave, id: fila.id };
    },
  };
}

const leer = (m: ReturnType<typeof montar>, ip = IP, extra: Record<string, string> = {}) =>
  m.app.request('/api/v1/lectura', { headers: { 'X-Forwarded-For': ip, ...extra } });

describe('límites de la API (FR-007)', () => {
  it('sin clave: encabezados RateLimit-Policy y RateLimit con lo que queda de la ventana', async () => {
    const m = montar();
    const res = await leer(m);
    expect(res.status).toBe(200);
    expect(res.headers.get('ratelimit-policy')).toBe(`"default";q=${SIN_CLAVE};w=60`);
    expect(res.headers.get('ratelimit')).toBe(`"default";r=${SIN_CLAVE - 1};t=50`);
    const otra = await leer(m);
    expect(otra.headers.get('ratelimit')).toBe(`"default";r=${SIN_CLAVE - 2};t=50`);
  });

  it('al superar el límite sin clave: 429 demasiados_pedidos con Retry-After hasta el fin de la ventana', async () => {
    const m = montar();
    for (let i = 0; i < SIN_CLAVE; i++) expect((await leer(m)).status).toBe(200);
    const res = await leer(m);
    expect(res.status).toBe(429);
    expect(res.headers.get('retry-after')).toBe('50');
    expect(res.headers.get('ratelimit')).toBe('"default";r=0;t=50');
    expect(res.headers.get('content-type')).toContain('application/problem+json');
    expect(await res.json()).toMatchObject({ status: 429, codigo: 'demasiados_pedidos' });
  });

  it('otra IP tiene su propia cuenta, y la ventana siguiente empieza de cero', async () => {
    const m = montar();
    for (let i = 0; i < SIN_CLAVE + 1; i++) await leer(m);
    expect((await leer(m)).status).toBe(429);
    expect((await leer(m, '198.51.100.9')).status).toBe(200);
    m.reloj.avanzar(50_000);
    expect((await leer(m)).status).toBe(200);
  });

  it('con clave: el sujeto es el id de la clave y el límite es el de la municipalidad', async () => {
    const m = montar({ limiteConClave: () => 3 });
    const { clave, id } = await m.crearClave();
    const h = { Authorization: `Bearer ${clave}`, 'X-Forwarded-For': IP };
    const primera = await m.app.request('/api/v1/lectura', { headers: h });
    expect(primera.headers.get('ratelimit-policy')).toBe('"default";q=3;w=60');
    expect(m.sujetos).toEqual([id.replaceAll('-', '')]);
    await m.app.request('/api/v1/lectura', { headers: h });
    await m.app.request('/api/v1/lectura', { headers: h });
    const cuarta = await m.app.request('/api/v1/lectura', { headers: h });
    expect(cuarta.status).toBe(429);
    // La IP sin clave no se ve afectada.
    expect((await leer(m)).status).toBe(200);
  });

  it('el límite con clave por defecto es api.limite_con_clave_por_min', async () => {
    const m = montar();
    const { clave } = await m.crearClave();
    const res = await m.app.request('/api/v1/lectura', {
      headers: { Authorization: `Bearer ${clave}` },
    });
    expect(res.headers.get('ratelimit-policy')).toBe(`"default";q=${CON_CLAVE};w=60`);
  });

  it('la IP no se guarda ni se registra: el sujeto es un HMAC con la clave limite_api_dia', async () => {
    const m = montar();
    await leer(m);
    await leer(m, '2001:db8::1');
    const clave = await m.claves.claveDelPeriodo('limite_api_dia', '2026-12-19', new Date());
    const esperado = createHmac('sha256', clave).update(IP).digest('hex');
    expect(m.sujetos[0]).toBe(esperado);
    for (const s of m.sujetos) {
      expect(s).toMatch(/^[0-9a-f]{64}$/);
      expect(s).not.toContain('203');
    }
    expect(JSON.stringify(m.registros)).not.toContain(IP);
    expect(JSON.stringify(m.registros)).not.toContain('2001:db8');
  });

  it('el mismo día usa la misma clave, así que la misma IP cae en el mismo sujeto', async () => {
    const m = montar();
    await leer(m);
    await leer(m);
    expect(m.sujetos[0]).toBe(m.sujetos[1]);
  });
});
