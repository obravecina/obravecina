import { describe, expect, it } from 'vitest';
import {
  esMotivoRechazoPropuesta,
  MOTIVOS_RECHAZO_PROPUESTA,
} from './motivos-rechazo-propuesta.js';

describe('motivos de rechazo de propuestas', () => {
  it('FR-006: contiene exactamente los cinco motivos de D-71', () => {
    expect([...MOTIVOS_RECHAZO_PROPUESTA]).toEqual([
      'no_muestra_la_obra',
      'ya_existe_punto',
      'lugar_no_seguro',
      'lugar_privado',
      'otro',
    ]);
  });

  it('FR-006: acepta solo esos cinco y rechaza cualquier otro', () => {
    for (const m of MOTIVOS_RECHAZO_PROPUESTA) expect(esMotivoRechazoPropuesta(m)).toBe(true);
    for (const x of ['', 'duplicada', 'OTRO', 'borrosa_o_mal_encuadrada', ' otro'])
      expect(esMotivoRechazoPropuesta(x)).toBe(false);
  });
});
