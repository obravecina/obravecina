import { createHmac, randomInt, randomUUID } from 'node:crypto';
import { expect, it, vi } from 'vitest';
import { crearIdentidadBetterAuth, IdentidadEnMemoria } from '@obravecina/adapters-local';
import type { ActividadPanel, PerfilPanel } from '@obravecina/ports';
import { crearApp } from '../../app.js';
import { AHORA, MUNICIPALIDAD_ID } from './prueba-apoyo.js';

const ruta = '/api/v1/panel/sesion';
const correo = 'invitada@example.test';
const contrasena = randomUUID();
const codigo = String(randomInt(100000, 1000000));
const minuto = 60000;

function perfil(id: string): PerfilPanel {
  return {
    id,
    nombre: 'Ana',
    municipalidadId: MUNICIPALIDAD_ID,
    rol: 'administracion',
    estado: 'activo',
    cuentaDemo: false,
    municipioDemo: false,
    funcionarioPrueba: false,
    maxHoras: 12,
    inactividadMin: 30,
    conservacionAnios: 5,
  };
}

function preparar() {
  let tiempo = AHORA.getTime();
  const ahora = () => new Date(tiempo);
  const identidad = new IdentidadEnMemoria({ ahora, duracionSesionSegundos: 43200 });
  identidad.registrar({ id: 'a', correo, nombre: 'Ana', contrasena, codigo });
  const perfiles = new Map(['a', 'b'].map((id) => [id, perfil(id)]));
  const actividad = new Map<string, ActividadPanel>();
  const auditar = vi.fn<(entrada: unknown) => Promise<void>>().mockResolvedValue(undefined);
  const registros: unknown[] = [];
  const datos = {
    perfil: async (id: string) => perfiles.get(id) ?? null,
    actividad: async (id: string) => actividad.get(id) ?? null,
    registrar: async (id: string, valor: ActividadPanel) => {
      actividad.set(id, valor);
    },
    activar: async (id: string) => {
      perfiles.set(id, perfil(id));
    },
    auditar,
    reiniciarDemostracion: async () => 0,
    obras: async () => [],
    obra: async () => null,
    colaFotos: async () => [],
    capturaParaModerar: async () => null,
    aprobarCaptura: async () => false,
    rechazarCaptura: async () => false,
    retirarCaptura: async () => false,
    comentariosPendientes: async () => [],
    comentarioParaModerar: async () => null,
    decidirComentario: async () => false,
    grupoParaDecidir: async () => null,
    decidirGrupo: async () => false,
    anonimizarAuditoria: async () => 0,
    respuestas: async () => [],
    respuesta: async () => null,
    crearRespuesta: async () => {
      throw new Error('no usado');
    },
    actualizarRespuesta: async () => false,
    publicarRespuesta: async () => false,
    retirarRespuesta: async () => false,
    comentariosAprobados: async () => [],
    capturasAprobadas: async () => [],
    publicarEnIngles: async () => false,
    fijarPublicarEnIngles: async () => {},
    auditoria: async () => [],
    funcionarios: async () => [],
    crearFuncionario: async () => {
      throw new Error('no usado');
    },
    cambiarRol: async () => false,
    darDeBajaFuncionario: async () => false,
  };
  const app = crearApp({
    panel: { identidad, reloj: { ahora }, datos },
    registrador: (e) => registros.push(e),
  });
  const entrar = (campos: object = { codigo }) =>
    post(app, ruta, { correo, contrasena, ...campos });
  return {
    app,
    identidad,
    entrar,
    datos,
    actividad,
    perfiles,
    registros,
    avanzar: (min: number) => {
      tiempo += min * minuto;
    },
  };
}

function post(app: ReturnType<typeof crearApp>, url: string, body: unknown, cookie = '') {
  return app.request(url, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      cookie,
      'x-forwarded-for': '192.0.2.31',
      'user-agent': 'navegador-prueba',
    },
    body: JSON.stringify(body),
  });
}

function cookieDe(r: Response) {
  expect(r.status).toBe(200);
  const linea = r.headers.get('set-cookie') ?? '';
  expect(linea).toMatch(/HttpOnly/i);
  expect(linea).toMatch(/SameSite=Strict/i);
  return linea.split(';')[0] ?? '';
}

