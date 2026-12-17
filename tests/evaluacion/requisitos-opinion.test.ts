import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * FR-015 a FR-018 de la 003. La adopción queda fuera del MVP. El límite semanal y el filtro
 * de comentarios tienen pruebas automáticas que nombran su requisito (principio VIII).
 */

const raiz = join(import.meta.dirname, '../..');

function leer(rel: string): string {
  return readFileSync(join(raiz, rel), 'utf8');
}

describe('FR-015 FR-016 FR-017: adopción fuera del MVP', () => {
  it('FR-015 FR-016 FR-017: no hay tabla adopciones ni rutas /v1/adopciones', () => {
    const migraciones = readdirSync(join(raiz, 'migrations'))
      .filter((nombre) => nombre.endsWith('.sql'))
      .map((nombre) => leer(`migrations/${nombre}`))
      .join('\n');
    expect(migraciones).not.toMatch(/create table\s+public\.adopciones/i);
    const rutas = readdirSync(join(raiz, 'server/src/rutas'), { recursive: true })
      .filter((nombre) => String(nombre).endsWith('.ts'))
      .map((nombre) => leer(`server/src/rutas/${String(nombre)}`))
      .join('\n');
    expect(rutas).not.toContain('/v1/adopciones');
    expect(rutas).not.toMatch(/adopciones/);
  });
});

describe('FR-018: pruebas antes del límite semanal y del filtro', () => {
  it('FR-018: las pruebas de FR-006 y FR-008 existen y nombran su requisito', () => {
    const semanal = leer('packages/domain/src/opiniones.test.ts');
    const pg = leer('tests/db/opiniones.test.sql');
    const filtro = leer('packages/domain/src/filtro-datos-personales.test.ts');
    expect(semanal).toContain('FR-006');
    expect(pg).toContain('FR-006');
    expect(filtro).toContain('FR-008');
  });
});
