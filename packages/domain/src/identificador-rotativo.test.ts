import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  aBase64Url,
  esTokenDispositivo,
  identificadorRotativo,
  periodoDia,
  periodoSemana,
} from './identificador-rotativo.js';

// Identificadores anónimos que rotan (001/research.md D-07; 001 FR-017, 003 FR-006, 005 FR-011).

const bytes32 = fc.uint8Array({ minLength: 32, maxLength: 32 });
const token = bytes32.map(aBase64Url);
const ambito = fc.constantFrom(
  'captura_dia',
  'opinion_semana',
  'propuesta_semana',
  'huella_red_dia',
  'caso_dia',
) as fc.Arbitrary<
  'captura_dia' | 'opinion_semana' | 'propuesta_semana' | 'huella_red_dia' | 'caso_dia'
>;
const periodo = fc
  .date({
    min: new Date('2026-01-01T00:00:00Z'),
    max: new Date('2030-12-31T00:00:00Z'),
    noInvalidDate: true,
  })
  .map((d) => d.toISOString().slice(0, 10));

describe('identificadorRotativo (FR-017, D-07)', () => {
  it('FR-017: el mismo token, ámbito, periodo y clave dan el mismo id', async () => {
    await fc.assert(
      fc.asyncProperty(bytes32, token, ambito, periodo, async (clave, t, a, p) => {
        expect(await identificadorRotativo(clave, t, a, p)).toBe(
          await identificadorRotativo(clave, t, a, p),
        );
      }),
    );
  });

  it('FR-017: periodos distintos dan ids distintos, con su clave o con la misma', async () => {
    await fc.assert(
      fc.asyncProperty(
        bytes32,
        bytes32,
        token,
        ambito,
        periodo,
        periodo,
        async (c1, c2, t, a, p1, p2) => {
          fc.pre(p1 !== p2);
          const id1 = await identificadorRotativo(c1, t, a, p1);
          expect(await identificadorRotativo(c2, t, a, p2)).not.toBe(id1);
          expect(await identificadorRotativo(c1, t, a, p2)).not.toBe(id1);
        },
      ),
    );
  });

  it('FR-017: sin la clave del periodo no se puede rehacer el id', async () => {
    await fc.assert(
      fc.asyncProperty(bytes32, bytes32, token, ambito, periodo, async (c1, c2, t, a, p) => {
        fc.pre(c1.some((b, i) => b !== c2[i]));
        expect(await identificadorRotativo(c1, t, a, p)).not.toBe(
          await identificadorRotativo(c2, t, a, p),
        );
      }),
    );
  });

  it('FR-017: tokens distintos dan ids distintos, y ámbitos distintos también', async () => {
    await fc.assert(
      fc.asyncProperty(bytes32, token, token, periodo, async (clave, t1, t2, p) => {
        fc.pre(t1 !== t2);
        expect(await identificadorRotativo(clave, t1, 'captura_dia', p)).not.toBe(
          await identificadorRotativo(clave, t2, 'captura_dia', p),
        );
        expect(await identificadorRotativo(clave, t1, 'captura_dia', p)).not.toBe(
          await identificadorRotativo(clave, t1, 'opinion_semana', p),
        );
      }),
    );
  });

  it('FR-017: el id nunca contiene el token ni un trozo largo de él', async () => {
    await fc.assert(
      fc.asyncProperty(bytes32, token, ambito, periodo, async (clave, t, a, p) => {
        const id = await identificadorRotativo(clave, t, a, p);
        expect(id).toMatch(/^[A-Za-z0-9_-]{43}$/);
        for (let i = 0; i + 8 <= t.length; i += 4) expect(id).not.toContain(t.slice(i, i + 8));
      }),
    );
  });

  it('FR-017: rechaza una clave que no tiene 32 bytes y un token mal formado', async () => {
    const clave = new Uint8Array(32);
    const t = aBase64Url(new Uint8Array(32).fill(7));
    await expect(
      identificadorRotativo(new Uint8Array(16), t, 'captura_dia', '2026-12-15'),
    ).rejects.toThrow();
    await expect(
      identificadorRotativo(clave, 'corto', 'captura_dia', '2026-12-15'),
    ).rejects.toThrow();
    await expect(
      identificadorRotativo(clave, `${t}=`, 'captura_dia', '2026-12-15'),
    ).rejects.toThrow();
    await expect(identificadorRotativo(clave, t, 'captura_dia', '')).rejects.toThrow();
    expect(esTokenDispositivo(t)).toBe(true);
    expect(esTokenDispositivo('x'.repeat(42))).toBe(false);
  });
});

describe('periodos en la zona horaria del país', () => {
  it('el día cambia a la medianoche de Lima, no a la de UTC', () => {
    expect(periodoDia(new Date('2026-12-16T04:59:59Z'), 'America/Lima')).toBe('2026-12-15');
    expect(periodoDia(new Date('2026-12-16T05:00:00Z'), 'America/Lima')).toBe('2026-12-16');
  });

  it('la semana es la ISO 8601 de la fecha local', () => {
    expect(periodoSemana(new Date('2026-12-14T05:00:00Z'), 'America/Lima')).toBe('2026-W51');
    expect(periodoSemana(new Date('2026-12-14T04:59:59Z'), 'America/Lima')).toBe('2026-W50');
    expect(periodoSemana(new Date('2027-01-01T12:00:00Z'), 'America/Lima')).toBe('2026-W53');
    expect(periodoSemana(new Date('2026-01-01T12:00:00Z'), 'America/Lima')).toBe('2026-W01');
  });
});

describe('FR-014 D-74: ámbito caso_dia', () => {
  it('FR-014: el mismo teléfono y día dan el mismo id, y otro día o ámbito dan otro', async () => {
    const clave = new Uint8Array(32).fill(7);
    const t = aBase64Url(new Uint8Array(32).fill(9));
    const a = await identificadorRotativo(clave, t, 'caso_dia', '2026-12-18');
    expect(a).toBe(await identificadorRotativo(clave, t, 'caso_dia', '2026-12-18'));
    expect(a).not.toBe(await identificadorRotativo(clave, t, 'caso_dia', '2026-12-19'));
    expect(a).not.toBe(await identificadorRotativo(clave, t, 'captura_dia', '2026-12-18'));
    expect(a).not.toContain(t);
  });
});
