import { randomInt, randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { IdentidadEnMemoria, RegistroCronEnMemoria, RelojFijo } from '@obravecina/adapters-local';
import type {
  ActividadPanel,
  EntradaAuditoria,
  EntradaAuditoriaNueva,
  FiltrosAuditoria,
  PerfilPanel,
  RepositorioPanel,
} from '@obravecina/ports';
import { crearApp } from '../../app.js';
import { crearRutaCron, tareaAnonimizarAuditoria } from '../cron.js';
import { AHORA, MUNICIPALIDAD_ID } from './prueba-apoyo.js';

/**
 * T034 + T035 (US6): consulta de auditoría filtrable, permisos por rol, inmutabilidad y tarea
 * programada de anonimización (FR-014, FR-015, FR-025, FR-032, SC-003, SC-009).
 */

const MUNI_B = '00000000-0000-4000-8000-000000000002';
const OBRA_1 = '00000000-0000-4000-8000-000000000100';
const OBRA_2 = '00000000-0000-4000-8000-000000000102';
const SECRETO_CRON = 'secreto-auditoria-prueba-no-real-0123456789';

interface FilaAuditoria extends EntradaAuditoria {
  readonly municipalidadId: string;
  readonly obraId: string | null;
}

function perfil(id: string, rol: PerfilPanel['rol'], extra?: Partial<PerfilPanel>): PerfilPanel {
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
  const muniDemo = opts?.demo ? MUNICIPALIDAD_ID : MUNI_B;

  const perfiles = new Map<string, PerfilPanel>([
    ['admin', perfil('admin', 'administracion', { municipioDemo: opts?.demo ?? false })],
    ['mod', perfil('mod', 'moderacion', { municipioDemo: opts?.demo ?? false })],
    ['lect', perfil('lect', 'lectura', { municipioDemo: opts?.demo ?? false })],
    [
      'prueba',
      perfil('prueba', 'moderacion', {
        municipalidadId: muniDemo,
        municipioDemo: true,
        funcionarioPrueba: true,
      }),
    ],
    [
      'demo',
      perfil('demo', 'moderacion', {
        municipalidadId: muniDemo,
        municipioDemo: true,
        cuentaDemo: true,
      }),
    ],
    ['admin-b', perfil('admin-b', 'administracion', { municipalidadId: MUNI_B })],
  ]);

  const contrasena = randomUUID();
  const codigos = new Map<string, string>();
  for (const [id, p] of perfiles) {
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
  const escritas: EntradaAuditoriaNueva[] = [];
  const filas: FilaAuditoria[] = [
    {
      id: '00000000-0000-4000-8000-000000000501',
      municipalidadId: MUNICIPALIDAD_ID,
      obraId: OBRA_1,
      personaId: 'mod',
      personaNombre: 'Persona mod',
      accion: 'foto.aprobada',
      elementoTipo: 'foto',
      elementoId: '00000000-0000-4000-8000-000000000601',
      motivo: null,
      notaInterna: null,
      creadaEn: new Date('2026-12-15T12:00:00Z'),
    },
    {
      id: '00000000-0000-4000-8000-000000000502',
      municipalidadId: MUNICIPALIDAD_ID,
      obraId: OBRA_2,
      personaId: 'admin',
      personaNombre: 'Persona admin',
      accion: 'foto.rechazada',
      elementoTipo: 'foto',
      elementoId: '00000000-0000-4000-8000-000000000602',
      motivo: 'duplicada',
      notaInterna: 'Repetida del mismo día',
      creadaEn: new Date('2026-12-15T13:00:00Z'),
    },
    {
      id: '00000000-0000-4000-8000-000000000503',
      municipalidadId: MUNICIPALIDAD_ID,
      obraId: null,
      personaId: null,
      personaNombre: null,
      accion: 'rol.cambiado',
      elementoTipo: 'rol',
      elementoId: 'lect',
      motivo: null,
      notaInterna: null,
      creadaEn: new Date('2020-01-01T10:00:00Z'),
    },
    {
      id: '00000000-0000-4000-8000-000000000504',
      municipalidadId: MUNI_B,
      obraId: OBRA_1,
      personaId: 'admin-b',
      personaNombre: 'Persona admin-b',
      accion: 'foto.aprobada',
      elementoTipo: 'foto',
      elementoId: '00000000-0000-4000-8000-000000000604',
      motivo: null,
      notaInterna: null,
      creadaEn: new Date('2026-12-15T14:00:00Z'),
    },
  ];

  const llamadasAnonimizar: Date[] = [];

  const datos: RepositorioPanel = {
    perfil: async (id) => perfiles.get(id) ?? null,
    actividad: async (id) => actividad.get(id) ?? null,
    registrar: async (id, valor) => {
      actividad.set(id, valor);
    },
    activar: async () => {},
    auditar: async (e) => {
      escritas.push(e);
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
    comentarioParaModerar: async () => null,
    decidirComentario: async () => false,
    grupoParaDecidir: async () => null,
    decidirGrupo: async () => false,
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
    anonimizarAuditoria: async (fecha) => {
      llamadasAnonimizar.push(fecha);
      return 3;
    },
    auditoria: async (municipalidadId, filtros: FiltrosAuditoria) =>
      filas.filter(
        (f) =>
          f.municipalidadId === municipalidadId &&
          (!filtros.obraId || f.obraId === filtros.obraId) &&
          (!filtros.personaId || f.personaId === filtros.personaId) &&
          (!filtros.accion || f.accion === filtros.accion),
      ),
    funcionarios: async () => [],
    crearFuncionario: async () => {
      throw new Error('no usado');
    },
    cambiarRol: async () => false,
    darDeBajaFuncionario: async () => false,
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

  return { app, datos, reloj, llamadasAnonimizar, cookieDe };
}

describe('T034 consulta de auditoría (FR-014, FR-015, FR-025, FR-032, SC-003, SC-009)', () => {
  it('FR-015: administración consulta solo su municipalidad y filtra por obra, persona y acción sin IP ni navegador', async () => {
    const { app, cookieDe } = preparar();
    const cookie = await cookieDe('admin');

    const todas = await app.request('/api/v1/panel/auditoria', { headers: { cookie } });
    expect(todas.status).toBe(200);
    const lista = (await todas.json()) as Record<string, unknown>[];
    expect(lista.map((e) => e['id'])).toEqual([
      '00000000-0000-4000-8000-000000000501',
      '00000000-0000-4000-8000-000000000502',
      '00000000-0000-4000-8000-000000000503',
    ]);
    for (const entrada of lista) {
      expect(entrada).not.toHaveProperty('ip');
      expect(entrada).not.toHaveProperty('navegador');
      expect(entrada).not.toHaveProperty('userAgent');
    }
    // Entrada anonimizada conserva acción y trae personaNombre nulo.
    expect(lista[2]).toMatchObject({ accion: 'rol.cambiado', personaNombre: null });

    const porObra = await app.request(`/api/v1/panel/auditoria?obraId=${OBRA_1}`, {
      headers: { cookie },
    });
    expect(((await porObra.json()) as { id: string }[]).map((e) => e.id)).toEqual([
      '00000000-0000-4000-8000-000000000501',
    ]);

    const porPersona = await app.request('/api/v1/panel/auditoria?personaId=admin', {
      headers: { cookie },
    });
    expect(((await porPersona.json()) as { id: string }[]).map((e) => e.id)).toEqual([
      '00000000-0000-4000-8000-000000000502',
    ]);

    const porAccion = await app.request('/api/v1/panel/auditoria?accion=foto.rechazada', {
      headers: { cookie },
    });
    expect(((await porAccion.json()) as { id: string }[]).map((e) => e.id)).toEqual([
      '00000000-0000-4000-8000-000000000502',
    ]);

    const obraInvalida = await app.request('/api/v1/panel/auditoria?obraId=no-es-uuid', {
      headers: { cookie },
    });
    expect(obraInvalida.status).toBe(422);
  });

  it('FR-015 FR-025: moderación, lectura y funcionario de prueba reciben 403; el botón demo sí consulta la suya', async () => {
    const { app, cookieDe } = preparar({ demo: true });
    for (const id of ['mod', 'lect', 'prueba']) {
      const cookie = await cookieDe(id);
      const r = await app.request('/api/v1/panel/auditoria', { headers: { cookie } });
      expect(r.status).toBe(403);
    }
    const demoCookie = await cookieDe('demo');
    const rDemo = await app.request('/api/v1/panel/auditoria', { headers: { cookie: demoCookie } });
    expect(rDemo.status).toBe(200);
    expect((await rDemo.json()) as { id: string }[]).toHaveLength(3);
  });

  it('FR-015: no hay rutas de edición ni de baja para auditoría', async () => {
    const { app, cookieDe } = preparar();
    const cookie = await cookieDe('admin');
    const id = '00000000-0000-4000-8000-000000000501';

    expect(
      (
        await app.request('/api/v1/panel/auditoria', {
          method: 'POST',
          headers: { cookie, 'content-type': 'application/json' },
          body: JSON.stringify({ accion: 'falsa' }),
        })
      ).status,
    ).toBe(404);
    expect(
      (
        await app.request(`/api/v1/panel/auditoria/${id}`, {
          method: 'PATCH',
          headers: { cookie, 'content-type': 'application/json' },
          body: JSON.stringify({ accion: 'editada' }),
        })
      ).status,
    ).toBe(404);
    expect(
      (
        await app.request(`/api/v1/panel/auditoria/${id}`, {
          method: 'DELETE',
          headers: { cookie },
        })
      ).status,
    ).toBe(404);
  });

  it('FR-032 SC-009: tareaAnonimizarAuditoria llama a anonimizarAuditoria con la hora actual del cron', async () => {
    const { datos, reloj, llamadasAnonimizar } = preparar();
    const cron = crearRutaCron({
      secreto: SECRETO_CRON,
      reloj,
      registro: new RegistroCronEnMemoria(),
      tareas: [tareaAnonimizarAuditoria(datos)],
    });
    const r = await cron.request('/', {
      method: 'POST',
      headers: { 'X-Cron-Secret': SECRETO_CRON },
    });
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({
      tareas: [{ tarea: 'anonimizar_auditoria', estado: 'hecha', cantidad: 3 }],
    });
    expect(llamadasAnonimizar).toEqual([AHORA]);
  });
});
