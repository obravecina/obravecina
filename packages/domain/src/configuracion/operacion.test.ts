/**
 * 009 FR-004, FR-024; D-135, D-137. Reglas puras de la operación de la instalación: el último
 * operador activo no se da de baja, el doble factor de una administradora se reinicia solo si es
 * la única, y los datos de reinicio, invitación y alta se validan con los límites de la base.
 */
import { describe, expect, it } from 'vitest';
import {
  CANALES_VERIFICACION,
  puedeDarDeBaja,
  puedeReiniciarFactor,
  validarInvitacion,
  validarNuevaMunicipalidad,
  validarReinicio,
  type OperadorEstado,
} from './operacion.js';

const op = (id: string, estado: OperadorEstado['estado']): OperadorEstado => ({ id, estado });

describe('puedeDarDeBaja (FR-024, SC-008; D-135)', () => {
  it('falla con ultimo_operador si es el único activo', () => {
    expect(puedeDarDeBaja([op('a', 'activo')], 'a')).toEqual({
      ok: false,
      motivo: 'ultimo_operador',
    });
  });

  it('el invitado y los de baja no cuentan como activos', () => {
    const lista = [op('a', 'activo'), op('b', 'invitado'), op('c', 'de_baja')];
    expect(puedeDarDeBaja(lista, 'a')).toEqual({ ok: false, motivo: 'ultimo_operador' });
  });

  it('permite la baja si queda otro operador activo', () => {
    expect(puedeDarDeBaja([op('a', 'activo'), op('b', 'activo')], 'a')).toEqual({ ok: true });
  });

  it('permite dar de baja a un invitado aunque solo haya un activo', () => {
    expect(puedeDarDeBaja([op('a', 'activo'), op('b', 'invitado')], 'b')).toEqual({ ok: true });
  });

  it('un operador que ya está de baja no se vuelve a dar de baja', () => {
    expect(puedeDarDeBaja([op('a', 'activo'), op('c', 'de_baja')], 'c')).toEqual({
      ok: false,
      motivo: 'ya_de_baja',
    });
  });

  it('un id que no existe da no_encontrado', () => {
    expect(puedeDarDeBaja([op('a', 'activo')], 'z')).toEqual({
      ok: false,
      motivo: 'no_encontrado',
    });
  });
});

describe('puedeReiniciarFactor (FR-004; D-137)', () => {
  it('solo con una administradora activa', () => {
    expect(puedeReiniciarFactor(1)).toEqual({ ok: true });
  });

  it('con más de una da otra_administradora (la otra puede reiniciarlo)', () => {
    expect(puedeReiniciarFactor(2)).toEqual({ ok: false, motivo: 'otra_administradora' });
  });

  it('sin ninguna da sin_administradora', () => {
    expect(puedeReiniciarFactor(0)).toEqual({ ok: false, motivo: 'sin_administradora' });
  });
});

describe('validarReinicio (FR-004; data-model auditoria_instalacion)', () => {
  it('acepta un motivo de 10 a 280 caracteres y un canal conocido', () => {
    for (const canal of CANALES_VERIFICACION) {
      expect(validarReinicio({ motivo: 'Perdió el teléfono con la app', canal })).toEqual({
        ok: true,
        valor: { motivo: 'Perdió el teléfono con la app', canal },
      });
    }
  });

  it('recorta los espacios del motivo', () => {
    const r = validarReinicio({ motivo: '   Perdió el teléfono   ', canal: 'presencial' });
    expect(r).toEqual({ ok: true, valor: { motivo: 'Perdió el teléfono', canal: 'presencial' } });
  });

  it('rechaza un motivo corto o largo', () => {
    const corto = validarReinicio({ motivo: 'x'.repeat(9), canal: 'oficio' });
    expect(corto).toEqual({ ok: false, errores: [{ campo: 'motivo', motivo: 'longitud' }] });
    expect(validarReinicio({ motivo: 'x'.repeat(10), canal: 'oficio' }).ok).toBe(true);
    expect(validarReinicio({ motivo: 'x'.repeat(280), canal: 'oficio' }).ok).toBe(true);
    expect(validarReinicio({ motivo: 'x'.repeat(281), canal: 'oficio' }).ok).toBe(false);
  });

  it('rechaza un canal que no está en la lista', () => {
    expect(validarReinicio({ motivo: 'Perdió el teléfono', canal: 'correo' })).toEqual({
      ok: false,
      errores: [{ campo: 'canal', motivo: 'valor_no_permitido' }],
    });
  });

  it('informa los dos errores a la vez', () => {
    const r = validarReinicio({ motivo: 'corto', canal: 'whatsapp' });
    expect(r.ok).toBe(false);
    expect(!r.ok && r.errores.map((e) => e.campo)).toEqual(['motivo', 'canal']);
  });
});

