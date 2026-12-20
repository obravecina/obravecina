import { describe, expect, it } from 'vitest';
import {
  AlmacenFotosEnMemoria,
  IdentidadEnMemoria,
  MemoriaOperacion,
  RepositorioReducidasEnMemoria,
} from '../../packages/adapters-local/src/index.js';
import type { IdentidadFuncionarios } from '../../packages/ports/src/index.js';
import { ejecutar, type Dependencias } from './instalar.js';

/** FR-002; US1-1, US1-4; Edge Case 1; `contracts/comando-instalacion.md`. */

const AHORA = new Date('2026-12-15T15:00:00Z');

function entorno(extra: Partial<Dependencias> = {}) {
  const operacion = new MemoriaOperacion({
    almacen: new AlmacenFotosEnMemoria(),
    reducidas: new RepositorioReducidasEnMemoria(),
  });
  const identidad = new IdentidadEnMemoria({
    ahora: () => new Date(AHORA),
    duracionSesionSegundos: 3600,
  });
  const salida: string[] = [];
  const registros: string[] = [];
  const deps: Dependencias = {
    identidad,
    operacion,
    reloj: { ahora: () => new Date(AHORA) },
    idioma: 'es',
    escribir: (t) => salida.push(t),
    registrar: (t) => registros.push(t),
    ...extra,
  };
  return { operacion, identidad, salida, registros, deps };
}

const CORREO = 'operador@demo.example';
const ALTA = ['--correo', CORREO, '--nombre', 'Operación demo'];

