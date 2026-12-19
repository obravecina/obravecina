import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { catalogo } from '../../packages/domain/src/configuracion/catalogo.js';
import {
  ARCHIVOS,
  archivosDesactualizados,
  sqlMigracion,
  sqlPrueba,
} from '../../tools/parametros/generar-migracion.js';

/**
 * Principio XIII y 001/research.md D-17: la migración de parametros_defecto y su prueba pgTAP
 * salen del catálogo. Si el catálogo cambia, hay que volver a generarlas
 * (`pnpm parametros:generar`), y la prueba pgTAP verifica que la base quedó igual.
 */
function leer(ruta: string): string {
  return readFileSync(new URL(`../../${ruta}`, import.meta.url), 'utf8');
}

describe('generador de parámetros', () => {
  it('la migración está al día con el catálogo', () => {
    expect(leer(ARCHIVOS.migracion)).toBe(sqlMigracion(catalogo));
  });

  it('la prueba pgTAP está al día con el catálogo', () => {
    expect(leer(ARCHIVOS.prueba)).toBe(sqlPrueba(catalogo));
  });

  it('la migración no usa SECURITY DEFINER ni da escritura a anon (principios III y XI)', () => {
    // Sin comentarios: solo cuenta el SQL que se ejecuta.
    const sql = sqlMigracion(catalogo).replace(/--.*$/gm, '').toLowerCase();
    expect(sql).not.toContain('security definer');
    expect(sql).not.toMatch(/grant[^;]*(insert|update|delete)[^;]*to[^;]*anon/);
    expect(sql).toContain('enable row level security');
  });

  it('--check: sin diferencias en el disco, y las detecta (sin escribir) cuando faltan', () => {
    const raiz = new URL('../../', import.meta.url);
    expect(archivosDesactualizados(catalogo, raiz)).toEqual([]);
    const vacia = pathToFileURL(`${mkdtempSync(`${tmpdir()}/parametros-`)}/`);
    expect(archivosDesactualizados(catalogo, vacia)).toEqual([ARCHIVOS.migracion, ARCHIVOS.prueba]);
  });

  it('la migración de la 008 es la 1 de 9 (research.md D-127)', () => {
    expect(ARCHIVOS.migracion).toBe('migrations/20261219006000_parametros_api_webhooks.sql');
  });
});
