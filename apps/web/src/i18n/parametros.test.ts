import { catalogo } from '@obravecina/domain';
import { describe, expect, it } from 'vitest';
import { en } from './en.js';
import { es } from './es.js';

/**
 * Principios IX y XIII: cada parámetro del catálogo tiene nombre y explicación en español y en
 * inglés (`parametros.<clave>.nombre` y `parametros.<clave>.ayuda`; contracts/pantallas.md).
 */
function texto(catalogoMensajes: object, ruta: string): unknown {
  return ruta
    .split('.')
    .reduce<unknown>(
      (nodo, parte) => (nodo as Record<string, unknown> | undefined)?.[parte],
      catalogoMensajes,
    );
}

describe('textos de los parámetros (principios IX y XIII)', () => {
  it.each(catalogo.map((p) => p.clave))('%s tiene nombre y ayuda en es y en', (clave) => {
    for (const mensajes of [es, en]) {
      for (const campo of ['nombre', 'ayuda']) {
        const valor = texto(mensajes, `parametros.${clave}.${campo}`);
        expect(typeof valor, `${clave}.${campo}`).toBe('string');
        expect((valor as string).trim()).not.toBe('');
      }
    }
  });

  it('el catálogo de mensajes no tiene parámetros que el catálogo del dominio no conozca', () => {
    const claves = new Set(catalogo.map((p) => p.clave));
    const sobran: string[] = [];
    for (const [grupo, hijos] of Object.entries(es.parametros)) {
      for (const clave of Object.keys(hijos)) {
        if (!claves.has(`${grupo}.${clave}`)) sobran.push(`${grupo}.${clave}`);
      }
    }
    expect(sobran).toEqual([]);
  });
});
