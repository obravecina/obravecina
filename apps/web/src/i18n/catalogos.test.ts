import { describe, expect, it } from 'vitest';
import { en } from './en.js';
import { es } from './es.js';

function claves(objeto: object, prefijo = ''): string[] {
  return Object.entries(objeto).flatMap(([clave, valor]) =>
    typeof valor === 'string'
      ? [`${prefijo}${clave}`]
      : claves(valor as object, `${prefijo}${clave}.`),
  );
}

function valores(objeto: object): string[] {
  return Object.values(objeto).flatMap((v) => (typeof v === 'string' ? [v] : valores(v as object)));
}

describe('catálogos de mensajes (principio IX)', () => {
  it('el inglés tiene exactamente las mismas claves que el español', () => {
    expect(claves(en).sort()).toEqual(claves(es).sort());
  });

  it('ningún texto está vacío', () => {
    for (const texto of [...valores(es), ...valores(en)]) expect(texto.trim()).not.toBe('');
  });
});
