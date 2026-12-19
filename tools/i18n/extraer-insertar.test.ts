import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { en } from '../../apps/web/src/i18n/en.js';
import { es } from '../../apps/web/src/i18n/es.js';
import { extraerInsertar, generarFuente } from './extraer-insertar.js';

describe('FR-012, principio IX: extracto de textos del marco insertable', () => {
  it('solo trae las claves insertar.* y las dos lenguas', () => {
    const extracto = extraerInsertar(es, en);
    expect(Object.keys(extracto).sort()).toEqual(['en', 'es']);
    expect(extracto.es['verObra']).toBe('Ver la obra completa');
    expect(extracto.en['reproductor.reproducir']).toBe('Play');
    expect(
      Object.keys(extracto.es).some((k) => k.startsWith('publica') || k.startsWith('panel')),
    ).toBe(false);
    expect(Object.keys(extracto.es).sort()).toEqual(Object.keys(extracto.en).sort());
  });

  it('falla si falta una clave en una de las lenguas', () => {
    expect(() =>
      extraerInsertar({ insertar: { a: 'uno', b: 'dos' } }, { insertar: { a: 'one' } }),
    ).toThrow(/faltan en en\.ts \[b\]/);
    expect(() =>
      extraerInsertar({ insertar: { a: 'uno' } }, { insertar: { a: 'one', c: 'three' } }),
    ).toThrow(/y en es\.ts \[c\]/);
  });

  it('genera una fuente TypeScript con ambos idiomas', () => {
    const fuente = generarFuente(extraerInsertar(es, en));
    expect(fuente).toContain('export const textos');
    expect(fuente).toContain('Ver la obra completa');
    expect(fuente).toContain('See the full work page');
  });

  it('textos.generados.ts está al día con los catálogos (corre `pnpm i18n:insertar`)', () => {
    const actual = readFileSync(
      resolve(process.cwd(), 'apps/web/src/insertar/textos.generados.ts'),
      'utf8',
    );
    expect(actual).toBe(generarFuente(extraerInsertar(es, en)));
  });
});
