import { describe, expect, it } from 'vitest';
import { detectarIdioma } from './idiomas.js';

describe('detectarIdioma', () => {
  it('usa español si no hay nada que lo indique', () => {
    expect(detectarIdioma(null, [])).toBe('es');
  });

  it('usa español si el navegador pide un idioma que no tenemos', () => {
    expect(detectarIdioma(null, ['fr-FR', 'qu'])).toBe('es');
  });

  it('usa el primer idioma del navegador que tengamos', () => {
    expect(detectarIdioma(null, ['en-US', 'es-PE'])).toBe('en');
    expect(detectarIdioma(null, ['fr', 'es-PE', 'en'])).toBe('es');
    expect(detectarIdioma(null, ['EN-gb'])).toBe('en');
  });

  it('respeta la elección guardada por encima del navegador', () => {
    expect(detectarIdioma('es', ['en-US'])).toBe('es');
    expect(detectarIdioma('en', ['es-PE'])).toBe('en');
  });

  it('ignora un valor guardado inválido', () => {
    expect(detectarIdioma('toString', ['en'])).toBe('en');
    expect(detectarIdioma('de', [])).toBe('es');
  });
});