describe('validarInvitacion (D-135; data-model operadores)', () => {
  it('normaliza el correo a minúsculas y recorta el nombre', () => {
    expect(validarInvitacion({ correo: ' Ana@Demo.Example ', nombre: ' Ana Pérez ' })).toEqual({
      ok: true,
      valor: { correo: 'ana@demo.example', nombre: 'Ana Pérez' },
    });
  });

  it('rechaza un correo sin forma de correo', () => {
    for (const correo of ['', 'ana', 'ana@', '@demo.example', 'ana demo@x.org', 'a@b']) {
      const r = validarInvitacion({ correo, nombre: 'Ana' });
      expect(r.ok, correo).toBe(false);
      expect(!r.ok && r.errores[0]?.campo).toBe('correo');
    }
  });

  it('rechaza un correo de más de 254 caracteres', () => {
    const largo = `${'a'.repeat(250)}@x.org`;
    expect(validarInvitacion({ correo: largo, nombre: 'Ana' }).ok).toBe(false);
  });

  it('rechaza un nombre vacío o de más de 120 caracteres', () => {
    expect(validarInvitacion({ correo: 'a@demo.example', nombre: '   ' }).ok).toBe(false);
    expect(validarInvitacion({ correo: 'a@demo.example', nombre: 'n'.repeat(120) }).ok).toBe(true);
    expect(validarInvitacion({ correo: 'a@demo.example', nombre: 'n'.repeat(121) }).ok).toBe(false);
  });
});

describe('validarNuevaMunicipalidad (D-136; data-model municipalidades)', () => {
  it('acepta un nombre de 3 a 120 caracteres y un país de dos letras en minúsculas', () => {
    expect(
      validarNuevaMunicipalidad({
        nombre: ' Municipalidad Demo ',
        pais: 'pe',
        demostracion: false,
      }),
    ).toEqual({
      ok: true,
      valor: { nombre: 'Municipalidad Demo', pais: 'pe', demostracion: false },
    });
  });

  it('rechaza un nombre de menos de 3 o de más de 120 caracteres', () => {
    expect(validarNuevaMunicipalidad({ nombre: 'ab', pais: 'pe', demostracion: false }).ok).toBe(
      false,
    );
    expect(validarNuevaMunicipalidad({ nombre: 'abc', pais: 'pe', demostracion: false }).ok).toBe(
      true,
    );
    expect(
      validarNuevaMunicipalidad({ nombre: 'n'.repeat(121), pais: 'pe', demostracion: false }).ok,
    ).toBe(false);
  });

  it('rechaza un país que no sea ISO alfa-2 en minúsculas', () => {
    for (const pais of ['PE', 'per', 'p', '', 'p1']) {
      const r = validarNuevaMunicipalidad({
        nombre: 'Municipalidad Demo',
        pais,
        demostracion: false,
      });
      expect(r.ok, pais).toBe(false);
      expect(!r.ok && r.errores[0]?.campo).toBe('pais');
    }
  });

  it('la marca de demostración es un booleano', () => {
    const r = validarNuevaMunicipalidad({
      nombre: 'Municipalidad Demo',
      pais: 'pe',
      demostracion: 'si' as unknown as boolean,
    });
    expect(!r.ok && r.errores[0]?.campo).toBe('demostracion');
  });
});
