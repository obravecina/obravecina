import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { marcaDuplicado } from '../../packages/domain/src/propuestas.js';

/** SC-003 (005): el conjunto de evaluación de T005 marca al menos el 95% de los duplicados. */

const AQUI = dirname(fileURLToPath(import.meta.url));
const CONJUNTO = JSON.parse(
  readFileSync(join(AQUI, '../../tools/evaluacion/duplicados-propuestas.json'), 'utf8'),
) as {
  reglas: { distanciaMaxM: number; rumboMaxGrados: number };
  pares: {
    id: string;
    duplicado: boolean;
    punto: { lat: number; lng: number; rumbo: number };
    propuesta: { lat: number; lng: number; rumbo: number };
  }[];
};

describe('SC-003 FR-004: conjunto de evaluación de duplicados', () => {
  const params = {
    distanciaM: CONJUNTO.reglas.distanciaMaxM,
    rumboGrados: CONJUNTO.reglas.rumboMaxGrados,
  };
  const marca = (p: (typeof CONJUNTO.pares)[number]) =>
    marcaDuplicado({ id: 'nueva', ...p.propuesta }, [{ id: p.id, ...p.punto }], [], params);

  it('SC-003: marca al menos el 95% de los duplicados reales', () => {
    const reales = CONJUNTO.pares.filter((p) => p.duplicado);
    const marcados = reales.filter((p) => marca(p) !== undefined);
    expect(reales.length).toBeGreaterThan(0);
    expect(marcados.length / reales.length).toBeGreaterThanOrEqual(0.95);
  });

  it('SC-003: no marca los pares que no son duplicados', () => {
    const otros = CONJUNTO.pares.filter((p) => !p.duplicado);
    expect(otros.filter((p) => marca(p) !== undefined)).toEqual([]);
  });
});
