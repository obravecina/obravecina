import { randomUUID } from 'node:crypto';
import type { MemoryDB } from 'better-auth/adapters/memory';
import { expect, it } from 'vitest';
import { crearIdentidadBetterAuth } from './identidad.js';

it('FR-035 SC-010: cerrar y purgar borran la fila completa con IP y navegador, sin copia en auditoría', async () => {
  const memoria: MemoryDB = {
    user: [],
    account: [],
    session: [],
    twoFactor: [],
    verification: [],
    auditoria: [],
  };
  let tiempo = Date.now();
  const identidad = crearIdentidadBetterAuth({
    memoria,
    secreto: randomUUID(),
    duracionSesionSegundos: 604800,
    ahora: () => new Date(tiempo),
  });
  const correo = 'prueba@example.test';
  const contrasena = randomUUID();
  await identidad.crearCuenta({ correo, contrasena, nombre: 'Prueba' });
  const origen = { ip: '192.0.2.9', navegador: 'agente-de-prueba' };
  const abrir = async () => {
    const r = await identidad.iniciarSesion(correo, contrasena, undefined, origen);
    if (r.tipo !== 'sesion') throw new Error('Falta la sesión');
    expect(memoria['session']).toEqual([
      expect.objectContaining({ ipAddress: origen.ip, userAgent: origen.navegador }),
    ]);
    expect(r.sesion.venceEn.getTime() - r.sesion.inicio.getTime()).toBe(43200000);
    return { headers: new Headers({ cookie: r.cookie }), vence: r.sesion.venceEn };
  };
  const una = await abrir();
  await identidad.cerrarSesion(una.headers);
  expect(memoria['session']).toEqual([]);
  const otra = await abrir();
  tiempo = otra.vence.getTime() - 1;
  expect((await identidad.sesion(otra.headers))?.venceEn).toEqual(otra.vence);
  expect(await identidad.purgarSesionesVencidas(new Date(tiempo))).toBe(0);
  tiempo++;
  expect(await identidad.sesion(otra.headers)).toBeNull();
  expect(await identidad.purgarSesionesVencidas(new Date(tiempo))).toBe(1);
  expect(memoria['session']).toEqual([]);
  expect(JSON.stringify(memoria)).not.toMatch(/192\.0\.2\.9|agente-de-prueba/);
  await identidad.cerrar();
});
