import { Hono } from 'hono';
import { describe, expect, it } from 'vitest';
import type { IdentidadFuncionarios, Reloj, SesionFuncionario } from '@obravecina/ports';
import { exigirSegundoFactor, type VariablesPanel } from './segundo-factor.js';

/**
 * El panel exige el segundo factor en cada sesión de funcionario (004 FR-001; constitución,
 * principio II; 001/research.md D-09). La única excepción es la cuenta de demostración de la
 * municipalidad marcada (004 FR-024; ADR 0008), y la decide la base, no la sesión.
 */

const ahora = new Date('2026-12-15T15:00:00Z');
const reloj: Reloj = { ahora: () => new Date(ahora) };
const CUENTA_DEMO = 'funcionario-demo';

function sesion(cambios: Partial<SesionFuncionario> = {}): SesionFuncionario {
  return {
    funcionarioId: 'funcionario-1',
    segundoFactor: true,
    demostracion: false,
    inicio: ahora,
    venceEn: new Date(ahora.getTime() + 60_000),
    ...cambios,
  };
}

function app(s: SesionFuncionario | null, ultimoUso = ahora, municipioDemo = true) {
  const identidad: IdentidadFuncionarios = {
    sesion: async () => s,
    iniciarSesion: async () => ({ tipo: 'rechazado' }),
    cerrarSesion: async () => undefined,
    purgarSesionesVencidas: async () => 0,
    entrarComoDemostracion: async () => ({ tipo: 'rechazado' }),
    invitar: async () => ({ id: 'sin-uso', correo: 'sin-uso@example.test' }),
    reiniciarSegundoFactor: async () => undefined,
    darDeBaja: async () => undefined,
  };
  const consultas: string[] = [];
  const a = new Hono<VariablesPanel>();
  a.use(
    '/panel/*',
    exigirSegundoFactor({
      identidad,
      reloj,
      datos: {
        perfil: async (id) => {
          consultas.push(id);
          return {
            id,
            nombre: 'Ana',
            rol: 'lectura',
            estado: 'activo',
            municipalidadId: 'demo',
            cuentaDemo: id === CUENTA_DEMO,
            municipioDemo,
            funcionarioPrueba: false,
            maxHoras: 12,
            inactividadMin: 30,
            conservacionAnios: 5,
          };
        },
        actividad: async () => ({ inicio: s?.inicio ?? ahora, ultimoUso }),
        registrar: async () => {},
      },
    }),
  );
  a.get('/panel/datos', (c) => c.json({ funcionario: c.get('sesion').funcionarioId }));
  return { a, consultas };
}

async function pedir(s: SesionFuncionario | null) {
  const r = await app(s).a.request('/panel/datos');
  return { estado: r.status, cuerpo: await r.json() };
}

describe('exigirSegundoFactor', () => {
  it('004 FR-001: sin sesión responde 401 y no muestra ningún dato', async () => {
    const r = await pedir(null);
    expect(r.estado).toBe(401);
    expect(r.cuerpo).toMatchObject({ codigo: 'sin_sesion', status: 401 });
    expect(r.cuerpo).not.toHaveProperty('funcionario');
  });

  it('004 FR-001: con contraseña pero sin el segundo paso responde 403', async () => {
    const r = await pedir(sesion({ segundoFactor: false }));
    expect(r.estado).toBe(403);
    expect(r.cuerpo).toMatchObject({ codigo: 'segundo_factor_requerido', status: 403 });
    expect(r.cuerpo).not.toHaveProperty('funcionario');
  });

  it('004 FR-001: con el segundo paso completo deja pasar y entrega la sesión', async () => {
    const r = await pedir(sesion());
    expect(r.estado).toBe(200);
    expect(r.cuerpo).toEqual({ funcionario: 'funcionario-1' });
  });

  it('004 FR-004: una sesión vencida responde 401 aunque tenga el segundo paso', async () => {
    const r = await pedir(sesion({ venceEn: new Date(ahora.getTime() - 1) }));
    expect(r.estado).toBe(401);
  });

  it('004 FR-024: la cuenta de demostración entra sin segundo paso', async () => {
    const r = await pedir(
      sesion({ funcionarioId: CUENTA_DEMO, segundoFactor: false, demostracion: true }),
    );
    expect(r.estado).toBe(200);
  });

  it('004 FR-024: la marca de demostración de la sesión no basta si la base no la confirma', async () => {
    const r = await pedir(sesion({ segundoFactor: false, demostracion: true }));
    expect(r.estado).toBe(403);
  });

  it('principio II: una cuenta real sin marca de demostración nunca se salta el paso', async () => {
    const { a, consultas } = app(sesion({ funcionarioId: CUENTA_DEMO, segundoFactor: false }));
    expect((await a.request('/panel/datos')).status).toBe(403);
    expect(consultas).toEqual([]);
  });
});

it('FR-001 FR-034: rechaza la sesión inactiva y el vencimiento absoluto aunque se renueve la cookie', async () => {
  const antes = (min: number) => new Date(ahora.getTime() - min * 60000);
  const inactiva = app(sesion({ inicio: antes(45) }), antes(30));
  expect((await inactiva.a.request('/panel/datos')).status).toBe(401);
  expect((await pedir(sesion({ inicio: antes(720) }))).estado).toBe(401);
});

it('FR-001: tampoco exime la cuenta del botón en una municipalidad sin marca', async () => {
  const { a } = app(
    sesion({ funcionarioId: CUENTA_DEMO, demostracion: true, segundoFactor: false }),
    ahora,
    false,
  );
  expect((await a.request('/panel/datos')).status).toBe(403);
});
