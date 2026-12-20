import { describe, expect, it } from 'vitest';
import { AHORA, conCookie, crearEntorno } from './prueba-operacion.js';

/** FR-023, FR-024, SC-008: sesión, avisos y operadores del panel de la instalación. */

async function conDos() {
  const e = crearEntorno();
  await e.operadorActivo('op-1', 'uno@demo.example', 'Uno');
  await e.operadorActivo('op-2', 'dos@demo.example', 'Dos');
  const { cookie } = await e.entrar('uno@demo.example');
  return { ...e, cookie };
}

function invitar(
  app: ReturnType<typeof crearEntorno>['app'],
  cookie: string | undefined,
  cuerpo: unknown,
) {
  return app.request('/v1/operacion/operadores', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(cookie && { cookie }) },
    body: JSON.stringify(cuerpo),
  });
}

describe('sesión y avisos (FR-023)', () => {
  it('la cookie del operador viaja solo a /api/v1/operacion', async () => {
    const e = crearEntorno();
    await e.operadorActivo('op-1', 'uno@demo.example');
    const { set, cookie } = await e.entrar('uno@demo.example');
    expect(cookie).toBeDefined();
    expect(set).toMatch(/Path=\/api\/v1\/operacion(;|$)/i);
    expect(set).toMatch(/HttpOnly/i);
    expect(set).toMatch(/SameSite=Strict/i);
  });

  it('GET /sesion devuelve los avisos pendientes y el invitado nuevo los genera', async () => {
    const { app, cookie, entrar } = await conDos();
    const r = await invitar(app, cookie, { correo: 'tres@demo.example', nombre: 'Tres' });
    expect(r.status).toBe(201);
    const otro = (await entrar('dos@demo.example')).cookie;
    const s = await app.request('/v1/operacion/sesion', conCookie(otro));
    expect(s.status).toBe(200);
    const cuerpo = (await s.json()) as {
      operadorId: string;
      nombre: string;
      avisos: { id: string; operadorNuevo: string }[];
    };
    expect(cuerpo.operadorId).toBe('op-2');
    expect(cuerpo.avisos).toHaveLength(1);
    expect(cuerpo.avisos[0]?.operadorNuevo).toBe('Tres');
  });

  it('POST /avisos/{id}/visto → 204 y el aviso deja de salir; uno ajeno → 404', async () => {
    const { app, cookie, entrar } = await conDos();
    await invitar(app, cookie, { correo: 'tres@demo.example', nombre: 'Tres' });
    const otro = (await entrar('dos@demo.example')).cookie;
    const { avisos } = (await (
      await app.request('/v1/operacion/sesion', conCookie(otro))
    ).json()) as { avisos: { id: string }[] };
    const id = avisos[0]?.id ?? '';
    const ajeno = await app.request(`/v1/operacion/avisos/${id}/visto`, {
      method: 'POST',
      ...conCookie(cookie),
    });
    expect(ajeno.status).toBe(404);
    const ok = await app.request(`/v1/operacion/avisos/${id}/visto`, {
      method: 'POST',
      ...conCookie(otro),
    });
    expect(ok.status).toBe(204);
    const despues = (await (await app.request('/v1/operacion/sesion', conCookie(otro))).json()) as {
      avisos: unknown[];
    };
    expect(despues.avisos).toHaveLength(0);
  });
});

