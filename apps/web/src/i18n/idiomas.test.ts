import { describe, expect, it } from 'vitest';
import { detectarIdioma, urlConIdioma } from './idiomas.js';

describe('detectarIdioma (principio IX)', () => {
  it('usa español si el navegador está en español, en cualquier variante', () => {
    expect(detectarIdioma({ navegador: ['es-PE', 'en'] })).toBe('es');
    expect(detectarIdioma({ navegador: ['es'] })).toBe('es');
    expect(detectarIdioma({ navegador: ['ES-mx'] })).toBe('es');
  });

  it('usa inglés en cualquier otro caso', () => {
    expect(detectarIdioma({ navegador: ['en-US'] })).toBe('en');
    expect(detectarIdioma({ navegador: ['fr-FR', 'es-PE'] })).toBe('en');
    expect(detectarIdioma({ navegador: ['qu'] })).toBe('en');
    expect(detectarIdioma({ navegador: [] })).toBe('en');
  });

  it('respeta ?lang= por encima de todo', () => {
    expect(detectarIdioma({ consulta: 'en', guardado: 'es', navegador: ['es-PE'] })).toBe('en');
    expect(detectarIdioma({ consulta: 'es', guardado: 'en', navegador: ['en-US'] })).toBe('es');
    expect(detectarIdioma({ consulta: ' EN ', navegador: ['es'] })).toBe('en');
  });

  it('ignora un ?lang= inválido', () => {
    expect(detectarIdioma({ consulta: 'fr', navegador: ['es-PE'] })).toBe('es');
    expect(detectarIdioma({ consulta: '', navegador: ['en'] })).toBe('en');
  });

  it('respeta la elección guardada por encima del navegador', () => {
    expect(detectarIdioma({ guardado: 'es', navegador: ['en-US'] })).toBe('es');
    expect(detectarIdioma({ guardado: 'en', navegador: ['es-PE'] })).toBe('en');
  });

  it('ignora un valor guardado inválido', () => {
    expect(detectarIdioma({ guardado: 'toString', navegador: ['es'] })).toBe('es');
    expect(detectarIdioma({ guardado: 'de', navegador: [] })).toBe('en');
  });
});

describe('urlConIdioma', () => {
  it('agrega ?lang= sin tocar el resto de la URL', () => {
    expect(urlConIdioma('https://demo.example/obra?punto=3#mapa', 'en')).toBe(
      'https://demo.example/obra?punto=3&lang=en#mapa',
    );
  });

  it('reemplaza un ?lang= existente', () => {
    expect(urlConIdioma('https://demo.example/?lang=en', 'es')).toBe(
      'https://demo.example/?lang=es',
    );
  });
});
