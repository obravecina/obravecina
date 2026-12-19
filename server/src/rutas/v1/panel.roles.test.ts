import { randomInt, randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { IdentidadEnMemoria, RelojFijo } from '@obravecina/adapters-local';
import type {
  ActividadPanel,
  ComentarioParaModerar,
  EntradaAuditoriaNueva,
  FuncionarioPanel,
  PerfilPanel,
  RepositorioPanel,
} from '@obravecina/ports';
import { crearApp } from '../../app.js';
import { AHORA, MUNICIPALIDAD_ID, PUNTO } from './prueba-apoyo.js';
import { OBRA_ID as OBRA_CASOS, prepararCasos } from './prueba-panel-casos.js';

/**
 * T038 (US7): invitación, baja y cambio de rol leídos en cada acción (FR-002, FR-016, FR-017,
 * FR-018, FR-025, SC-001, SC-006).
 */

const MUNI_B = '00000000-0000-4000-8000-000000000002';
const OP_1 = '00000000-0000-4000-8000-000000000701';
const OP_2 = '00000000-0000-4000-8000-000000000702';

function hacerPerfil(
  id: string,
  rol: PerfilPanel['rol'],
  extra?: Partial<PerfilPanel>,
): PerfilPanel {
  return {
    id,
    nombre: `Persona ${id}`,
    municipalidadId: MUNICIPALIDAD_ID,
    rol,
    estado: 'activo',
    cuentaDemo: false,
    municipioDemo: false,
    funcionarioPrueba: false,
    maxHoras: 12,
    inactividadMin: 30,
    conservacionAnios: 5,
    ...extra,
  };
}

function preparar(opts?: { demo?: boolean }) {
  const reloj = new RelojFijo(AHORA);
  const ahora = () => reloj.ahora();
  const identidad = new IdentidadEnMemoria({ ahora, duracionSesionSegundos: 43_200 });
  const perfiles = new Map<string, PerfilPanel>([
    ['admin', hacerPerfil('admin', 'administracion', { municipioDemo: opts?.demo ?? false })],
    ['mod', hacerPerfil('mod', 'moderacion', { municipioDemo: opts?.demo ?? false })],
    ['lect', hacerPerfil('lect', 'lectura', { municipioDemo: opts?.demo ?? false })],
    [
      'demo',
      hacerPerfil('demo', 'moderacion', {
        municipioDemo: true,
        cuentaDemo: true,
      }),
    ],
    [
      'prueba',
      hacerPerfil('prueba', 'moderacion', {
        municipioDemo: true,
        funcionarioPrueba: true,
      }),
    ],
    ['admin-b', hacerPerfil('admin-b', 'administracion', { municipalidadId: MUNI_B })],
  ]);

  const listaFuncionarios = new Map<string, FuncionarioPanel>();
  const contrasena = randomUUID();
  const codigos = new Map<string, string>();
  for (const [id, p] of perfiles) {
    listaFuncionarios.set(id, {
      id,
      correo: `${id}@example.test`,
      nombre: p.nombre,
      estado: p.estado,
      rol: p.rol,
      cuentaDemo: p.cuentaDemo,
      funcionarioPrueba: p.funcionarioPrueba,
      creadoEn: AHORA,
      asignadoEn: AHORA,
    });
    if (p.cuentaDemo) {
      identidad.registrar({
        id,
        correo: `${id}@example.test`,
        nombre: p.nombre,
        contrasena: randomUUID(),
        demostracion: true,
      });
    } else {
      const codigo = String(randomInt(100_000, 1_000_000));
      codigos.set(id, codigo);
      identidad.registrar({
        id,
        correo: `${id}@example.test`,
        nombre: p.nombre,
        contrasena,
        codigo,
      });
    }
  }

  const actividad = new Map<string, ActividadPanel>();
  const auditoria: EntradaAuditoriaNueva[] = [];
  const comentarios = new Map<string, ComentarioParaModerar>([
    [
      OP_1,
      {
        id: OP_1,
        obraId: PUNTO.obraId,
        municipalidadId: MUNICIPALIDAD_ID,
        estadoComentario: 'pendiente',
      },
    ],
    [
      OP_2,
      {
        id: OP_2,
        obraId: PUNTO.obraId,
        municipalidadId: MUNICIPALIDAD_ID,
        estadoComentario: 'pendiente',
      },
    ],
  ]);

  const datos: RepositorioPanel = {
    perfil: async (id) => perfiles.get(id) ?? null,
    actividad: async (id) => actividad.get(id) ?? null,
    registrar: async (id, valor) => {
      actividad.set(id, valor);
    },
    activar: async () => {},
    auditar: async (e) => {
      auditoria.push(e);
    },
    reiniciarDemostracion: async () => 0,
    obras: async () => [],
    obra: async () => null,
    colaFotos: async () => [],
    capturaParaModerar: async () => null,
    aprobarCaptura: async () => false,
    rechazarCaptura: async () => false,
    retirarCaptura: async () => false,
    comentariosPendientes: async () => [],
    comentarioParaModerar: async (muni, id) => {
      const c = comentarios.get(id);
      return c && c.municipalidadId === muni ? c : null;
    },
    decidirComentario: async (_actor, id, decision) => {
      const c = comentarios.get(id);
      if (!c || c.estadoComentario !== 'pendiente') return false;
      comentarios.set(id, { ...c, estadoComentario: decision });
      return true;
    },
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
    funcionarios: async (muni) =>
      [...listaFuncionarios.values()].filter((f) => perfiles.get(f.id)?.municipalidadId === muni),
    crearFuncionario: async (nuevo) => {
      const fila: FuncionarioPanel = {
        id: nuevo.id,
        correo: nuevo.correo,
        nombre: nuevo.nombre,
        estado: 'invitado',
        rol: nuevo.rol,
        cuentaDemo: false,
        funcionarioPrueba: false,
        creadoEn: nuevo.asignadoEn,
        asignadoEn: nuevo.asignadoEn,
      };
      listaFuncionarios.set(nuevo.id, fila);
      perfiles.set(
        nuevo.id,
        hacerPerfil(nuevo.id, nuevo.rol, {
          municipalidadId: nuevo.municipalidadId,
          nombre: nuevo.nombre,
          estado: 'invitado',
        }),
      );
      return fila;
    },
    cambiarRol: async (muni, id, cambio) => {
      const p = perfiles.get(id);
      const f = listaFuncionarios.get(id);
      if (!p || !f || p.municipalidadId !== muni) return false;
      perfiles.set(id, { ...p, rol: cambio.rol });
      listaFuncionarios.set(id, { ...f, rol: cambio.rol, asignadoEn: cambio.asignadoEn });
      return true;
    },
    darDeBajaFuncionario: async (muni, id) => {
      const p = perfiles.get(id);
      const f = listaFuncionarios.get(id);
      if (!p || !f || p.municipalidadId !== muni) return false;
      perfiles.set(id, { ...p, estado: 'de_baja' });
      listaFuncionarios.set(id, { ...f, estado: 'de_baja' });
      return true;
    },
  };

  const app = crearApp({ panel: { identidad, reloj, datos } });

  async function cookieDe(id: string): Promise<string> {
    if (id === 'demo') {
      const r = await app.request('/api/v1/panel/sesion/demostracion', { method: 'POST' });
      expect(r.status).toBe(200);
      return (r.headers.get('set-cookie') ?? '').split(';')[0] ?? '';
    }
    const r = await app.request('/api/v1/panel/sesion', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ correo: `${id}@example.test`, contrasena, codigo: codigos.get(id) }),
    });
    expect(r.status).toBe(200);
    return (r.headers.get('set-cookie') ?? '').split(';')[0] ?? '';
  }

  return { app, perfiles, auditoria, cookieDe };
}