describe('operadores (FR-023, FR-024)', () => {
  it('GET /operadores → 200 sin datos de acceso', async () => {
    const { app, cookie } = await conDos();
    const r = await app.request('/v1/operacion/operadores', conCookie(cookie));
    expect(r.status).toBe(200);
    const lista = (await r.json()) as Record<string, unknown>[];
    expect(lista).toHaveLength(2);
    expect(Object.keys(lista[0] ?? {}).sort()).toEqual(
      ['correo', 'estado', 'factorConfigurado', 'id', 'nombre'].sort(),
    );
  });

  it('POST /operadores → 201, entrega el enlace una vez y audita operador.invitado', async () => {
    const { app, cookie, operacion } = await conDos();
    const r = await invitar(app, cookie, { correo: 'Tres@Demo.example', nombre: 'Tres' });
    expect(r.status).toBe(201);
    const cuerpo = (await r.json()) as {
      estado: string;
      correo: string;
      enlacePrimerIngreso: string;
    };
    expect(cuerpo.estado).toBe('invitado');
    expect(cuerpo.correo).toBe('tres@demo.example');
    expect(cuerpo.enlacePrimerIngreso).toMatch(/^\/operacion\/entrar#/);
    const lista = await (await app.request('/v1/operacion/operadores', conCookie(cookie))).json();
    expect(JSON.stringify(lista)).not.toContain('enlacePrimerIngreso');
    const aud = await operacion.paginaAuditoriaInstalacion(
      { accion: 'operador.invitado' },
      null,
      10,
    );
    expect(aud.entradas).toHaveLength(1);
    expect(aud.entradas[0]?.operadorId).toBe('op-1');
    expect(JSON.stringify(aud.entradas)).not.toContain('clave=');
  });

  it('409 si el correo es de una funcionaria o ya es de un operador', async () => {
    const { app, cookie, operacion, estado } = await conDos();
    const m = await operacion.crearMunicipalidad(
      { nombre: 'Municipalidad demo', pais: 'pe', demostracion: false },
      { id: 'op-1', nombre: 'Uno' },
      AHORA,
    );
    if (m.tipo !== 'creada') throw new Error(m.tipo);
    await operacion.crearPrimeraAdministradora(m.municipalidad.id, {
      id: 'fun-1',
      correo: 'fun@demo.example',
      nombre: 'Funcionaria',
    });
    estado.idForzado = 'fun-1';
    const r = await invitar(app, cookie, { correo: 'fun@demo.example', nombre: 'Funcionaria' });
    expect(r.status).toBe(409);
    expect(((await r.json()) as { codigo: string }).codigo).toBe('es_funcionaria');
    estado.idForzado = undefined;
    const repetido = await invitar(app, cookie, { correo: 'dos@demo.example', nombre: 'Dos' });
    expect(repetido.status).toBe(409);
  });

  it.each([
    [{ correo: 'no-es-correo', nombre: 'X' }],
    [{ correo: 'a@demo.example', nombre: '' }],
    [{ correo: 'a@demo.example', nombre: 'x'.repeat(121) }],
    [{ correo: 'a@demo.example', nombre: 'X', extra: 1 }],
    [{ nombre: 'X' }],
  ])('422 con un cuerpo inválido %j', async (cuerpo) => {
    const { app, cookie } = await conDos();
    const r = await invitar(app, cookie, cuerpo);
    expect(r.status).toBe(422);
    expect(((await r.json()) as { errors: unknown[] }).errors.length).toBeGreaterThan(0);
  });

  it('DELETE /operadores/{id} → 204 y sus sesiones se cierran', async () => {
    const { app, cookie, entrar } = await conDos();
    const otro = (await entrar('dos@demo.example')).cookie;
    const r = await app.request('/v1/operacion/operadores/op-2', {
      method: 'DELETE',
      ...conCookie(cookie),
    });
    expect(r.status).toBe(204);
    expect((await app.request('/v1/operacion/sesion', conCookie(otro))).status).toBe(401);
  });

  it('DELETE del último activo → 409 ultimo_operador y audita operador.baja_rechazada', async () => {
    const e = crearEntorno();
    await e.operadorActivo('op-1', 'uno@demo.example');
    const { cookie } = await e.entrar('uno@demo.example');
    const r = await e.app.request('/v1/operacion/operadores/op-1', {
      method: 'DELETE',
      ...conCookie(cookie),
    });
    expect(r.status).toBe(409);
    expect(((await r.json()) as { codigo: string }).codigo).toBe('ultimo_operador');
    const aud = await e.operacion.paginaAuditoriaInstalacion(
      { accion: 'operador.baja_rechazada' },
      null,
      10,
    );
    expect(aud.entradas).toHaveLength(1);
    expect((await e.operacion.operador('op-1'))?.estado).toBe('activo');
  });

  it('DELETE de un operador que no existe → 404', async () => {
    const { app, cookie } = await conDos();
    const r = await app.request('/v1/operacion/operadores/nadie', {
      method: 'DELETE',
      ...conCookie(cookie),
    });
    expect(r.status).toBe(404);
  });
});
