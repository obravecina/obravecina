import { describe, expect, it } from 'vitest';
import { desplazar, type AreaGeoJson } from './geo.js';
import { areaNoCumple, evaluarLugar } from './propuestas.js';

/** T021: resultado de lugar con el margen de la precisión (D-60, FR-003, SC-002). */

const C = { lat: -12.0464, lng: -77.0428 };
const NO = desplazar(C, 0, 50);
const SE = desplazar(NO, 90, 50);
const SO = desplazar(C, 90, 50);
const AREA: AreaGeoJson = {
  type: 'Polygon',
  coordinates: [
    [
      [C.lng, C.lat],
      [SO.lng, SO.lat],
      [SE.lng, SE.lat],
      [NO.lng, NO.lat],
      [C.lng, C.lat],
    ],
  ],
};
// Borde oeste de la obra: el meridiano de C. Al oeste de él, fuera.
const alOeste = (m: number) => desplazar(desplazar(C, 0, 25), 270, m);

describe('FR-003 SC-002: evaluarLugar', () => {
  const base = { area: AREA, distanciaMaxM: 300 };

  it('FR-003: 250 m fuera con buen GPS es aceptable', () => {
    expect(evaluarLugar({ ...base, ubicacion: alOeste(250), precisionM: 5 })).toBe('aceptable');
  });

  it('FR-003: 350 m fuera es demasiado lejos', () => {
    expect(evaluarLugar({ ...base, ubicacion: alOeste(350), precisionM: 5 })).toBe(
      'demasiado_lejos',
    );
  });

  it('FR-003: dentro de la obra con buen GPS se rechaza', () => {
    expect(evaluarLugar({ ...base, ubicacion: desplazar(C, 45, 20), precisionM: 5 })).toBe(
      'dentro_de_la_obra',
    );
  });

  it('D-60: fuera pero con una precisión que cruza el borde es imprecisa', () => {
    expect(evaluarLugar({ ...base, ubicacion: alOeste(10), precisionM: 30 })).toBe(
      'ubicacion_imprecisa',
    );
  });

  it('D-60: cerca del límite de distancia, la precisión lo vuelve impreciso', () => {
    expect(evaluarLugar({ ...base, ubicacion: alOeste(290), precisionM: 30 })).toBe(
      'ubicacion_imprecisa',
    );
  });

  it('D-60: un GPS muy malo nunca acepta', () => {
    expect(evaluarLugar({ ...base, ubicacion: alOeste(100), precisionM: 5000 })).toBe(
      'ubicacion_imprecisa',
    );
  });

  it('D-60: un valor no numérico nunca acepta', () => {
    expect(evaluarLugar({ ...base, ubicacion: alOeste(100), precisionM: Number.NaN })).toBe(
      'ubicacion_imprecisa',
    );
  });
});

describe('FR-024 D-68: areaNoCumple', () => {
  it('FR-024: cumple, cae dentro o queda lejos del área nueva', () => {
    expect(areaNoCumple(alOeste(100), AREA, 300)).toBeNull();
    expect(areaNoCumple(desplazar(C, 45, 20), AREA, 300)).toBe('dentro');
    expect(areaNoCumple(alOeste(400), AREA, 300)).toBe('lejos');
  });

  it('FR-024: un área inválida nunca da por buena la propuesta', () => {
    const rota = { type: 'Polygon', coordinates: [] } as unknown as AreaGeoJson;
    expect(areaNoCumple(alOeste(100), rota, 300)).not.toBeNull();
  });
});
