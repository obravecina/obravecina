import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { numeroVigente } from './configuracion/index.js';
import {
  DisparadorEstable,
  ESTABLE_MS,
  UMBRAL_COINCIDENCIA,
  alineado,
  finDeRetencionClaveDia,
  manualDisponible,
  modoDeGuia,
  validarCapturadaEn,
  type LecturaGuia,
} from './captura.js';

/**
 * T035: reglas de la captura guiada (001 FR-006, FR-007, FR-009, FR-010, FR-016 y FR-018;
 * research.md D-17 y D-21). Las tolerancias y los plazos salen del catálogo; el umbral de la
 * silueta y los 500 ms son constantes técnicas.
 */

const tolerancias = {
  rumboGrados: numeroVigente('captura.tolerancia_rumbo_grados'),
  inclinacionGrados: numeroVigente('captura.tolerancia_inclinacion_grados'),
};
const referencia = { rumbo: 350, inclinacion: 5 };
const HORA_MS = 3_600_000;

describe('modo de guía (FR-006, FR-008, FR-010, FR-016)', () => {
  it.each([
    [{ brujula: true, inclinacion: true, silueta: true }, 'completa'],
    [{ brujula: true, inclinacion: false, silueta: true }, 'completa'],
    [{ brujula: false, inclinacion: true, silueta: true }, 'solo_silueta'],
    [{ brujula: false, inclinacion: false, silueta: true }, 'solo_silueta'],
    [{ brujula: true, inclinacion: true, silueta: false }, 'sin_silueta'],
    [{ brujula: false, inclinacion: true, silueta: false }, 'manual'],
    [{ brujula: false, inclinacion: false, silueta: false }, 'manual'],
  ] as const)('FR-006 FR-016: %o da %s', (disponibles, modo) => {
    expect(modoDeGuia(disponibles)).toBe(modo);
  });
});

describe('alineación (FR-007)', () => {
  const buena: LecturaGuia = { rumbo: 355, inclinacion: 7, coincidencia: UMBRAL_COINCIDENCIA };

  it('FR-007: completa exige rumbo, inclinación y silueta', () => {
    expect(alineado('completa', buena, referencia, tolerancias)).toBe(true);
    expect(
      alineado(
        'completa',
        { ...buena, rumbo: (350 + tolerancias.rumboGrados + 1) % 360 },
        referencia,
        tolerancias,
      ),
    ).toBe(false);
    expect(
      alineado(
        'completa',
        { ...buena, inclinacion: 5 + tolerancias.inclinacionGrados + 1 },
        referencia,
        tolerancias,
      ),
    ).toBe(false);
    expect(
      alineado(
        'completa',
        { ...buena, coincidencia: UMBRAL_COINCIDENCIA - 0.01 },
        referencia,
        tolerancias,
      ),
    ).toBe(false);
  });

  it('FR-007: el rumbo se compara por el lado corto del círculo', () => {
    const cruzaElCero = (referencia.rumbo + tolerancias.rumboGrados) % 360;
    expect(cruzaElCero).toBeLessThan(referencia.rumbo);
    expect(
      alineado('sin_silueta', { rumbo: cruzaElCero, inclinacion: 5 }, referencia, tolerancias),
    ).toBe(true);
  });

  it('FR-008: solo silueta no mira el rumbo', () => {
    expect(
      alineado('solo_silueta', { coincidencia: 0.99, inclinacion: 5 }, referencia, tolerancias),
    ).toBe(true);
    expect(alineado('solo_silueta', { coincidencia: 0.1 }, referencia, tolerancias)).toBe(false);
  });

  it('FR-010: sin silueta usa el rumbo y la inclinación de referencia', () => {
    expect(alineado('sin_silueta', { rumbo: 350, inclinacion: 5 }, referencia, tolerancias)).toBe(
      true,
    );
    expect(alineado('sin_silueta', { inclinacion: 5 }, referencia, tolerancias)).toBe(false);
  });

  it('FR-007: si falta la lectura que el modo exige, no está alineado', () => {
    expect(alineado('completa', { rumbo: 350, inclinacion: 5 }, referencia, tolerancias)).toBe(
      false,
    );
  });

  it('el modo manual nunca dispara solo', () => {
    expect(alineado('manual', buena, referencia, tolerancias)).toBe(false);
  });
});

