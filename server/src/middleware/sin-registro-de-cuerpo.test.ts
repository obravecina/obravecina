import { Hono } from 'hono';
import { describe, expect, it } from 'vitest';
import {
  conMensajeDeError,
  registrarPedidos,
  rutasQueRegistrarianElCuerpo,
  sinRegistroDeCuerpo,
  type EntradaRegistro,
  type VariablesRegistro,
} from './sin-registro-de-cuerpo.js';

/**
 * La ubicación del vecino se usa solo para validar el punto y se descarta: no llega a ningún
 * registro (001 FR-004, SC-006; research.md D-22). El registrador anota método, ruta sin
 * consulta, estado y duración. De un error, solo su tipo: el mensaje se abre a propósito por ruta,
 * y nunca en las rutas marcadas con `sinRegistroDeCuerpo()`.
 */

const UBICACION = { lat: -12.098765, lng: -77.031234, precision: 7.25 };
const VALORES = ['-12.098765', '-77.031234', '7.25', '12.098765', '77.031234'];

function app() {
  const entradas: EntradaRegistro[] = [];
  const a = new Hono<VariablesRegistro>();
  a.use(
    '*',
    registrarPedidos((entrada) => entradas.push(entrada)),
  );
  a.onError((_error, c) => c.json({ codigo: 'error_interno' }, 500));

  a.post('/v1/capturas', sinRegistroDeCuerpo(), async (c) => {
    const cuerpo = await c.req.json<typeof UBICACION>();
    return c.json({ recibido: cuerpo.lat < 0 });
  });
  a.post('/v1/capturas/falla', sinRegistroDeCuerpo(), async (c) => {
    const cuerpo = await c.req.json<typeof UBICACION>();
    throw new Error(`Fuera del radio en ${cuerpo.lat}, ${cuerpo.lng} (±${cuerpo.precision} m)`);
  });
  a.post('/v1/otra/falla', async () => {
    throw new Error('Fallo sin datos del vecino');
  });
  a.post('/v1/abierta/falla', conMensajeDeError(), async () => {
    throw new Error('Fallo sin datos del vecino');
  });
  a.post('/v1/capturas/abierta', sinRegistroDeCuerpo(), conMensajeDeError(), async (c) => {
    const cuerpo = await c.req.json<typeof UBICACION>();
    throw new Error(`Fuera del radio en ${cuerpo.lat}, ${cuerpo.lng}`);
  });
  return { a, entradas };
}

function pedir(a: Hono<VariablesRegistro>, ruta: string) {
  return a.request(ruta, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(UBICACION),
  });
}

function sinUbicacion(entradas: readonly EntradaRegistro[]) {
  const texto = JSON.stringify(entradas);
  for (const valor of VALORES) expect(texto).not.toContain(valor);
}

describe('Registro de pedidos sin el cuerpo de las rutas marcadas', () => {
  it('FR-004: anota método, ruta, estado y duración, sin la ubicación', async () => {
    const { a, entradas } = app();
    const res = await pedir(a, '/v1/capturas');
    expect(res.status).toBe(200);
    expect(entradas).toHaveLength(1);
    expect(entradas[0]).toMatchObject({ metodo: 'POST', ruta: '/v1/capturas', estado: 200 });
    expect(entradas[0]?.ms).toBeGreaterThanOrEqual(0);
    expect(Object.keys(entradas[0] ?? {}).sort()).toEqual(['estado', 'metodo', 'ms', 'ruta']);
    sinUbicacion(entradas);
  });

  it('FR-004: si la ruta marcada falla, el registro lleva el tipo del error, no su mensaje', async () => {
    const { a, entradas } = app();
    const res = await pedir(a, '/v1/capturas/falla');
    expect(res.status).toBe(500);
    expect(entradas).toEqual([
      expect.objectContaining({ ruta: '/v1/capturas/falla', estado: 500, error: 'Error' }),
    ]);
    sinUbicacion(entradas);
  });

  it('FR-004: la consulta de la URL nunca se anota, tampoco en rutas sin marca', async () => {
    const { a, entradas } = app();
    await a.request('/v1/puntos/K7MPQ2RX?lat=-12.098765&lng=-77.031234');
    expect(entradas[0]?.ruta).toBe('/v1/puntos/K7MPQ2RX');
    sinUbicacion(entradas);
  });

  it('FR-004: por defecto, ninguna ruta anota el mensaje de un error, solo su tipo', async () => {
    const { a, entradas } = app();
    await pedir(a, '/v1/otra/falla');
    expect(entradas[0]?.error).toBe('Error');
  });

  it('una ruta sin datos de vecinos puede abrir el mensaje a propósito', async () => {
    const { a, entradas } = app();
    await pedir(a, '/v1/abierta/falla');
    expect(entradas[0]?.error).toBe('Error: Fallo sin datos del vecino');
  });

  it('FR-004: una ruta marcada no se puede abrir, ni con conMensajeDeError()', async () => {
    const { a, entradas } = app();
    await pedir(a, '/v1/capturas/abierta');
    expect(entradas[0]?.error).toBe('Error');
    sinUbicacion(entradas);
  });

  it('si el registrador falla, el pedido igual responde', async () => {
    const a = new Hono<VariablesRegistro>();
    a.use(
      '*',
      registrarPedidos(() => {
        throw new Error('disco lleno');
      }),
    );
    a.get('/salud', (c) => c.text('ok'));
    const res = await a.request('/salud');
    expect(res.status).toBe(200);
  });
});

describe('rutasQueRegistrarianElCuerpo', () => {
  it('FR-004: detecta una ruta de capturas sin marca, o abierta', () => {
    const a = new Hono<VariablesRegistro>().basePath('/api');
    a.post('/v1/capturas', sinRegistroDeCuerpo(), (c) => c.text('ok'));
    a.post('/v1/capturas/olvidada', (c) => c.text('ok'));
    a.post('/v1/capturas/abierta', sinRegistroDeCuerpo(), conMensajeDeError(), (c) => c.text('ok'));
    a.get('/v1/puntos/:codigo', (c) => c.text('ok'));
    expect(rutasQueRegistrarianElCuerpo(a.routes, '/api/v1/capturas').sort()).toEqual([
      'POST /api/v1/capturas/abierta',
      'POST /api/v1/capturas/olvidada',
    ]);
  });

  it('acepta la marca puesta para todo el grupo con use()', () => {
    const a = new Hono<VariablesRegistro>().basePath('/api');
    a.use('/v1/capturas/*', sinRegistroDeCuerpo());
    a.use('/v1/capturas', sinRegistroDeCuerpo());
    a.post('/v1/capturas', (c) => c.text('ok'));
    a.post('/v1/capturas/:id/confirmar', (c) => c.text('ok'));
    expect(rutasQueRegistrarianElCuerpo(a.routes, '/api/v1/capturas')).toEqual([]);
  });
});
