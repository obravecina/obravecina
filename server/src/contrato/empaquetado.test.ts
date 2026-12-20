import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import eventos from './eventos.v1.schema.json' with { type: 'json' };
import openapi from './openapi.v1.json' with { type: 'json' };

/** T006, D-126: el contrato viaja dentro del paquete y se importa como JSON. */
describe('contrato empaquetado de la API v1', () => {
  it('el documento OpenAPI se importa como JSON y trae las rutas de la API', () => {
    expect(openapi.openapi).toMatch(/^3\.[01]/);
    expect(Object.keys(openapi.paths).length).toBeGreaterThan(0);
  });

  it('el esquema de eventos se importa como JSON', () => {
    expect(typeof eventos).toBe('object');
    expect(eventos).toHaveProperty('$schema');
  });

  it('la plantilla CSV tiene encabezado', () => {
    const csv = readFileSync(new URL('./plantilla-obras.csv', import.meta.url), 'utf8');
    expect(csv.split('\n')[0]?.split(',').length).toBeGreaterThan(1);
  });
});