describe('disparo estable (FR-007)', () => {
  it(`FR-007: dispara solo después de ${ESTABLE_MS} ms seguidos de alineación`, () => {
    const d = new DisparadorEstable();
    expect(d.actualizar(1000, true)).toBe(false);
    expect(d.actualizar(1000 + ESTABLE_MS - 1, true)).toBe(false);
    expect(d.actualizar(1000 + ESTABLE_MS, true)).toBe(true);
  });

  it('FR-007: una pérdida de alineación reinicia la cuenta', () => {
    const d = new DisparadorEstable();
    d.actualizar(0, true);
    d.actualizar(ESTABLE_MS - 10, false);
    expect(d.actualizar(ESTABLE_MS + 10, true)).toBe(false);
    expect(d.actualizar(2 * ESTABLE_MS + 10, true)).toBe(true);
  });

  it('FR-007: nunca dispara antes de tiempo, cualquiera sea la secuencia', () => {
    fc.assert(
      fc.property(
        fc.array(fc.tuple(fc.integer({ min: 1, max: 200 }), fc.boolean()), { maxLength: 60 }),
        (pasos) => {
          const d = new DisparadorEstable();
          let t = 0;
          let desde: number | undefined;
          for (const [dt, ok] of pasos) {
            t += dt;
            if (!ok) desde = undefined;
            else desde ??= t;
            const disparo = d.actualizar(t, ok);
            if (disparo) expect(desde !== undefined && t - desde >= ESTABLE_MS).toBe(true);
          }
        },
      ),
    );
  });
});

describe('disparo manual (FR-009)', () => {
  const plazoS = numeroVigente('captura.disparo_manual_tras_s');

  it(`FR-009: aparece a los ${plazoS} s de cámara activa, no antes`, () => {
    expect(manualDisponible(0, plazoS * 1000 - 1, plazoS)).toBe(false);
    expect(manualDisponible(0, plazoS * 1000, plazoS)).toBe(true);
  });

  it('FR-009: sin cámara activa no aparece', () => {
    expect(manualDisponible(undefined, 10 * plazoS * 1000, plazoS)).toBe(false);
  });
});

describe('momento de la captura (FR-018)', () => {
  const maxHoras = numeroVigente('captura.envio_pendiente_max_horas');
  const ahora = new Date('2026-12-15T15:00:00Z');

  it('FR-018: acepta una captura dentro del plazo', () => {
    const capturadaEn = new Date(ahora.getTime() - maxHoras * HORA_MS + 1000);
    expect(validarCapturadaEn(capturadaEn, ahora, maxHoras)).toBe('ok');
  });

  it(`FR-018: vence a las ${maxHoras} h`, () => {
    const capturadaEn = new Date(ahora.getTime() - maxHoras * HORA_MS);
    expect(validarCapturadaEn(capturadaEn, ahora, maxHoras)).toBe('vencida');
  });

  it('rechaza una captura en el futuro, con tolerancia para el reloj del teléfono', () => {
    expect(validarCapturadaEn(new Date(ahora.getTime() + 60_000), ahora, maxHoras)).toBe('ok');
    expect(validarCapturadaEn(new Date(ahora.getTime() + HORA_MS), ahora, maxHoras)).toBe('futura');
    expect(validarCapturadaEn(new Date(Number.NaN), ahora, maxHoras)).toBe('futura');
  });
});

describe('retención de la clave del día (FR-017, D-07)', () => {
  it('la clave del día vive hasta que la última foto de ese día pueda llegar desde la cola', () => {
    const maxHoras = numeroVigente('captura.envio_pendiente_max_horas');
    // 23:59 en Lima (UTC−5) del 15: el fin del día local es el 16 a las 05:00 UTC.
    const fin = finDeRetencionClaveDia('2026-12-15', 'America/Lima');
    const finDelDia = new Date('2026-12-16T05:00:00Z').getTime();
    expect(fin.getTime()).toBeGreaterThan(finDelDia + maxHoras * HORA_MS);
  });
});
