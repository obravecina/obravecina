import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { ALFABETO_CODIGO, hashCodigoPropuesta } from './codigo-propuesta.js';
import {
  formatearCodigoCaso,
  generarCodigoCaso,
  hashCodigoCaso,
  LARGO_CODIGO_CASO,
  normalizarCodigoCaso,
} from './codigo-caso.js';

// Código de caso (006 FR-002, SC-006; research.md D-72).

const caracter = fc.constantFrom(...ALFABETO_CODIGO.split(''));
const codigo = fc.array(caracter, { minLength: 12, maxLength: 12 }).map((c) => c.join(''));

describe('código de caso', () => {
  it('FR-002: genera 12 caracteres del alfabeto sin sesgo ni ambiguos', () => {
    expect(LARGO_CODIGO_CASO).toBe(12);
    const conteo = new Map<string, number>();
    for (let i = 0; i < 2000; i++) {
      const c = generarCodigoCaso();
      expect(c).toHaveLength(12);
      expect(c).not.toMatch(/[01ILOU]/);
      for (const ch of c) {
        expect(ALFABETO_CODIGO).toContain(ch);
        conteo.set(ch, (conteo.get(ch) ?? 0) + 1);
      }
    }
    // Sin sesgo: cada letra aparece cerca de 24000 / 30 = 800 veces.
    for (const letra of ALFABETO_CODIGO) {
      expect(conteo.get(letra) ?? 0).toBeGreaterThan(600);
      expect(conteo.get(letra) ?? 0).toBeLessThan(1000);
    }
  }, 30_000);

  it('FR-002: normaliza sin guiones ni espacios y en mayúsculas (propiedad)', () => {
    fc.assert(
      fc.property(codigo, (c) => {
        const mostrado = formatearCodigoCaso(c);
        expect(mostrado).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
        expect(normalizarCodigoCaso(mostrado)).toBe(c);
        expect(normalizarCodigoCaso(mostrado.toLowerCase())).toBe(c);
        expect(normalizarCodigoCaso(` ${mostrado.replaceAll('-', ' ')} `)).toBe(c);
      }),
    );
  });

  it('FR-002: rechaza lo que no es un código posible', () => {
    expect(normalizarCodigoCaso('')).toBeNull();
    expect(normalizarCodigoCaso('ABCD-EFGH-JKM')).toBeNull();
    expect(normalizarCodigoCaso('ABCD-EFGH-JKM0')).toBeNull();
    expect(normalizarCodigoCaso('ABCD-EFGH-JKMNP')).toBeNull();
  });

  it('FR-002: el hash es de 43 caracteres base64url y no depende del formato', async () => {
    await fc.assert(
      fc.asyncProperty(codigo, async (c) => {
        const h = await hashCodigoCaso(c);
        expect(h).toMatch(/^[A-Za-z0-9_-]{43}$/);
        expect(await hashCodigoCaso(formatearCodigoCaso(c).toLowerCase())).toBe(h);
      }),
      { numRuns: 50 },
    );
    await expect(hashCodigoCaso('corto')).rejects.toThrow();
  });

  it('FR-002: el prefijo codigo-caso da un hash distinto del de una propuesta con el mismo texto', async () => {
    const c = 'ABCDEFGHJKMN';
    expect(await hashCodigoCaso(c)).not.toBe(await hashCodigoPropuesta(c));
  });

  it('SC-006: un millón de intentos al azar no adivina ningún código válido', () => {
    const objetivo = generarCodigoCaso();
    let aciertos = 0;
    for (let i = 0; i < 1_000_000; i++) {
      if (generarCodigoCaso() === objetivo) aciertos++;
    }
    expect(aciertos).toBe(0);
  }, 120_000);
});