describe('pnpm obravecina:instalar (FR-002)', () => {
  it('código 0: crea el operador invitado y muestra el enlace una sola vez, sin registrarlo', async () => {
    const { deps, operacion, salida, registros } = entorno();
    expect(await ejecutar(ALTA, deps)).toBe(0);
    const [op] = await operacion.listarOperadores();
    expect(op).toMatchObject({ correo: CORREO, estado: 'invitado', invitadoPor: null });
    const enlaces = salida.filter((l) => l.includes('/operacion/entrar#'));
    expect(enlaces).toHaveLength(1);
    const clave = new URLSearchParams(enlaces[0]?.split('#')[1]).get('clave') ?? '';
    expect(clave.length).toBeGreaterThanOrEqual(24);
    // Nada de lo que se registra, ni la auditoría, lleva la clave ni el enlace.
    expect(registros.join('\n')).not.toContain(clave);
    expect(salida.filter((l) => l.includes(clave))).toHaveLength(1);
    const aud = await operacion.paginaAuditoriaInstalacion(
      { accion: 'operador.instalado' },
      null,
      5,
    );
    expect(aud.entradas).toHaveLength(1);
    expect(aud.entradas[0]?.operadorId).toBeNull();
    expect(JSON.stringify(aud.entradas)).not.toContain(clave);
  });

  it('es idempotente: la segunda corrida no crea nada y sale con 3', async () => {
    const { deps, operacion, salida } = entorno();
    expect(await ejecutar(ALTA, deps)).toBe(0);
    salida.length = 0;
    expect(await ejecutar(ALTA, deps)).toBe(3);
    expect(await operacion.listarOperadores()).toHaveLength(1);
    expect(salida.join('\n')).not.toContain('/operacion/entrar#');
    expect(salida.join('\n')).toContain(
      'Los operadores nuevos se invitan desde el panel de operación',
    );
  });

  it('código 3 si ya hay un operador activo, sin tocar nada', async () => {
    const { deps, operacion } = entorno();
    await operacion.crearOperador({
      id: 'op-1',
      correo: 'otro@demo.example',
      nombre: 'Otro',
      invitadoPor: null,
      creadoEn: AHORA,
    });
    await operacion.activarOperador('op-1');
    expect(await ejecutar(ALTA, deps)).toBe(3);
    expect(await operacion.listarOperadores()).toHaveLength(1);
  });

  it('código 4 si el correo es de una funcionaria, y no da de baja la cuenta ajena', async () => {
    const { deps, operacion, identidad } = entorno();
    const m = await operacion.crearMunicipalidad(
      { nombre: 'Municipalidad demo', pais: 'pe', demostracion: false },
      { id: 'x', nombre: 'x' },
      AHORA,
    );
    if (m.tipo !== 'creada') throw new Error(m.tipo);
    await operacion.crearPrimeraAdministradora(m.municipalidad.id, {
      id: 'fun-1',
      correo: CORREO,
      nombre: 'Funcionaria',
    });
    identidad.registrar({ id: 'fun-1', correo: CORREO, nombre: 'Funcionaria', contrasena: 'pw' });
    const comoFuncionaria: IdentidadFuncionarios = {
      ...identidad,
      invitar: async (d) => ({ id: 'fun-1', correo: d.correo }),
      darDeBaja: async () => {
        throw new Error('no debe darse de baja a la funcionaria');
      },
    } as unknown as IdentidadFuncionarios;
    expect(await ejecutar(ALTA, { ...deps, identidad: comoFuncionaria })).toBe(4);
    expect(await operacion.listarOperadores()).toHaveLength(0);
  });

  it('deshacer: si falla la fila, la cuenta recién creada se da de baja (código 1)', async () => {
    const { deps, operacion, identidad } = entorno();
    const bajas: string[] = [];
    const fallida = {
      listarOperadores: () => operacion.listarOperadores(),
      crearOperador: async () => {
        throw new Error('falla la base');
      },
    } as unknown as MemoriaOperacion;
    const identidadEspiada = {
      ...identidad,
      invitar: (d: Parameters<IdentidadFuncionarios['invitar']>[0]) => identidad.invitar(d),
      darDeBaja: async (id: string) => void bajas.push(id),
    } as unknown as IdentidadFuncionarios;
    const { salida } = entorno();
    expect(
      await ejecutar(ALTA, {
        ...deps,
        operacion: fallida,
        identidad: identidadEspiada,
        escribir: (t) => salida.push(t),
      }),
    ).toBe(1);
    expect(bajas).toHaveLength(1);
    expect(salida.join('\n')).not.toContain('/operacion/entrar#');
    expect(salida.join('\n')).not.toContain('falla la base');
  });

  it('código 1 sin escribir la fila si la identidad falla', async () => {
    const { deps, operacion } = entorno();
    const rota = {
      invitar: async () => {
        throw new Error('sin red');
      },
    } as unknown as IdentidadFuncionarios;
    const { salida } = entorno();
    expect(
      await ejecutar(ALTA, { ...deps, identidad: rota, escribir: (t) => salida.push(t) }),
    ).toBe(4);
    expect(await operacion.listarOperadores()).toHaveLength(0);
  });

  describe('--reiniciar-factor', () => {
    async function conActivos(correos: string[]) {
      const e = entorno();
      for (const [i, correo] of correos.entries()) {
        const id = `op-${i}`;
        e.identidad.registrar({
          id,
          correo,
          nombre: `Op ${i}`,
          contrasena: 'pw',
          codigo: '123456',
        });
        await e.operacion.crearOperador({
          id,
          correo,
          nombre: `Op ${i}`,
          invitadoPor: null,
          creadoEn: AHORA,
        });
        await e.operacion.activarOperador(id);
        await e.operacion.confirmarFactor(id, AHORA);
      }
      return e;
    }
    const REINICIO = ['--reiniciar-factor', CORREO, '--motivo', 'Perdió el teléfono con el TOTP'];

    it('código 0 con un solo operador activo: reinicia y audita', async () => {
      const { deps, operacion, identidad } = await conActivos([CORREO]);
      expect(await ejecutar(REINICIO, deps)).toBe(0);
      expect((await operacion.operador('op-0'))?.factorConfirmadoEn).toBeNull();
      expect((await operacion.operador('op-0'))?.estado).toBe('activo');
      expect((await identidad.iniciarSesion(CORREO, 'pw', '123456')).tipo).toBe('sesion');
      const aud = await operacion.paginaAuditoriaInstalacion(
        { accion: 'operador.factor_reiniciado' },
        null,
        5,
      );
      expect(aud.entradas).toHaveLength(1);
      expect(aud.entradas[0]?.motivo).toBe('Perdió el teléfono con el TOTP');
      expect(aud.entradas[0]?.detalle).toMatchObject({ via: 'comando_instalacion' });
    });

    it('código 5 con otro operador activo, sin cambios', async () => {
      const { deps, operacion } = await conActivos([CORREO, 'otro@demo.example']);
      expect(await ejecutar(REINICIO, deps)).toBe(5);
      expect((await operacion.operador('op-0'))?.factorConfirmadoEn).toBeInstanceOf(Date);
    });

    it('código 2 si falta el motivo o es muy corto', async () => {
      const { deps } = await conActivos([CORREO]);
      expect(await ejecutar(['--reiniciar-factor', CORREO], deps)).toBe(2);
      expect(await ejecutar(['--reiniciar-factor', CORREO, '--motivo', 'corto'], deps)).toBe(2);
    });
  });

  it('código 2 con argumentos inválidos y no toca nada', async () => {
    const { deps, operacion } = entorno();
    for (const args of [
      [],
      ['--correo', 'x'],
      ['--correo', CORREO],
      ['--nombre', 'Z'],
      ['--correo', CORREO, '--nombre', ''],
    ]) {
      expect(await ejecutar(args, deps), args.join(' ')).toBe(2);
    }
    expect(await operacion.listarOperadores()).toHaveLength(0);
  });

  it('mensajes en es y en según el idioma', async () => {
    const es = entorno();
    await ejecutar(ALTA, es.deps);
    const en = entorno({ idioma: 'en' });
    await ejecutar(ALTA, en.deps);
    expect(es.salida.join('\n')).toContain('primer ingreso');
    expect(en.salida.join('\n')).toContain('First sign-in');
    const otra = entorno({ idioma: 'en' });
    await ejecutar(ALTA, otra.deps);
    otra.salida.length = 0;
    await ejecutar(ALTA, otra.deps);
    expect(otra.salida.join('\n')).toContain('New operators are invited from the operations panel');
  });
});
