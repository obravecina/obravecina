import { codigosDePaises, perfilDe } from '@obravecina/domain/paises';
import { describe, expect, it } from 'vitest';
import { en } from './en.js';
import { es } from './es.js';

/** FR-015, principio IX: cada servicio de emergencia de un perfil de país tiene su nombre en es y en. */
function texto(catalogo: object, ruta: string): unknown {
  return ruta
    .split('.')
    .reduce<unknown>(
      (nodo, parte) => (nodo as Record<string, unknown> | undefined)?.[parte],
      catalogo,
    );
}

describe('textos de los perfiles de país (FR-015)', () => {
  it.each(codigosDePaises())('%s: sus servicios de emergencia están en es y en', (codigo) => {
    for (const { servicio } of perfilDe(codigo).emergencias) {
      for (const catalogo of [es, en]) {
        const valor = texto(catalogo, servicio);
        expect(typeof valor, servicio).toBe('string');
        expect((valor as string).trim(), servicio).not.toBe('');
      }
    }
  });
});
