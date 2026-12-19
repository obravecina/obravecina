import { esObjetoFotoValido } from '../../ports/src/index.js';
import { describe, expect, it } from 'vitest';
import { claveReducida, objetoReducido } from './reducidas.js';

/** D-96, FR-018: claves de 128 bits y nombres de objeto de las versiones livianas. */
describe('claveReducida (FR-018, D-96)', () => {
  it('FR-018: da 22 caracteres base64url', () => {
    for (let i = 0; i < 50; i++) expect(claveReducida()).toMatch(/^[A-Za-z0-9_-]{22}$/);
  });

  it('FR-018: son distintas entre llamadas (128 bits)', () => {
    const claves = new Set(Array.from({ length: 1000 }, () => claveReducida()));
    expect(claves.size).toBe(1000);
  });

  it('FR-018: usa Web Crypto, no Math.random', () => {
    const original = Math.random;
    Math.random = () => {
      throw new Error('Math.random no debe usarse');
    };
    try {
      expect(claveReducida()).toHaveLength(22);
    } finally {
      Math.random = original;
    }
  });
});

describe('objetoReducido (FR-018, D-96)', () => {
  const clave = 'AbCdEfGhIjKlMnOpQrSt-_';

  it('FR-018: da reducidas/v-{clave}-{ancho}.webp', () => {
    expect(objetoReducido(clave, 480)).toBe(`reducidas/v-${clave}-480.webp`);
    expect(objetoReducido(clave, 1280)).toBe(`reducidas/v-${clave}-1280.webp`);
  });

  it('FR-018: pasa esObjetoFotoValido', () => {
    expect(esObjetoFotoValido(objetoReducido(clave, 480))).toBe(true);
    expect(esObjetoFotoValido(objetoReducido(claveReducida(), 1280))).toBe(true);
  });

  it('FR-018: no choca con reducidas/{uuid}-silueta.webp de la 001', () => {
    const silueta = 'reducidas/6f1c2d4e-1111-4222-8333-444455556666-silueta.webp';
    expect(objetoReducido(clave, 480)).not.toBe(silueta);
    expect(objetoReducido(clave, 480)).toMatch(/^reducidas\/v-/);
    expect(silueta).not.toMatch(/^reducidas\/v-/);
  });
});
