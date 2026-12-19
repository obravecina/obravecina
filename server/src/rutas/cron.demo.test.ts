import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  AlmacenFotosEnMemoria,
  IdentidadEnMemoria,
  RegistroCronEnMemoria,
  RelojFijo,
  RepositorioReducidasEnMemoria,
} from '@obravecina/adapters-local';
import { objetoReducido } from '@obravecina/domain';
import type {
  ActividadPanel,
  AuditoriaReinicio,
  DatosObraPanel,
  ObraPanel,
  PerfilPanel,
  RepositorioPanel,
} from '@obravecina/ports';
import { crearApp } from '../app.js';
import { crearRutaCron, tareaReinicioDemostracion } from './cron.js';
import { AHORA } from './v1/prueba-apoyo.js';

/**
 * T019 (US2): botón de demostración, permisos recortados, imposibilidad de entrar sin doble
 * factor a otras municipalidades, reinicio periódico y bloqueo de la marca `es_demostracion`
 * (FR-001, FR-024, FR-025, FR-026, FR-027, FR-038, SC-008).
 */

const MUNI_DEMO = 'd0000000-0000-4000-8000-000000000001';
const MUNI_OTRA = '00000000-0000-4000-8000-000000000002';
const OBRA_DEMO = 'd0000000-0000-4000-8000-000000000011';
const OBRA_OTRA = '00000000-0000-4000-8000-000000000022';
const SECRETO_CRON = 'secreto-demo-prueba-no-real-0123456789';

function crearEstado() {
  const reloj = new RelojFijo(AHORA);
  const ahora = () => reloj.ahora();
  const identidad = new IdentidadEnMemoria({ ahora, duracionSesionSegundos: 43_200 });
  const perfiles = new Map<string, PerfilPanel>([
    [
      'demo-btn',
      {
        id: 'demo-btn',
        nombre: 'Cuenta demostración',
        municipalidadId: MUNI_DEMO,
        rol: 'moderacion',
        estado: 'activo',
        cuentaDemo: true,
        municipioDemo: true,
        funcionarioPrueba: false,
        maxHoras: 12,
        inactividadMin: 30,
        conservacionAnios: 5,
      },
    ],
    [
      'demo-prueba',
      {
        id: 'demo-prueba',
        nombre: 'Funcionario prueba',
        municipalidadId: MUNI_DEMO,
        rol: 'moderacion',
        estado: 'activo',
        cuentaDemo: false,
        municipioDemo: true,
        funcionarioPrueba: true,
        maxHoras: 12,
        inactividadMin: 30,
        conservacionAnios: 5,
      },
    ],
    [
      'otra-admin',
      {
        id: 'otra-admin',
        nombre: 'Admin otra',
        municipalidadId: MUNI_OTRA,
        rol: 'administracion',
        estado: 'activo',
        cuentaDemo: false,
        municipioDemo: false,
        funcionarioPrueba: false,
        maxHoras: 12,
        inactividadMin: 30,
        conservacionAnios: 5,
      },
    ],
  ]);
  const actividad = new Map<string, ActividadPanel>();
  const obras = new Map<string, { municipalidadId: string; nombre: string }>([
    [OBRA_DEMO, { municipalidadId: MUNI_DEMO, nombre: 'Parque de demostración' }],
    [OBRA_OTRA, { municipalidadId: MUNI_OTRA, nombre: 'Obra de otra municipalidad' }],
  ]);
  const auditoria: AuditoriaReinicio[] = [];
  const extrasDemo: string[] = [];

  const datos: RepositorioPanel = {
    perfil: async (id) => perfiles.get(id) ?? null,
    actividad: async (id) => actividad.get(id) ?? null,
    registrar: async (id, valor) => {
      actividad.set(id, valor);
    },
    activar: async (id) => {
      const p = perfiles.get(id);
      if (p) perfiles.set(id, { ...p, estado: 'activo' });
    },
    auditar: async (entrada) => {
      auditoria.push(entrada);
    },
    obras: async (municipalidadId): Promise<readonly ObraPanel[]> =>
      [...obras.entries()]
        .filter(([, o]) => o.municipalidadId === municipalidadId)
        .map(([id, o]) => ({ id, nombre: o.nombre })),
    obra: async (municipalidadId, obraId): Promise<DatosObraPanel | null> => {
      const o = obras.get(obraId);
      if (!o || o.municipalidadId !== municipalidadId) return null;
      return {
        obra: { id: obraId, nombre: o.nombre },
        diasSinFotos: 14,
        contadores: { fotos: 0, comentarios: 0, preguntas: 0, propuestas: 0 },
        puntos: [],
        grupoAdvertencia: null,
      };
    },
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
    reiniciarDemostracion: async () => {
      let borradas = 0;
      for (const [id, o] of [...obras.entries()]) {
        if (o.municipalidadId === MUNI_DEMO && id !== OBRA_DEMO) {
          obras.delete(id);
          borradas++;
        }
      }
      for (let i = auditoria.length - 1; i >= 0; i--) {
        if (auditoria[i]?.municipalidad_id === MUNI_DEMO) {
          auditoria.splice(i, 1);
          borradas++;
        }
      }
      for (const [id, p] of [...perfiles.entries()]) {
        if (p.municipalidadId === MUNI_DEMO && !p.cuentaDemo && !p.funcionarioPrueba) {
          perfiles.delete(id);
          borradas++;
        }
      }
      borradas += extrasDemo.length;
      extrasDemo.length = 0;
      return borradas;
    },
  };

  return { reloj, identidad, perfiles, actividad, obras, auditoria, extrasDemo, datos };
}

