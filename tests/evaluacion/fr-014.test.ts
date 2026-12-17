import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { modelosVigentes, versionDetectores } from '../../packages/edge-blur/src/manifiesto.js';

/**
 * T040: FR-014 de la 002. El conjunto de 200 fotos vive fuera del repositorio (D-39).
 * Sin esa carpeta, la medición falla cerrada. El resultado queda atado a la versión de los
 * detectores. T037 (comando `pnpm evaluacion`) espera las fotos privadas.
 */

const AQUI = dirname(fileURLToPath(import.meta.url));
const RAIZ = join(AQUI, '../..');
const EVALUACION = join(RAIZ, 'tools/evaluacion');

describe('002 FR-014: evaluación reproducible y fuera del repositorio', () => {
  it('002 FR-014: sin la carpeta privada de evaluación la medición falla y no inventa cobertura', () => {
    const r = spawnSync('pnpm', ['evaluacion:muestra'], {
      cwd: RAIZ,
      encoding: 'utf8',
      env: { ...process.env, OBRAVECINA_EVALUACION_MUESTRA: '' },
    });
    const salida = `${r.stdout}\n${r.stderr}`;
    expect(r.status).not.toBe(0);
    expect(salida).toMatch(/Falta la muestra|OBRAVECINA_EVALUACION_MUESTRA/);
    expect(salida).not.toMatch(/coberturaPorPlacaLegible/);
  });

  it('002 FR-014: tools/evaluacion no guarda fotos de evaluación', () => {
    const nombres = readdirSync(EVALUACION);
    expect(nombres.some((n) => /\.(jpe?g|png|webp|heic)$/i.test(n))).toBe(false);
  });

  it('002 FR-014: el resultado se ata a la versión vigente de los detectores', () => {
    const version = versionDetectores();
    expect(version.length).toBeGreaterThan(0);
    for (const modelo of modelosVigentes) {
      expect(version).toContain(modelo.nombre);
      expect(version).toContain(modelo.version);
      expect(modelo.sha256).toMatch(/^[0-9a-f]{64}$/);
    }
  });
});
