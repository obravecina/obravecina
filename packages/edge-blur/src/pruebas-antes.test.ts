import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/**
 * T040: 002 FR-015. El difuminado es crítico (principio VIII): cada garantía de contrato
 * y cada FR de edge-blur tiene una prueba automática con su ID.
 */

const AQUI = dirname(fileURLToPath(import.meta.url));

const PRUEBAS: ReadonlyArray<{ archivo: string; ids: readonly string[] }> = [
  { archivo: 'cajas.test.ts', ids: ['FR-002'] },
  { archivo: 'mosaicos.test.ts', ids: ['FR-003', 'FR-017'] },
  { archivo: 'contrato.test.ts', ids: ['FR-002', 'FR-006', 'FR-007', 'FR-017'] },
  { archivo: 'modelos-reales.test.ts', ids: ['FR-001', 'FR-003'] },
  { archivo: 'metadatos.test.ts', ids: ['FR-006'] },
  { archivo: 'zonas-vecino.test.ts', ids: ['FR-005'] },
  { archivo: 'placas-bajo-meta.test.ts', ids: ['FR-018'] },
  { archivo: 'tamano.test.ts', ids: ['SC-007'] },
];

describe('002 FR-015: las pruebas del difuminado existen y citan su ID', () => {
  it('002 FR-015: cada prueba crítica de edge-blur está escrita y nombra el requisito', () => {
    for (const prueba of PRUEBAS) {
      const ruta = join(AQUI, prueba.archivo);
      expect(existsSync(ruta), prueba.archivo).toBe(true);
      const texto = readFileSync(ruta, 'utf8');
      for (const id of prueba.ids) {
        expect(texto, `${prueba.archivo} debe citar ${id}`).toContain(id);
      }
    }
  });
});
