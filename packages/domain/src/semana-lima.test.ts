import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { lunesSemanaLima, mismaSemanaLima } from './semana-lima.js';

// Semana de lunes a domingo en America/Lima (003/research.md D-41; FR-006).
// El cambio de semana es a la medianoche de Lima (UTC−5), no a la de UTC.

describe('lunesSemanaLima (D-41, FR-006)', () => {
  it('FR-006: el lunes a medianoche de Lima abre la semana; un instante antes es la anterior', () => {
    expect(lunesSemanaLima(new Date('2026-12-14T04:59:59.999Z'))).toBe('2026-12-07');
    expect(lunesSemanaLima(new Date('2026-12-14T05:00:00.000Z'))).toBe('2026-12-14');
  });

  it('FR-006: el domingo termina a medianoche de Lima, no a la de UTC', () => {
    expect(lunesSemanaLima(new Date('2026-12-21T04:59:59.999Z'))).toBe('2026-12-14');
    expect(lunesSemanaLima(new Date('2026-12-21T05:00:00.000Z'))).toBe('2026-12-21');
    // Medianoche UTC del lunes todavía es domingo por la tarde en Lima.
    expect(lunesSemanaLima(new Date('2026-12-14T00:00:00.000Z'))).toBe('2026-12-07');
  });

  it('FR-006: el lunes es una fecha AAAA-MM-DD y cae en lunes del calendario de Lima', () => {
    const lunes = lunesSemanaLima(new Date('2026-12-16T18:00:00.000Z'));
    expect(lunes).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(lunes).toBe('2026-12-14');
    const [anio, mes, dia] = lunes.split('-').map(Number);
    expect(new Date(Date.UTC(anio ?? 0, (mes ?? 1) - 1, dia ?? 1)).getUTCDay()).toBe(1);
  });

  it('FR-006: el cambio de año sigue el lunes de Lima', () => {
    // 2027-01-01 es viernes. El lunes de esa semana es 2026-12-28.
    expect(lunesSemanaLima(new Date('2027-01-01T12:00:00.000Z'))).toBe('2026-12-28');
    expect(lunesSemanaLima(new Date('2027-01-04T04:59:59.999Z'))).toBe('2026-12-28');
    expect(lunesSemanaLima(new Date('2027-01-04T05:00:00.000Z'))).toBe('2027-01-04');
  });

  it('FR-006: dos instantes de la misma semana de Lima comparten el lunes', () => {
    const martes = new Date('2026-12-15T15:00:00.000Z');
    const domingo = new Date('2026-12-21T04:00:00.000Z');
    expect(mismaSemanaLima(martes, domingo)).toBe(true);
    expect(mismaSemanaLima(martes, new Date('2026-12-21T05:00:00.000Z'))).toBe(false);
  });

  it('FR-006: cualquier instante cae en el lunes de Lima de su semana', () => {
    fc.assert(
      fc.property(
        fc.date({
          min: new Date('2024-01-01T00:00:00Z'),
          max: new Date('2032-12-31T23:59:59Z'),
          noInvalidDate: true,
        }),
        (fecha) => {
          const lunes = lunesSemanaLima(fecha);
          expect(lunes).toMatch(/^\d{4}-\d{2}-\d{2}$/);
          const inicio = new Date(`${lunes}T05:00:00.000Z`);
          const fin = new Date(inicio.getTime() + 7 * 86_400_000);
          expect(fecha.getTime()).toBeGreaterThanOrEqual(inicio.getTime());
          expect(fecha.getTime()).toBeLessThan(fin.getTime());
          expect(lunesSemanaLima(inicio)).toBe(lunes);
          expect(lunesSemanaLima(new Date(fin.getTime() - 1))).toBe(lunes);
          expect(lunesSemanaLima(fin)).not.toBe(lunes);
        },
      ),
    );
  });
});
