import { describe, expect, it } from 'vitest';
import { detectarIdioma } from './idioma.js';

// Detección de idioma sin IA (006 FR-005, SC-004; research.md D-76).
describe('detectarIdioma', () => {
  it.each([
    '¿Cuándo termina la obra de mi calle?',
    'cuando termina la obra',
    'Quiero saber el costo de la obra y quién la construye',
    'hay ruido en la noche, es normal?',
    '¿Hasta qué hora trabajan?',
  ])('FR-005: %s es español', (texto) => {
    expect(detectarIdioma(texto)).toBe('es');
  });

  it.each([
    'When will the work on my street finish?',
    'How much does the project cost?',
    'who is the contractor for this work',
    'Is the street closed tomorrow?',
    'What will be built here',
  ])('FR-005: %s es inglés', (texto) => {
    expect(detectarIdioma(texto)).toBe('en');
  });

  it.each(['', '   ', '12345', '!!!', 'Wann endet die Baustelle?', '工事はいつ終わりますか'])(
    'SC-004: %j es otro idioma o no se puede saber',
    (texto) => {
      expect(detectarIdioma(texto)).toBe('otro');
    },
  );

  it('FR-005: un empate entre idiomas da otro', () => {
    expect(detectarIdioma('obra work')).toBe('otro');
  });
});
