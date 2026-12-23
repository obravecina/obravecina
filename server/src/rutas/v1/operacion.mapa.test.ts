import { expect, it } from 'vitest';
import { conCookie, crearEntorno, CODIGO } from './prueba-operacion.js';

const base = '/v1/operacion/municipalidades';
const datos = { pmtilesUrl: '/mapas/z-1.pmtiles', bbox: [0, 0, 2, 2], bytes: 123 };

async function entorno() {
  const e = crearEntorno();
  await e.operadorActivo('op', 'op@demo.example');
  const { cookie } = await e.entrar('op@demo.example');
  const enviar = (ruta: string, method: string, datos?: unknown) =>
    e.app.request(ruta, {
      method,
      ...conCookie(cookie, { 'content-type': 'application/json' }),
      ...(datos !== undefined && { body: JSON.stringify(datos) }),
    });
  const { id } = (await (
    await enviar(base, 'POST', { nombre: 'Distrito de prueba', pais: 'pe', demostracion: false })
  ).json()) as { id: string };
  return { ...e, enviar, id, ruta: base + '/' + id + '/mapa' };
}

it('FR-006 exige operador incluso con una sesión municipal válida', async () => {
  const { app, base: identidad, ruta, enviar } = await entorno();
  const cuenta = {
    id: 'municipal',
    correo: 'municipal@demo.example',
    nombre: 'Prueba',
    contrasena: crypto.randomUUID(),
    codigo: CODIGO,
  };
  identidad.registrar(cuenta);
  const sesion = await identidad.iniciarSesion(cuenta.correo, cuenta.contrasena, CODIGO);
  if (sesion.tipo !== 'sesion') throw new Error('Falta sesión');
  for (const method of ['GET', 'PUT', 'DELETE']) {
    expect((await app.request(ruta, { method })).status).toBe(401);
    expect(
      (
        await app.request(ruta, {
          method,
          ...conCookie('ov_operacion=' + Buffer.from(sesion.cookie).toString('base64url')),
        })
      ).status,
    ).toBe(403);
    for (const id of ['invalido', crypto.randomUUID()])
      expect(
        (await enviar(base + '/' + id + '/mapa', method, method === 'PUT' ? datos : undefined))
          .status,
      ).toBe(404);
  }
});

it('FR-007 SC-003 responde 422 con el campo inválido sin escribir', async () => {
  const { ruta, enviar } = await entorno();
  for (const [campo, valores] of Object.entries({
    pmtilesUrl: [
      'https://h/x.pmtiles',
      '//h/x.pmtiles',
      '/mapas/../x.pmtiles',
      '/mapas/A.pmtiles',
      '/otra/x.pmtiles',
      '/mapas/x.pmtiles?v=1',
      '/mapas/x.pmtiles#x',
      '/mapas/x/y.pmtiles',
      '/mapas/-x.pmtiles',
      '/mapas/' + 'a'.repeat(64) + '.pmtiles',
    ],
    bbox: [[0, 0, 1], [0, 2, 1, 1], [0, 0, 1, 91], null],
    bytes: [0, -1, '1', 1.5],
    version: [1],
  })) {
    for (const valor of valores) {
      const r = await enviar(ruta, 'PUT', { ...datos, [campo]: valor });
      expect(r.status).toBe(422);
      expect(await r.json()).toMatchObject({ errors: [{ puntero: '/' + campo }] });
    }
  }
  expect(await (await enviar(ruta, 'GET')).json()).toEqual({
    mapa: null,
    version: 0,
    bboxSugerido: null,
  });
});

it('FR-006 FR-009 calcula el sugerido y registra ambos cambios en las dos auditorías', async () => {
  const { operacion, id, enviar, ruta } = await entorno();
  await operacion.siembra.obraConArea(id, 'activa', {
    type: 'Polygon',
    coordinates: [
      [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 0],
      ],
    ],
  });
  const r = await enviar(ruta, 'PUT', datos);
  expect(r.status).toBe(200);
  expect(await r.json()).toEqual({ ...datos, version: 1 });
  const actual = await enviar(ruta, 'GET');
  expect(actual.headers.get('cache-control')).toContain('no-store');
  expect(await actual.json()).toEqual({
    mapa: datos,
    version: 1,
    bboxSugerido: expect.arrayContaining([expect.closeTo(-0.009, 3), expect.closeTo(1.009, 3)]),
  });
  expect((await enviar(ruta, 'DELETE')).status).toBe(204);
  expect(await (await enviar(ruta, 'GET')).json()).toMatchObject({ mapa: null, version: 2 });
  const propia = await operacion.auditoriaMunicipalPropia('op', id);
  for (const accion of [
    'municipalidad.mapa_vinculado',
    'municipalidad.mapa_desvinculado',
  ] as const) {
    expect(propia.filter((a) => a.accion === accion)).toHaveLength(1);
    expect(
      (await operacion.paginaAuditoriaInstalacion({ accion, municipalidadId: id }, null, 10))
        .entradas,
    ).toHaveLength(1);
  }
});
