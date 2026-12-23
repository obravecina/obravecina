import { execFileSync } from 'node:child_process';
import { expect, it } from 'vitest';

it('FR-013 SC-006 solo el mapa de demostración está en Git', () => {
  const archivos = execFileSync('git', ['ls-files', '-z', '*.pmtiles'], { encoding: 'utf8' });
  expect(archivos.split('\0').filter(Boolean)).toEqual([
    'apps/web/public/mapas/demostracion.pmtiles',
  ]);
});
