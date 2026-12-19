import { describe, expect, it } from 'vitest';
import { lunesSemanaLima, mismaSemanaLima } from './semana-lima.js';
import {
  idAnonimoCupo,
  semanaDeCupo,
  semanaLimiteCupos,
  transicionValida,
  type EstadoPropuestaDominio,
} from './propuestas.js';

/** T029: cupo semanal por teléfono, obra y semana de captura (D-61, FR-011, FR-019). */

const TOKEN = 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
const OTRO = 'BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB';
const OBRA = '00000000-0000-4000-8000-000000000100';
const OTRA_OBRA = '00000000-0000-4000-8000-000000000200';
const CLAVE = new Uint8Array(32).fill(7);

describe('FR-011 D-61: la semana sale de la captura en America/Lima', () => {
  it('FR-011: reusa lunesSemanaLima, no otra regla', () => {
    const f = new Date('2026-12-16T15:00:00Z');
    expect(semanaDeCupo(f)).toBe(lunesSemanaLima(f));
    expect(semanaDeCupo(f)).toBe('2026-12-14');
  });

  it('FR-011: el domingo 23:30 de Lima y el lunes 00:30 son semanas distintas', () => {
    const domingo = new Date('2026-12-21T04:30:00Z'); // domingo 23:30 en Lima
    const lunes = new Date('2026-12-21T05:30:00Z'); // lunes 00:30 en Lima
    expect(mismaSemanaLima(domingo, lunes)).toBe(false);
    expect(semanaDeCupo(domingo)).toBe('2026-12-14');
    expect(semanaDeCupo(lunes)).toBe('2026-12-21');
  });
});

describe('FR-019 D-61: identificador semanal del cupo', () => {
  it('FR-019: el mismo teléfono, obra y semana dan el mismo id', async () => {
    const a = await idAnonimoCupo(CLAVE, TOKEN, OBRA, '2026-12-14');
    const b = await idAnonimoCupo(CLAVE, TOKEN, OBRA, '2026-12-14');
    expect(a).toBe(b);
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  it('SC-004: otra obra, otra semana u otro teléfono dan otro id', async () => {
    const base = await idAnonimoCupo(CLAVE, TOKEN, OBRA, '2026-12-14');
    expect(await idAnonimoCupo(CLAVE, TOKEN, OTRA_OBRA, '2026-12-14')).not.toBe(base);
    expect(await idAnonimoCupo(CLAVE, TOKEN, OBRA, '2026-12-21')).not.toBe(base);
    expect(await idAnonimoCupo(CLAVE, OTRO, OBRA, '2026-12-14')).not.toBe(base);
  });

  it('FR-019: el id no contiene el token ni la obra', async () => {
    const id = await idAnonimoCupo(CLAVE, TOKEN, OBRA, '2026-12-14');
    expect(id).not.toContain(TOKEN);
    expect(id).not.toContain(OBRA);
  });

  it('D-07: usa el ámbito propuesta_semana, distinto del de opinión', async () => {
    const { identificadorRotativo } = await import('./identificador-rotativo.js');
    const propuesta = await idAnonimoCupo(CLAVE, TOKEN, OBRA, '2026-12-14');
    const opinion = await identificadorRotativo(
      CLAVE,
      TOKEN,
      'opinion_semana',
      `${OBRA}:2026-12-14`,
    );
    expect(propuesta).not.toBe(opinion);
  });
});

describe('FR-019: retención de los cupos', () => {
  it('borra lo anterior al lunes actual menos las semanas de retención', () => {
    const ahora = new Date('2026-12-16T15:00:00Z'); // semana del 2026-12-14
    expect(semanaLimiteCupos(ahora, 2)).toBe('2026-11-30');
    expect(semanaLimiteCupos(ahora, 1)).toBe('2026-12-07');
  });
});

describe('FR-006 D-64: transiciones de estado', () => {
  const todos: EstadoPropuestaDominio[] = [
    'reservada',
    'en_revision',
    'aprobada',
    'ajustada',
    'fusionada',
    'rechazada',
    'vencida',
  ];

  it('reservada pasa a en_revision o vence', () => {
    expect(transicionValida('reservada', 'en_revision')).toBe(true);
    expect(transicionValida('reservada', 'vencida')).toBe(true);
    expect(transicionValida('reservada', 'aprobada')).toBe(false);
  });

  it('en_revision llega a los cuatro estados finales de decisión', () => {
    for (const a of ['aprobada', 'ajustada', 'fusionada', 'rechazada'] as const) {
      expect(transicionValida('en_revision', a)).toBe(true);
    }
    expect(transicionValida('en_revision', 'vencida')).toBe(false);
  });

  it('ningún estado final vuelve atrás', () => {
    for (const final of ['aprobada', 'ajustada', 'fusionada', 'rechazada', 'vencida'] as const) {
      for (const a of todos) expect(transicionValida(final, a)).toBe(false);
    }
  });
});
