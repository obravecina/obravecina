import { catalogo } from '@obravecina/domain';
import { describe, expect, it } from 'vitest';
import { en } from './en.js';
import { es } from './es.js';

/** Principios IX y XIII: cada parámetro del catálogo se explica en español y en inglés. */
function texto(catalogoMensajes: object, ruta: string): unknown {
  return ruta
    .split('.')
    .reduce<unknown>(
      (nodo, parte) => (nodo as Record<string, unknown> | undefined)?.[parte],
      catalogoMensajes,
    );
}

describe('textos de los parámetros (principios IX y XIII)', () => {
  it.each(catalogo.map((p) => p.clave))('%s tiene explicación en es y en', (clave) => {
    for (const mensajes of [es, en]) {
      const valor = texto(mensajes, `parametros.${clave}`);
      expect(typeof valor).toBe('string');
      expect((valor as string).trim()).not.toBe('');
    }
  });
});