describe('T038 gestión de funcionarios y roles en vivo (FR-002, FR-017, FR-018, SC-006)', () => {
  it('FR-017 FR-018 SC-006: quitar el rol de moderación rechaza la siguiente moderación sin cerrar la sesión; administración sí modera y lectura no', async () => {
    const { app, auditoria, cookieDe } = preparar();
    const adminCookie = await cookieDe('admin');
    const modCookie = await cookieDe('mod');
    const lectCookie = await cookieDe('lect');

    // Lectura no puede moderar.
    const rLect = await app.request(`/api/v1/panel/comentarios/${OP_1}/decidir`, {
      method: 'POST',
      headers: { cookie: lectCookie, 'content-type': 'application/json' },
      body: JSON.stringify({ decision: 'aprobado' }),
    });
    expect(rLect.status).toBe(403);

    // Administración rebaja a `mod` -> `lectura`.
    const rCambio = await app.request('/api/v1/panel/funcionarios/mod/rol', {
      method: 'PATCH',
      headers: { cookie: adminCookie, 'content-type': 'application/json' },
      body: JSON.stringify({ rol: 'lectura' }),
    });
    expect(rCambio.status).toBe(200);
    expect(auditoria.at(-1)).toMatchObject({
      accion: 'rol.cambiado',
      elemento_tipo: 'rol',
      elemento_id: 'mod',
    });

    // La sesión de `mod` sigue abierta, pero su siguiente moderación recibe 403.
    const rMod = await app.request(`/api/v1/panel/comentarios/${OP_1}/decidir`, {
      method: 'POST',
      headers: { cookie: modCookie, 'content-type': 'application/json' },
      body: JSON.stringify({ decision: 'aprobado' }),
    });
    expect(rMod.status).toBe(403);

    const rSesion = await app.request('/api/v1/panel/sesion', { headers: { cookie: modCookie } });
    expect(rSesion.status).toBe(200);
    expect(((await rSesion.json()) as { rol: string }).rol).toBe('lectura');

    // Administración sí puede moderar.
    const rAdmin = await app.request(`/api/v1/panel/comentarios/${OP_2}/decidir`, {
      method: 'POST',
      headers: { cookie: adminCookie, 'content-type': 'application/json' },
      body: JSON.stringify({ decision: 'aprobado' }),
    });
    expect(rAdmin.status).toBe(200);
  });

  it('FR-002 FR-018: administración invita con rol válido, rechaza aprobador y rechaza duplicados', async () => {
    const { app, auditoria, cookieDe } = preparar();
    const adminCookie = await cookieDe('admin');

    const rInvalido = await app.request('/api/v1/panel/funcionarios', {
      method: 'POST',
      headers: { cookie: adminCookie, 'content-type': 'application/json' },
      body: JSON.stringify({ correo: 'nuevo@example.test', nombre: 'Nuevo', rol: 'aprobador' }),
    });
    expect(rInvalido.status).toBe(422);

    const rOk = await app.request('/api/v1/panel/funcionarios', {
      method: 'POST',
      headers: { cookie: adminCookie, 'content-type': 'application/json' },
      body: JSON.stringify({
        correo: 'Nueva@Example.test',
        nombre: 'Nueva Persona',
        rol: 'moderacion',
      }),
    });
    expect(rOk.status).toBe(201);
    const creada = (await rOk.json()) as {
      id: string;
      correo: string;
      estado: string;
      rol: string;
    };
    expect(creada).toMatchObject({
      correo: 'nueva@example.test',
      estado: 'invitado',
      rol: 'moderacion',
    });
    expect(auditoria.at(-1)).toMatchObject({
      accion: 'funcionario.invitado',
      elemento_tipo: 'funcionario',
      elemento_id: creada.id,
    });

    const rDup = await app.request('/api/v1/panel/funcionarios', {
      method: 'POST',
      headers: { cookie: adminCookie, 'content-type': 'application/json' },
      body: JSON.stringify({ correo: 'nueva@example.test', nombre: 'Otra', rol: 'lectura' }),
    });
    expect(rDup.status).toBe(409);

    const rLista = await app.request('/api/v1/panel/funcionarios', {
      headers: { cookie: adminCookie },
    });
    expect(rLista.status).toBe(200);
    const lista = (await rLista.json()) as { id: string }[];
    expect(lista.some((f) => f.id === 'admin-b')).toBe(false);
    expect(lista.some((f) => f.id === creada.id)).toBe(true);
  });

  it('FR-002 FR-016 FR-025 SC-001: dar de baja revoca la sesión; otra municipalidad responde 404; demo y roles no admin reciben 403', async () => {
    const { app, auditoria, cookieDe } = preparar({ demo: true });
    const adminCookie = await cookieDe('admin');
    const modCookie = await cookieDe('mod');
    const demoCookie = await cookieDe('demo');
    const pruebaCookie = await cookieDe('prueba');

    // Demo, prueba y mod no acceden a funcionarios.
    for (const cookie of [demoCookie, pruebaCookie, modCookie]) {
      expect(
        (await app.request('/api/v1/panel/funcionarios', { headers: { cookie } })).status,
      ).toBe(403);
      expect(
        (
          await app.request('/api/v1/panel/funcionarios/lect/rol', {
            method: 'PATCH',
            headers: { cookie, 'content-type': 'application/json' },
            body: JSON.stringify({ rol: 'moderacion' }),
          })
        ).status,
      ).toBe(403);
    }

    // No puede cambiarse el propio rol ni darse de baja.
    expect(
      (
        await app.request('/api/v1/panel/funcionarios/admin/rol', {
          method: 'PATCH',
          headers: { cookie: adminCookie, 'content-type': 'application/json' },
          body: JSON.stringify({ rol: 'lectura' }),
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await app.request('/api/v1/panel/funcionarios/admin/baja', {
          method: 'POST',
          headers: { cookie: adminCookie },
        })
      ).status,
    ).toBe(403);

    // Funcionario de otra municipalidad responde 404.
    expect(
      (
        await app.request('/api/v1/panel/funcionarios/admin-b/rol', {
          method: 'PATCH',
          headers: { cookie: adminCookie, 'content-type': 'application/json' },
          body: JSON.stringify({ rol: 'lectura' }),
        })
      ).status,
    ).toBe(404);

    // Dar de baja a `mod` cierra su acceso en la siguiente acción y se audita.
    const rBaja = await app.request('/api/v1/panel/funcionarios/mod/baja', {
      method: 'POST',
      headers: { cookie: adminCookie },
    });
    expect(rBaja.status).toBe(204);
    expect(auditoria.at(-1)).toMatchObject({
      accion: 'funcionario.baja',
      elemento_tipo: 'funcionario',
      elemento_id: 'mod',
    });
    expect(
      (await app.request('/api/v1/panel/sesion', { headers: { cookie: modCookie } })).status,
    ).toBe(401);
  });
});

describe('T053 casos en el panel por rol (006 FR-028, FR-027)', () => {
  it('FR-028: las rutas de casos exigen sesión con segundo factor', async () => {
    const t = prepararCasos();
    const sinSesion = await t.app.request(`/api/v1/panel/obras/${OBRA_CASOS}/casos`);
    expect(sinSesion.status).toBe(401);
  });

  it('FR-028: lectura ve solo la franja de totales; moderación y administración ven la cola completa', async () => {
    const t = prepararCasos();
    const cuantos = async (id: string) =>
      ((await (await t.leer(id, `/obras/${OBRA_CASOS}/casos`)).json()) as unknown[]).length;
    expect(await cuantos('lect')).toBe(1);
    expect(await cuantos('mod')).toBe(3);
    expect(await cuantos('admin')).toBe(3);
    expect((await t.leer('lect', `/obras/${OBRA_CASOS}/casos/totales`)).status).toBe(200);
  });

  it('FR-027: solo moderación y administración aprueban, archivan y piden borrador', async () => {
    const t = prepararCasos();
    for (const [ruta, cuerpo] of [
      [`/casos/${t.consulta.id}/borrador`, undefined],
      [`/casos/${t.consulta.id}/responder`, { texto: 'Hola' }],
      [`/casos/${t.consulta.id}/archivar`, { motivo: 'spam' }],
    ] as const) {
      expect((await t.enviar('lect', ruta, cuerpo)).status, ruta).toBe(403);
    }
    expect(
      (await t.enviar('admin', `/casos/${t.consulta.id}/archivar`, { motivo: 'spam' })).status,
    ).toBe(200);
  });
});
