import { describe, expect, it, vi } from 'vitest';
import { AHORA, CODIGO, crearEntorno } from './prueba-operacion.js';

/** FR-004; US4-1 a US4-3: reinicio del doble factor de la única administradora activa. */

const MOTIVO = 'Perdió su teléfono; verificada por llamada al número institucional.';

async function conAdministradora(activas = 1) {
  const e = crearEntorno();
  await e.operadorActivo('op-1', 'uno@demo.example', 'Uno');
  const { cookie } = await e.entrar('uno@demo.example');
  const m = await e.operacion.crearMunicipalidad(
    { nombre: 'Municipalidad Demo Norte', pais: 'pe', demostracion: false },
    { id: 'op-1', nombre: 'Uno' },
    AHORA,
  );
  if (m.tipo !== 'creada') throw new Error(m.tipo);
  const municipalidadId = m.municipalidad.id;
  const ids = ['adm-1', 'adm-2'].slice(0, Math.max(activas, 1));
  for (const [i, id] of ids.entries()) {
    e.base.registrar({
      id,
      correo: `${id}@demo.example`,
      nombre: `Admin ${i + 1}`,
      contrasena: 'secreto-1',
      codigo: CODIGO,
    });
    // `crearPrimeraAdministradora` solo admite altas mientras no haya una activa: primero se dan
    // de alta todas y después se activan.
    await e.operacion.crearPrimeraAdministradora(municipalidadId, {
      id,
      correo: `${id}@demo.example`,
      nombre: `Admin ${i + 1}`,
    });
  }
  for (const id of ids) await e.operacion.siembra.activarAdministradora(id);
  const reiniciar = vi.fn(e.identidad.reiniciarSegundoFactor.bind(e.identidad));
  e.identidad.reiniciarSegundoFactor = reiniciar;
  const enviar = (fid: string, cuerpo: unknown) =>
    e.app.request(
      `/v1/operacion/municipalidades/${municipalidadId}/administradoras/${fid}/reinicio-factor`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...(cookie && { cookie }) },
        body: JSON.stringify(cuerpo),
      },
    );
  return { ...e, cookie, municipalidadId, reiniciar, enviar };
}

describe('reinicio del doble factor (FR-004)', () => {
  it('204 con una sola administradora: reinicia, cierra sesiones y audita en las dos', async () => {
    const { enviar, reiniciar, base, operacion, municipalidadId } = await conAdministradora();
    const abierta = await base.iniciarSesion('adm-1@demo.example', 'secreto-1', CODIGO);
    if (abierta.tipo !== 'sesion') throw new Error('sin sesión de prueba');
    const cabeceras = { get: () => abierta.cookie };
    expect(await base.sesion(cabeceras)).not.toBeNull();

    const r = await enviar('adm-1', { motivo: MOTIVO, canal: 'telefono_institucional' });
    expect(r.status).toBe(204);
    expect(await r.text()).toBe('');
    expect(reiniciar).toHaveBeenCalledExactlyOnceWith('adm-1');
    expect(await base.sesion(cabeceras)).toBeNull();

    const inst = await operacion.paginaAuditoriaInstalacion(
      { accion: 'administradora.factor_reiniciado' },
      null,
      10,
    );
    expect(inst.entradas).toHaveLength(1);
    expect(inst.entradas[0]).toMatchObject({
      operadorId: 'op-1',
      municipalidadId,
      objetivoId: 'adm-1',
      motivo: MOTIVO,
      canalVerificacion: 'telefono_institucional',
    });
    const propia = await operacion.auditoriaMunicipalPropia('op-1', municipalidadId);
    const entrada = propia.find((x) => x.accion === 'administradora.factor_reiniciado');
    expect(entrada).toMatchObject({ elementoId: 'adm-1', motivo: MOTIVO });
    expect(`${entrada?.notaInterna}`).toContain('telefono_institucional');
  });

  it('no envía ningún enlace: la respuesta y la auditoría no llevan clave ni enlace', async () => {
    const { enviar, operacion } = await conAdministradora();
    const r = await enviar('adm-1', { motivo: MOTIVO, canal: 'presencial' });
    expect(r.status).toBe(204);
    expect(r.headers.get('location')).toBeNull();
    const aud = await operacion.paginaAuditoriaInstalacion({}, null, 50);
    expect(JSON.stringify(aud.entradas)).not.toMatch(/enlace|clave|https?:/i);
  });

  it('409 otra_administradora con dos activas: no reinicia ni audita el reinicio', async () => {
    const { enviar, reiniciar, operacion } = await conAdministradora(2);
    const r = await enviar('adm-1', { motivo: MOTIVO, canal: 'oficio' });
    expect(r.status).toBe(409);
    expect(((await r.json()) as { codigo: string }).codigo).toBe('otra_administradora');
    expect(reiniciar).not.toHaveBeenCalled();
    const inst = await operacion.paginaAuditoriaInstalacion(
      { accion: 'administradora.factor_reiniciado' },
      null,
      10,
    );
    expect(inst.entradas).toHaveLength(0);
  });

  it.each([
    [{ canal: 'presencial' }],
    [{ motivo: 'corto', canal: 'presencial' }],
    [{ motivo: 'x'.repeat(281), canal: 'presencial' }],
    [{ motivo: MOTIVO }],
    [{ motivo: MOTIVO, canal: 'correo' }],
    [{ motivo: MOTIVO, canal: 'presencial', extra: 1 }],
  ])('422 con %j y no reinicia nada', async (cuerpo) => {
    const { enviar, reiniciar } = await conAdministradora();
    const r = await enviar('adm-1', cuerpo);
    expect(r.status).toBe(422);
    expect(((await r.json()) as { errors: unknown[] }).errors.length).toBeGreaterThan(0);
    expect(reiniciar).not.toHaveBeenCalled();
  });

  it('404 si la persona no es una administradora activa de esa municipalidad', async () => {
    const { enviar, reiniciar } = await conAdministradora();
    expect((await enviar('nadie', { motivo: MOTIVO, canal: 'oficio' })).status).toBe(404);
    expect(reiniciar).not.toHaveBeenCalled();
  });

  it('sin sesión de operador no hay reinicio', async () => {
    const { app, municipalidadId } = await conAdministradora();
    const r = await app.request(
      `/v1/operacion/municipalidades/${municipalidadId}/administradoras/adm-1/reinicio-factor`,
      { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' },
    );
    expect(r.status).toBe(401);
  });
});