it('FR-001 FR-003 SC-002: sin contraseña válida ni TOTP no hay credencial ni datos', async () => {
  const { entrar, app, actividad, perfiles } = preparar();
  expect((await app.request(ruta)).status).toBe(401);
  for (const [campos, estado] of [
    [{}, 202],
    [{ contrasena: randomUUID() }, 401],
    [{ codigo: '000000' }, 401],
    [{ codigo: '12345' }, 401],
  ] as const) {
    const r = await entrar(campos);
    expect(r.status).toBe(estado);
    expect(r.headers.has('set-cookie')).toBe(false);
    expect(await r.text()).not.toMatch(/funcionarioId|municipalidadId|rol|cookie/);
  }
  perfiles.clear();
  expect((await entrar()).status).toBe(401);
  expect(actividad.size).toBe(0);
});

it('FR-004 FR-034 SC-010: el uso no mueve el inicio ni alarga las 12 h, cerrar revoca', async () => {
  const { entrar, app, avanzar, actividad, identidad } = preparar();
  const r = await entrar();
  const headers = { cookie: cookieDe(r) };
  const venceEn = new Date(AHORA.getTime() + 720 * minuto).toISOString();
  expect(await r.json()).toEqual({
    funcionarioId: 'a',
    municipalidadId: MUNICIPALIDAD_ID,
    rol: 'administracion',
    demostracion: false,
    funcionarioPrueba: false,
    venceEn,
    inactivaEn: new Date(AHORA.getTime() + 30 * minuto).toISOString(),
  });
  for (let i = 1; i <= 36; i++) {
    avanzar(20);
    const res = await app.request(ruta, { headers });
    if (i === 36) expect(res.status).toBe(401);
    else {
      expect(await res.json()).toMatchObject({ venceEn });
      expect(res.headers.has('set-cookie')).toBe(false);
    }
  }
  expect(actividad.get('a')).toEqual({
    inicio: AHORA,
    ultimoUso: new Date(AHORA.getTime() + 700 * minuto),
  });
  const nueva = { cookie: cookieDe(await entrar()) };
  expect((await app.request(ruta, { headers: nueva, method: 'DELETE' })).status).toBe(204);
  expect((await app.request(ruta, { headers: nueva })).status).toBe(401);
  expect(identidad.sesionesGuardadas()).toBe(0);
});

it('FR-004 FR-034: rigen el tope y la inactividad vigentes de su municipalidad', async () => {
  const { entrar, app, avanzar, perfiles } = preparar();
  const headers = { cookie: cookieDe(await entrar()) };
  perfiles.set('a', { ...perfil('a'), maxHoras: 1 });
  for (let i = 0; i < 3; i++) {
    avanzar(20);
    expect((await app.request(ruta, { headers })).status).toBe(i < 2 ? 200 : 401);
  }
  const otra = { cookie: cookieDe(await entrar()) };
  perfiles.set('a', { ...perfil('a'), inactividadMin: 5 });
  avanzar(5);
  expect((await app.request(ruta, { headers: otra })).status).toBe(401);
});

it('FR-023 FR-035: solo otra administración de la misma municipalidad reinicia y queda auditado', async () => {
  const { entrar, app, datos, identidad, perfiles, registros } = preparar();
  const reinicio = vi.spyOn(identidad, 'reiniciarSegundoFactor');
  const cookie = cookieDe(await entrar());
  const pedir = (id: string) =>
    post(app, '/api/v1/panel/funcionarios/' + id + '/reiniciar-segundo-factor', {}, cookie);
  expect((await pedir('a')).status).toBe(403);
  perfiles.set('b', { ...perfil('b'), municipalidadId: randomUUID() });
  expect((await pedir('b')).status).toBe(404);
  perfiles.set('b', perfil('b'));
  perfiles.set('a', { ...perfil('a'), rol: 'lectura' });
  expect((await pedir('b')).status).toBe(403);
  expect(reinicio).not.toHaveBeenCalled();
  expect(datos.auditar).not.toHaveBeenCalled();
  perfiles.set('a', perfil('a'));
  expect((await pedir('b')).status).toBe(204);
  expect(reinicio).toHaveBeenCalledWith('b');
  expect(datos.auditar).toHaveBeenCalledWith(
    expect.objectContaining({
      persona_id: 'a',
      elemento_id: 'b',
      municipalidad_id: MUNICIPALIDAD_ID,
      accion: 'segundo_factor.reiniciado',
    }),
  );
  expect(JSON.stringify([datos.auditar.mock.calls, registros])).not.toMatch(
    /192\.0\.2\.31|navegador-prueba|userAgent|ipAddress/,
  );
});

