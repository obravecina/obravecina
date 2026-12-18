import { describe, expect, it } from 'vitest';
import { esMotivoRechazo, MOTIVOS_RECHAZO } from './motivos-rechazo.js';

describe('T026 motivos de rechazo de fotos (FR-008)', () => {
  it('FR-008: contiene exactamente los cinco códigos, incluido borrosa_o_mal_encuadrada', () => {
    expect([...MOTIVOS_RECHAZO]).toEqual([
      'no_muestra_la_obra',
      'datos_personales_visibles',
      'contenido_inapropiado',
      'duplicada',
      'borrosa_o_mal_encuadrada',
    ]);
    expect(MOTIVOS_RECHAZO).toHaveLength(5);
  });

  it('FR-008: acepta solo los cinco códigos y rechaza cualquier otro', () => {
    for (const motivo of MOTIVOS_RECHAZO) {
      expect(esMotivoRechazo(motivo)).toBe(true);
    }
    for (const invalido of [
      '',
      'otro',
      'borrosa',
      'spam',
      'NO_MUESTRA_LA_OBRA',
      'duplicada ',
      'datos_personales',
    ]) {
      expect(esMotivoRechazo(invalido)).toBe(false);
    }
  });
});
