import { describe, expect, it } from 'vitest';
import { AHORA, conCookie, crearEntorno } from './prueba-operacion.js';

/** FR-003, FR-006; US2-1 a US2-5: alta de municipalidades y de su primera administradora. */

async function conOperador() {
  const e = crearEntorno();
  await e.operadorActivo('op-1', 'uno@demo.example', 'Uno');
  const { cookie } = await e.entrar('uno@demo.example');
  const enviar = (ruta: string, metodo: string, cuerpo?: unknown) =>
    e.app.request(`/v1/operacion${ruta}`, {
      method: metodo,
      headers: {
        'content-type': 'application/json',
        ...(cookie && { cookie }),
      },
      ...(cuerpo !== undefined && { body: JSON.stringify(cuerpo) }),
    });
  return { ...e, cookie, enviar };
}

const NUEVA = { nombre: 'Municipalidad Demo Norte', pais: 'pe', demostracion: false };

describe('POST /municipalidades (FR-003, FR-006)', () => {
  it('201: hereda el país y queda en las dos auditorías', async () => {
    const { enviar, operacion } = await conOperador();
    const r = await enviar('/municipalidades', 'POST', NUEVA);
    expect(r.status).toBe(201);
    const m = (await r.json()) as Record<string, unknown>;
    expect(m).toMatchObject({ nombre: NUEVA.nombre, pais: 'pe', demostracion: false });
    expect(Object.keys(m).sort()).toEqual(['demostracion', 'id', 'nombre', 'pais']);
    const inst = await operacion.paginaAuditoriaInstalacion(
      { accion: 'municipalidad.creada' },
      null,
      10,
    );
    expect(inst.entradas).toHaveLength(1);
    const propia = await operacion.auditoriaMunicipalPropia('op-1', m.id as string);
    expect(propia.map((a) => a.accion)).toEqual(['municipalidad.creada']);
  });

  it('GET /municipalidades lista nombre, país y marca', async () => {
    const { enviar } = await conOperador();
    await enviar('/municipalidades', 'POST', NUEVA);
    const r = await enviar('/municipalidades', 'GET');
    expect(r.status).toBe(200);
    const lista = (await r.json()) as Record<string, unknown>[];
    expect(lista).toHaveLength(1);
    expect(Object.keys(lista[0] ?? {}).sort()).toEqual(['demostracion', 'id', 'nombre', 'pais']);
  });

  it('409 demostracion_existente con una segunda de demostración (US2-4)', async () => {
    const { enviar } = await conOperador();
    const primera = await enviar('/municipalidades', 'POST', { ...NUEVA, demostracion: true });
    expect(primera.status).toBe(201);
    const r = await enviar('/municipalidades', 'POST', {
      ...NUEVA,
      nombre: 'Otra demostración',
      demostracion: true,
    });
    expect(r.status).toBe(409);
    expect(((await r.json()) as { codigo: string }).codigo).toBe('demostracion_existente');
  });

  it('422 con un país que no existe', async () => {
    const { enviar, operacion } = await conOperador();
    const r = await enviar('/municipalidades', 'POST', { ...NUEVA, pais: 'zz' });
    expect(r.status).toBe(422);
    expect(((await r.json()) as { errors: { puntero: string }[] }).errors[0]?.puntero).toBe(
      '/pais',
    );
    expect(await operacion.listarMunicipalidades()).toHaveLength(0);
  });

  it.each([
    [{ ...NUEVA, nombre: 'ab' }],
    [{ ...NUEVA, pais: 'PER' }],
    [{ nombre: NUEVA.nombre, pais: 'pe' }],
    [{ ...NUEVA, extra: 1 }],
  ])('422 con un cuerpo inválido %j', async (cuerpo) => {
    const { enviar } = await conOperador();
    const r = await enviar('/municipalidades', 'POST', cuerpo);
    expect(r.status).toBe(422);
  });

  it('401 sin sesión', async () => {
    const { app } = await conOperador();
    const r = await app.request('/v1/operacion/municipalidades', conCookie(undefined));
    expect(r.status).toBe(401);
  });
});

describe('PATCH /municipalidades/{id} (US2-5)', () => {
  it('409 marca_demostracion_fija y audita municipalidad.marca_rechazada', async () => {
    const { enviar, operacion } = await conOperador();
    const m = (await (await enviar('/municipalidades', 'POST', NUEVA)).json()) as { id: string };
    const r = await enviar(`/municipalidades/${m.id}`, 'PATCH', { demostracion: true });
    expect(r.status).toBe(409);
    expect(((await r.json()) as { codigo: string }).codigo).toBe('marca_demostracion_fija');
    const inst = await operacion.paginaAuditoriaInstalacion(
      { accion: 'municipalidad.marca_rechazada' },
      null,
      10,
    );
    expect(inst.entradas).toHaveLength(1);
    expect(inst.entradas[0]?.municipalidadId).toBe(m.id);
    const mun = (await operacion.listarMunicipalidades())[0];
    expect(mun?.esDemostracion).toBe(false);
  });

  it('también rechaza un cuerpo sin la marca y una municipalidad que no existe da 404', async () => {
    const { enviar } = await conOperador();
    const m = (await (await enviar('/municipalidades', 'POST', NUEVA)).json()) as { id: string };
    expect((await enviar(`/municipalidades/${m.id}`, 'PATCH', {})).status).toBe(409);
    const nadie = await enviar('/municipalidades/d0000000-0000-4000-8000-0000000000ff', 'PATCH', {
      demostracion: true,
    });
    expect(nadie.status).toBe(404);
  });
});

