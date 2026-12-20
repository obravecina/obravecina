import { describe, expect, it } from 'vitest';
import { CODIGO, conCookie, crearEntorno } from './prueba-operacion.js';

/** FR-001; US1-2: el operador invitado configura su doble factor antes de ver `/operacion`. */

async function invitado() {
  const e = crearEntorno();
  await e.operadorActivo('op-1', 'uno@demo.example');
  const { cookie } = await e.entrar('uno@demo.example');
  const r = await e.app.request('/v1/operacion/operadores', {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie: cookie ?? '' },
    body: JSON.stringify({ correo: 'nuevo@demo.example', nombre: 'Nuevo' }),
  });
  const { id, enlacePrimerIngreso } = (await r.json()) as {
    id: string;
    enlacePrimerIngreso: string;
  };
  const clave = new URLSearchParams(enlacePrimerIngreso.split('#')[1]).get('clave') ?? '';
  return { ...e, id, clave };
}

describe('primer ingreso del operador (FR-001)', () => {
  it('completa contraseña, TOTP y códigos: pasa a activo con factor_confirmado_en', async () => {
    const e = await invitado();
    const paso1 = await e.entrar('nuevo@demo.example', e.clave, null);
    expect(paso1.r.status).toBe(202);
    expect(((await paso1.r.json()) as { paso: string; secreto: string }).paso).toBe('configurar');
    expect(paso1.cookie).toBeUndefined();
    expect((await e.operacion.operador(e.id))?.estado).toBe('invitado');

    const paso2 = await e.entrar('nuevo@demo.example', e.clave, CODIGO);
    expect(paso2.r.status).toBe(200);
    const cuerpo = (await paso2.r.json()) as { codigos: string[]; operadorId: string };
    expect(cuerpo.codigos).toHaveLength(2);
    expect(cuerpo.operadorId).toBe(e.id);
    expect(paso2.cookie).toBeDefined();
    const op = await e.operacion.operador(e.id);
    expect(op?.estado).toBe('activo');
    expect(op?.factorConfirmadoEn).toBeInstanceOf(Date);
    const aud = await e.operacion.paginaAuditoriaInstalacion(
      { accion: 'operador.activado' },
      null,
      10,
    );
    expect(aud.entradas).toHaveLength(1);
    expect((await e.app.request('/v1/operacion/sesion', conCookie(paso2.cookie))).status).toBe(200);
  });

  it('antes de configurar el factor, toda ruta de /v1/operacion responde 403', async () => {
    const e = await invitado();
    // Sesión de contraseña sin factor (lo que existe tras un login que no terminó).
    const abierta = await e.base.iniciarSesion('nuevo@demo.example', e.clave);
    if (abierta.tipo !== 'sesion') throw new Error('sin sesión');
    for (const [metodo, ruta] of [
      ['GET', '/v1/operacion/sesion'],
      ['GET', '/v1/operacion/operadores'],
      ['POST', '/v1/operacion/operadores'],
      ['DELETE', '/v1/operacion/operadores/op-1'],
    ] as const) {
      const r = await e.app.request(ruta, {
        method: metodo,
        ...conCookie(`ov_operacion=${Buffer.from(abierta.cookie).toString('base64url')}`),
      });
      expect(r.status, `${metodo} ${ruta}`).toBe(403);
    }
  });

  it('un código incorrecto no activa ni abre sesión', async () => {
    const e = await invitado();
    const r = await e.entrar('nuevo@demo.example', e.clave, '000000');
    expect(r.r.status).toBe(401);
    expect(r.cookie).toBeUndefined();
    expect((await e.operacion.operador(e.id))?.estado).toBe('invitado');
  });

  it('el enlace de primer ingreso vence a las 24 horas', async () => {
    const e = crearEntorno();
    await e.operadorActivo('op-1', 'uno@demo.example');
    e.base.registrar({
      id: 'viejo',
      correo: 'viejo@demo.example',
      nombre: 'Viejo',
      contrasena: 'temporal-1',
    });
    await e.operacion.crearOperador({
      id: 'viejo',
      correo: 'viejo@demo.example',
      nombre: 'Viejo',
      invitadoPor: 'op-1',
      creadoEn: new Date('2026-12-14T14:59:00Z'),
    });
    const r = await e.entrar('viejo@demo.example', 'temporal-1', null);
    expect(r.r.status).toBe(401);
  });

  it('un operador de baja o una persona sin fila de operador no entra', async () => {
    const e = crearEntorno();
    await e.operadorActivo('op-1', 'uno@demo.example');
    e.base.registrar({
      id: 'fun-1',
      correo: 'fun@demo.example',
      nombre: 'F',
      contrasena: 'secreto-1',
      codigo: CODIGO,
    });
    const r = await e.entrar('fun@demo.example');
    expect(r.r.status).toBe(401);
    expect(r.cookie).toBeUndefined();
  });
});

describe('alta del doble factor: cabeceras y forma de las 202 (FR-013, 010)', () => {
  it('FR-013: la 202 de configurar lleva no-store, sin Set-Cookie y solo { paso, secreto }', async () => {
    const e = await invitado();
    const { r, set } = await e.entrar('nuevo@demo.example', e.clave, null);
    expect(r.status).toBe(202);
    expect(r.headers.get('cache-control')).toContain('no-store');
    expect(set).toBe('');
    const cuerpo = (await r.json()) as Record<string, unknown>;
    expect(Object.keys(cuerpo).sort()).toEqual(['paso', 'secreto']);
    expect(cuerpo['paso']).toBe('configurar');
  });

  it('FR-013: la 202 de código lleva no-store, sin Set-Cookie y solo { paso }', async () => {
    const e = crearEntorno();
    await e.operadorActivo('op-1', 'uno@demo.example');
    const { r, set } = await e.entrar('uno@demo.example', 'secreto-1', null);
    expect(r.status).toBe(202);
    expect(r.headers.get('cache-control')).toContain('no-store');
    expect(set).toBe('');
    expect(await r.json()).toEqual({ paso: 'codigo' });
  });
});
