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

  it('cada texto usa las mismas variables {{…}} en los dos idiomas', () => {
    const variables = (texto: string) =>
      [...texto.matchAll(/\{\{\s*(\w+)\s*\}\}/g)].map((m) => m[1]).sort();
    const porClave = (objeto: object, prefijo = ''): [string, string][] =>
      Object.entries(objeto).flatMap(([clave, valor]) =>
        typeof valor === 'string'
          ? [[`${prefijo}${clave}`, valor] as [string, string]]
          : porClave(valor as object, `${prefijo}${clave}.`),
      );
    const ingles = new Map(porClave(en));
    for (const [clave, texto] of porClave(es)) {
      expect(variables(ingles.get(clave) ?? ''), clave).toEqual(variables(texto));
    }
  });

  it('FR-019: el aviso de privacidad dice cuánto espera la ubicación en la cola', () => {
    expect(es.privacidad.aviso.cola).toContain('{{horas}}');
    expect(en.privacidad.aviso.cola).toContain('{{horas}}');
  });
});