function cookieDe(r: Response): string {
  const linea = r.headers.get('set-cookie') ?? '';
  return linea.split(';')[0] ?? '';
}

describe('demostración y reinicio periódico (T019)', () => {
  it('FR-024 FR-025 SC-008: POST /v1/panel/sesion/demostracion entra solo a la demo, con permisos recortados y sin leer otra municipalidad', async () => {
    const e = crearEstado();
    e.identidad.registrar({
      id: 'demo-btn',
      correo: 'demo@example.test',
      nombre: 'Cuenta demostración',
      contrasena: randomUUID(),
      demostracion: true,
    });
    const app = crearApp({ panel: { identidad: e.identidad, reloj: e.reloj, datos: e.datos } });

    const r = await app.request('/api/v1/panel/sesion/demostracion', { method: 'POST' });
    expect(r.status).toBe(200);
    const cookie = cookieDe(r);
    expect(cookie).toContain('ov_panel=');
    const sesion = await r.json();
    expect(sesion).toMatchObject({
      funcionarioId: 'demo-btn',
      municipalidadId: MUNI_DEMO,
      demostracion: true,
      funcionarioPrueba: false,
    });

    // Solo ve obras de la municipalidad de demostración.
    const lista = await app.request('/api/v1/panel/obras', { headers: { cookie } });
    expect(lista.status).toBe(200);
    expect(await lista.json()).toEqual([{ id: OBRA_DEMO, nombre: 'Parque de demostración' }]);

    // Otra municipalidad responde como si no existiera.
    const ajena = await app.request(`/api/v1/panel/obras/${OBRA_OTRA}`, { headers: { cookie } });
    expect(ajena.status).toBe(404);

    // FR-025: permisos recortados (no reinicia 2FA ni administra cuentas).
    const reinicio = await app.request(
      '/api/v1/panel/funcionarios/demo-prueba/reiniciar-segundo-factor',
      { method: 'POST', headers: { cookie } },
    );
    expect(reinicio.status).toBe(403);
  });

  it('FR-024: responde 404 cuando no hay cuenta o municipalidad de demostración', async () => {
    const e = crearEstado();
    const app = crearApp({ panel: { identidad: e.identidad, reloj: e.reloj, datos: e.datos } });

    const r = await app.request('/api/v1/panel/sesion/demostracion', { method: 'POST' });
    expect(r.status).toBe(404);
    expect(r.headers.has('set-cookie')).toBe(false);
  });

  it('FR-001 FR-024: no permite entrar sin doble factor a una municipalidad sin marca de demostración', async () => {
    const e = crearEstado();
    e.identidad.registrar({
      id: 'otra-admin',
      correo: 'otra@example.test',
      nombre: 'Admin otra',
      contrasena: randomUUID(),
      demostracion: true,
    });
    const app = crearApp({ panel: { identidad: e.identidad, reloj: e.reloj, datos: e.datos } });

    const r = await app.request('/api/v1/panel/sesion/demostracion', { method: 'POST' });
    expect(r.status).toBe(404);
    expect(r.headers.has('set-cookie')).toBe(false);
    expect(e.identidad.sesionesGuardadas()).toBe(0);
    expect(e.actividad.size).toBe(0);
  });

  it('FR-026 FR-038 SC-008: el cron reinicia la demostración, conserva la cuenta de prueba y no toca otra municipalidad', async () => {
    const e = crearEstado();
    const obraExtra = '00000000-0000-4000-8000-000000000099';
    e.obras.set(obraExtra, { municipalidadId: MUNI_DEMO, nombre: 'Obra temporal' });
    e.extrasDemo.push('dato-extra');
    e.auditoria.push(
      {
        municipalidad_id: MUNI_DEMO,
        persona_id: 'demo-btn',
        persona_nombre: 'Cuenta demostración',
        accion: 'segundo_factor.reiniciado',
        elemento_tipo: 'funcionario',
        elemento_id: 'x',
        creada_en: AHORA.toISOString(),
        anonimizar_en: AHORA.toISOString(),
      },
      {
        municipalidad_id: MUNI_OTRA,
        persona_id: 'otra-admin',
        persona_nombre: 'Admin otra',
        accion: 'segundo_factor.reiniciado',
        elemento_tipo: 'funcionario',
        elemento_id: 'y',
        creada_en: AHORA.toISOString(),
        anonimizar_en: AHORA.toISOString(),
      },
    );
    const basePrueba = e.perfiles.get('demo-prueba');
    expect(basePrueba).toBeDefined();
    if (basePrueba) {
      e.perfiles.set('demo-temporal', {
        ...basePrueba,
        id: 'demo-temporal',
        funcionarioPrueba: false,
      });
    }

    const cron = crearRutaCron({
      secreto: SECRETO_CRON,
      reloj: e.reloj,
      registro: new RegistroCronEnMemoria(),
      tareas: [tareaReinicioDemostracion(e.datos)],
    });

    const primera = await cron.request('/', {
      method: 'POST',
      headers: { 'X-Cron-Secret': SECRETO_CRON },
    });
    expect(primera.status).toBe(200);
    expect(await primera.json()).toMatchObject({
      tareas: [{ tarea: 'reinicio_demostracion', estado: 'hecha', cantidad: 4 }],
    });

    expect(e.obras.has(obraExtra)).toBe(false);
    expect(e.obras.has(OBRA_DEMO)).toBe(true);
    expect(e.obras.has(OBRA_OTRA)).toBe(true);
    expect(e.perfiles.has('demo-btn')).toBe(true);
    expect(e.perfiles.has('demo-prueba')).toBe(true);
    expect(e.perfiles.has('demo-temporal')).toBe(false);
    expect(e.perfiles.has('otra-admin')).toBe(true);
    expect(e.auditoria).toHaveLength(1);
    expect(e.auditoria[0]?.municipalidad_id).toBe(MUNI_OTRA);

    // Idempotencia dentro de la misma ventana de 6 horas.
    const segunda = await cron.request('/', {
      method: 'POST',
      headers: { 'X-Cron-Secret': SECRETO_CRON },
    });
    expect(segunda.status).toBe(200);
    expect(await segunda.json()).toMatchObject({
      tareas: [{ tarea: 'reinicio_demostracion', estado: 'ya_hecha' }],
    });
  });

  it('007 D-107: antes de reiniciar borra los objetos reducidos de la demostración y no otros', async () => {
    const almacen = new AlmacenFotosEnMemoria();
    const reducidas = new RepositorioReducidasEnMemoria();
    const claveDemo = 'D'.repeat(22);
    const claveOtra = 'O'.repeat(22);
    reducidas.sembrarAprobada('c-demo', 'aprobadas/c-demo.webp', true);
    reducidas.sembrarAprobada('c-otra', 'aprobadas/c-otra.webp', false);
    await reducidas.guardar('c-demo', claveDemo, [480, 1280]);
    await reducidas.guardar('c-otra', claveOtra, [480, 1280]);
    for (const clave of [claveDemo, claveOtra])
      for (const ancho of [480, 1280])
        await almacen.guardar(objetoReducido(clave, ancho), new Uint8Array([1]), 'image/webp');

    const orden: string[] = [];
    const datos = {
      reiniciarDemostracion: async () => {
        orden.push(
          `reinicio con ${(await almacen.existe(objetoReducido(claveDemo, 480))) ? 'objetos' : 'sin objetos'}`,
        );
        return 0;
      },
    };
    const tarea = tareaReinicioDemostracion(datos, { reducidas, almacen });
    expect(tarea.nombre).toBe('reinicio_demostracion');
    await tarea.correr(AHORA);
    expect(orden).toEqual(['reinicio con sin objetos']);
    expect(await almacen.existe(objetoReducido(claveDemo, 480))).toBe(false);
    expect(await almacen.existe(objetoReducido(claveDemo, 1280))).toBe(false);
    expect(await almacen.existe(objetoReducido(claveOtra, 480))).toBe(true);
  });

  it('FR-027: el panel no expone ruta para poner ni quitar la marca de demostración', async () => {
    const e = crearEstado();
    const app = crearApp({ panel: { identidad: e.identidad, reloj: e.reloj, datos: e.datos } });
    for (const metodo of ['PATCH', 'PUT', 'POST'] as const) {
      const r = await app.request(`/api/v1/panel/municipalidades/${MUNI_OTRA}`, {
        method: metodo,
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ es_demostracion: true }),
      });
      expect([401, 403, 404, 405]).toContain(r.status);
    }
  });
});