// Aplicación autenticadora de prueba independiente del adaptador.
function totp(secreto: string) {
  const bits = [...secreto.replace(/=+$/, '')]
    .map((c) => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(c).toString(2).padStart(5, '0'))
    .join('');
  const clave = Buffer.from((bits.match(/.{8}/g) ?? []).map((b) => parseInt(b, 2)));
  const paso = Buffer.alloc(8);
  paso.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000)));
  const mac = createHmac('sha1', clave).update(paso).digest();
  return String((mac.readUInt32BE(mac.readUInt8(19) & 15) & 0x7fffffff) % 1000000).padStart(6, '0');
}

it(
  'FR-001 FR-002 FR-003 FR-022: alta obligatoria con TOTP real, recuperación visible una vez y de un uso',
  { timeout: 60000 },
  async () => {
    const { datos, perfiles } = preparar();
    const identidad = crearIdentidadBetterAuth({
      secreto: randomUUID(),
      duracionSesionSegundos: 43200,
    });
    const { id } = await identidad.crearCuenta({ correo, contrasena, nombre: 'Ana' });
    perfiles.set(id, { ...perfil(id), estado: 'invitado' });
    const app = crearApp({ panel: { identidad, datos, reloj: { ahora: () => new Date() } } });
    const iniciar = (campos: object) => post(app, ruta, { correo, contrasena, ...campos });
    const alta = await iniciar({});
    expect(alta.status).toBe(202);
    expect(alta.headers.get('cache-control')).toContain('no-store');
    expect(alta.headers.has('set-cookie')).toBe(false);
    const info = (await alta.json()) as { secreto: string };
    expect(info).toEqual({ paso: 'configurar', secreto: expect.any(String) });
    expect((await app.request(ruta)).status).toBe(401);
    const r = await iniciar({ codigo: totp(info.secreto) });
    const cookie = cookieDe(r);
    const { codigos } = (await r.json()) as { codigos: string[] };
    expect(codigos.length).toBeGreaterThan(0);
    expect(perfiles.get(id)?.estado).toBe('activo');
    const sesion = await app.request(ruta, { headers: { cookie } });
    expect(sesion.status).toBe(200);
    expect(await sesion.text()).not.toMatch(/codigos|secreto/);
    expect(await (await iniciar({})).json()).toEqual({ paso: 'codigo' });
    const siguiente = await iniciar({ codigo: totp(info.secreto) });
    expect(siguiente.status).toBe(200);
    expect(await siguiente.json()).not.toHaveProperty('codigos');
    const recuperacion = { recuperacion: codigos[0] };
    const recuperada = await iniciar(recuperacion);
    expect(recuperada.status).toBe(200);
    expect(await recuperada.json()).not.toHaveProperty('codigos');
    expect((await iniciar(recuperacion)).status).toBe(401);
    await identidad.cerrar();
  },
);

it('FR-013 (010): la 202 con paso codigo lleva no-store, sin Set-Cookie y solo { paso }', async () => {
  const { entrar } = preparar();
  const r = await entrar({});
  expect(r.status).toBe(202);
  expect(r.headers.get('cache-control')).toContain('no-store');
  expect(r.headers.has('set-cookie')).toBe(false);
  expect(await r.json()).toEqual({ paso: 'codigo' });
});

it('FR-035 SC-010: el cron purga por inactividad aunque nadie vuelva al panel', async () => {
  const { tareaSesionesVencidas } = await import('../cron.js');
  const { identidad, datos, entrar } = preparar();
  cookieDe(await entrar());
  const tarea = tareaSesionesVencidas(identidad, datos);
  expect(await tarea.correr(new Date(AHORA.getTime() + 29 * minuto))).toBe(0);
  expect(await tarea.correr(new Date(AHORA.getTime() + 30 * minuto))).toBe(1);
  expect(identidad.sesionesGuardadas()).toBe(0);
});
