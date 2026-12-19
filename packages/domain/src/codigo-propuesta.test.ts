import { describe, expect, it } from 'vitest';
import {
  ALFABETO_CODIGO,
  codigoDesdeSecreto,
  generarSecretoSubida,
  hashSecretoSubida,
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

describe('FR-005 D-62: código derivado del secreto de subida', () => {
  const SECRETO = 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';

  it('FR-005: el mismo secreto da siempre el mismo código, de 12 caracteres del alfabeto', async () => {
    const a = await codigoDesdeSecreto(SECRETO);
    expect(a).toBe(await codigoDesdeSecreto(SECRETO));
    expect(a).toHaveLength(12);
    expect(normalizarCodigoPropuesta(a)).toBe(a);
  });

  it('FR-005: otro secreto da otro código', async () => {
    expect(await codigoDesdeSecreto(SECRETO)).not.toBe(
      await codigoDesdeSecreto('BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB'),
    );
  });

  it('D-62: el hash del secreto no es el del código ni contiene el secreto', async () => {
    const hash = await hashSecretoSubida(SECRETO);
    expect(hash).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(hash).not.toContain(SECRETO);
    expect(hash).not.toBe(await hashCodigoPropuesta(await codigoDesdeSecreto(SECRETO)));
  });

  it('D-62: el secreto generado tiene 43 caracteres base64url y no se repite', () => {
    const a = generarSecretoSubida();
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(a).not.toBe(generarSecretoSubida());
  });
});
