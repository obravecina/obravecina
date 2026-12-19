import { describe, expect, it } from 'vitest';
import {
  ALFABETO_CODIGO,
  formatearCodigoPropuesta,
  generarCodigoPropuesta,
  hashCodigoPropuesta,
  normalizarCodigoPropuesta,
} from './codigo-propuesta.js';

describe('código de propuesta', () => {
  it('FR-005: genera 12 caracteres del alfabeto sin ambiguos', () => {
    for (let i = 0; i < 200; i++) {
      const c = generarCodigoPropuesta();
      expect(c).toHaveLength(12);
      for (const ch of c) expect(ALFABETO_CODIGO).toContain(ch);
      expect(c).not.toMatch(/[01ILOU]/);
    }
  });

  it('FR-005: no repite códigos en una muestra', () => {
    const vistos = new Set(Array.from({ length: 500 }, generarCodigoPropuesta));
    expect(vistos.size).toBe(500);
  });

  it('FR-005: normaliza guiones, espacios y minúsculas; rechaza lo imposible', () => {
    expect(normalizarCodigoPropuesta('abcd-efgh-jkmn')).toBe('ABCDEFGHJKMN');
    expect(normalizarCodigoPropuesta(' ABCD EFGH JKMN ')).toBe('ABCDEFGHJKMN');
    expect(normalizarCodigoPropuesta('ABCD-EFGH-JKM')).toBeNull();
    expect(normalizarCodigoPropuesta('ABCD-EFGH-JKM0')).toBeNull();
    expect(normalizarCodigoPropuesta('')).toBeNull();
  });

  it('FR-005: se muestra en tres grupos', () => {
    expect(formatearCodigoPropuesta('ABCDEFGHJKMN')).toBe('ABCD-EFGH-JKMN');
  });

  it('FR-005: el hash es sha256 en base64url y no depende del formato', async () => {
    // sha256('ABCDEFGHJKMN') en base64url, calculado aparte.
    const esperado = '95h3bLTR5ZdbR-2U_MkTFLyNXGk1_1azPAOwjFI1aBg';
    expect(await hashCodigoPropuesta('ABCDEFGHJKMN')).toBe(esperado);
    expect(await hashCodigoPropuesta('abcd-efgh-jkmn')).toBe(esperado);
    expect(esperado).toHaveLength(43);
    await expect(hashCodigoPropuesta('corto')).rejects.toThrow();
  });
});