describe('POST /municipalidades/{id}/administradoras (US2-2)', () => {
  const INVITACION = { correo: 'Admin@Demo.example', nombre: 'Ana Admin' };

  async function conMunicipalidad() {
    const e = await conOperador();
    const m = (await (await e.enviar('/municipalidades', 'POST', NUEVA)).json()) as { id: string };
    return { ...e, municipalidadId: m.id };
  }

  it('201 con rol administración, doble factor al entrar y dos auditorías', async () => {
    const { enviar, municipalidadId, operacion, base } = await conMunicipalidad();
    const r = await enviar(
      `/municipalidades/${municipalidadId}/administradoras`,
      'POST',
      INVITACION,
    );
    expect(r.status).toBe(201);
    const a = (await r.json()) as Record<string, unknown>;
    expect(a).toMatchObject({
      correo: 'admin@demo.example',
      nombre: 'Ana Admin',
      estado: 'invitado',
    });
    expect(Object.keys(a).sort()).toEqual(['correo', 'estado', 'id', 'nombre']);

    const ficha = await operacion.fichaMunicipalidad(municipalidadId);
    expect(ficha?.administradoras.map((x) => x.id)).toEqual([a.id]);
    // La cuenta no tiene segundo factor registrado: configurarlo es obligatorio al entrar.
    const entrada = await base.iniciarSesion('admin@demo.example', 'cualquiera', undefined);
    expect(entrada.tipo).toBe('rechazado');

    const inst = await operacion.paginaAuditoriaInstalacion(
      { accion: 'administradora.invitada' },
      null,
      10,
    );
    expect(inst.entradas).toHaveLength(1);
    expect(inst.entradas[0]?.municipalidadId).toBe(municipalidadId);
    const propia = await operacion.auditoriaMunicipalPropia('op-1', municipalidadId);
    expect(propia.map((x) => x.accion)).toContain('administradora.invitada');
    expect(JSON.stringify(inst.entradas)).not.toMatch(/clave|contrasena|secret/i);
  });

  it('409 ya_tiene_administradora si ya hay una activa', async () => {
    const { enviar, municipalidadId, operacion } = await conMunicipalidad();
    const primera = (await (
      await enviar(`/municipalidades/${municipalidadId}/administradoras`, 'POST', INVITACION)
    ).json()) as { id: string };
    await operacion.siembra.activarAdministradora(primera.id);
    const r = await enviar(`/municipalidades/${municipalidadId}/administradoras`, 'POST', {
      correo: 'otra@demo.example',
      nombre: 'Otra',
    });
    expect(r.status).toBe(409);
    expect(((await r.json()) as { codigo: string }).codigo).toBe('ya_tiene_administradora');
  });

  it('409 correo_de_operador si el correo es de un operador', async () => {
    const { enviar, municipalidadId, operacion } = await conMunicipalidad();
    const r = await enviar(`/municipalidades/${municipalidadId}/administradoras`, 'POST', {
      correo: 'UNO@demo.example',
      nombre: 'Uno otra vez',
    });
    expect(r.status).toBe(409);
    expect(((await r.json()) as { codigo: string }).codigo).toBe('correo_de_operador');
    expect((await operacion.fichaMunicipalidad(municipalidadId))?.administradoras).toHaveLength(0);
  });

  it('404 si la municipalidad no existe; 422 con un cuerpo inválido', async () => {
    const { enviar, municipalidadId } = await conMunicipalidad();
    const nadie = await enviar(
      '/municipalidades/d0000000-0000-4000-8000-0000000000ff/administradoras',
      'POST',
      INVITACION,
    );
    expect(nadie.status).toBe(404);
    for (const cuerpo of [
      { correo: 'no-es-correo', nombre: 'X' },
      { correo: 'a@b.pe', nombre: '' },
    ]) {
      const r = await enviar(`/municipalidades/${municipalidadId}/administradoras`, 'POST', cuerpo);
      expect(r.status).toBe(422);
    }
  });

  it('la hora de la auditoría sale del reloj del servidor', async () => {
    const { enviar, municipalidadId, operacion } = await conMunicipalidad();
    await enviar(`/municipalidades/${municipalidadId}/administradoras`, 'POST', INVITACION);
    const inst = await operacion.paginaAuditoriaInstalacion(
      { accion: 'administradora.invitada' },
      null,
      10,
    );
    expect(inst.entradas[0]?.creadaEn).toEqual(AHORA);
  });
});
