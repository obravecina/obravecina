import { Hono } from 'hono';
import { describe, expect, it } from 'vitest';
import type {
  EntradaAuditoriaInstalacionNueva,
  EstadoOperadorInstalacion,
  IdentidadFuncionarios,
  OperadorPanel,
  Reloj,
  SesionFuncionario,
} from '@obravecina/ports';
import { sesionOperador, type VariablesOperador } from './sesion-operador.js';

/** FR-001; D-133: solo un operador activo con segundo factor entra al panel de la instalación. */

const ahora = new Date('2026-12-15T15:00:00Z');
const reloj: Reloj = { ahora: () => new Date(ahora) };

function sesion(cambios: Partial<SesionFuncionario> = {}): SesionFuncionario {
  return {
    funcionarioId: 'op-1',
    segundoFactor: true,
    demostracion: false,
    inicio: ahora,
    venceEn: new Date(ahora.getTime() + 60_000),
    ...cambios,
  };
}

function operador(estado: EstadoOperadorInstalacion): OperadorPanel {
  return {
    id: 'op-1',
    correo: 'op@demo.example',
    nombre: 'Operador',
    estado,
    factorConfirmadoEn: ahora,
    invitadoPor: null,
    creadoEn: ahora,
    bajaEn: null,
  };
}

function armar(s: SesionFuncionario | null, op: OperadorPanel | undefined) {
  const identidad = { sesion: async () => s } as unknown as IdentidadFuncionarios;
  const auditoria: EntradaAuditoriaInstalacionNueva[] = [];
  const app = new Hono<VariablesOperador>();
  app.use(
    '/operacion/*',
    sesionOperador({
      identidad,
      reloj,
      operacion: {
        operador: async () => op,
        agregarAuditoriaInstalacion: async (e) => {
          auditoria.push(e);
        },
      },
    }),
  );
  app.get('/operacion/yo', (c) => c.json({ id: c.get('operador').id }));
  return { app, auditoria };
}

describe('sesionOperador (FR-001, D-133)', () => {
  it('sin sesión: 401 y nada en la auditoría', async () => {
    const { app, auditoria } = armar(null, undefined);
    expect((await app.request('/operacion/yo')).status).toBe(401);
    expect(auditoria).toEqual([]);
  });

  it.each([
    ['sin segundo factor', sesion({ segundoFactor: false }), operador('activo')],
    ['de demostración', sesion({ demostracion: true, segundoFactor: false }), operador('activo')],
    ['de una funcionaria (no es operador)', sesion(), undefined],
    ['de un operador invitado', sesion(), operador('invitado')],
    ['de un operador de baja', sesion(), operador('de_baja')],
  ])('%s: 403 no_operador y acceso.rechazado sin IP', async (_nombre, s, op) => {
    const { app, auditoria } = armar(s, op);
    const r = await app.request('/operacion/yo', { headers: { 'x-forwarded-for': '203.0.113.9' } });
    expect(r.status).toBe(403);
    expect(((await r.json()) as { codigo: string }).codigo).toBe('no_operador');
    expect(auditoria).toHaveLength(1);
    expect(auditoria[0]?.accion).toBe('acceso.rechazado');
    expect(JSON.stringify(auditoria[0])).not.toContain('203.0.113.9');
  });

  it('un operador activo con factor pasa y deja `operador` en el contexto', async () => {
    const { app, auditoria } = armar(sesion(), operador('activo'));
    const r = await app.request('/operacion/yo');
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ id: 'op-1' });
    expect(auditoria).toEqual([]);
  });
});
