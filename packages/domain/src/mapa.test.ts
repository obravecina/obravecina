import { describe, expect, it } from 'vitest';
import { leerBbox, MAPA_PUNTOS_MAX, puntoEnBbox } from './mapa.js';

describe('bbox del mapa (T059)', () => {
  it('acepta un rectángulo válido y rechaza uno inválido', () => {
    expect(leerBbox('-77.04,-12.11,-77.02,-12.09')).toEqual({
      oeste: -77.04,
      sur: -12.11,
      este: -77.02,
      norte: -12.09,
    });
    for (const malo of [
      undefined,
      '',
      '1,2,3',
      'oeste,sur,este,norte',
      '-77.04,-12.11,-77.02,91',
      '-181,-12.11,-77.02,-12.09',
      '-77.02,-12.11,-77.04,-12.09',
      '-77.04,-12.09,-77.02,-12.11',
      '-77.04,-12.11,-77.02,-12.09,0',
    ]) {
      expect(leerBbox(malo), String(malo)).toBeUndefined();
    }
  });

  it('incluye los bordes y el tope del contrato es 500', () => {
    const bbox = leerBbox('-77.04,-12.11,-77.02,-12.09');
    if (!bbox) throw new Error('bbox de prueba inválido');
    expect(puntoEnBbox({ lat: -12.11, lng: -77.04 }, bbox)).toBe(true);
    expect(puntoEnBbox({ lat: -12.05, lng: -77.03 }, bbox)).toBe(false);
    expect(MAPA_PUNTOS_MAX).toBe(500);
  });
});
