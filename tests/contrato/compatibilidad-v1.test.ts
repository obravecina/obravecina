/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-non-null-assertion -- las pruebas recorren y mutan el JSON del contrato sin tipos propios */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { compararContratos } from '../../tools/contrato/compatibilidad.js';

/**
 * 008 T098 (FR-019, US5 escenario 3): el documento vigente no rompe lo que ya está congelado en
 * `openapi.v1.base.json`, y cada tipo de cambio incompatible se detecta.
 */

type Doc = {
  paths: Record<string, Record<string, any>>;
  components: { schemas: Record<string, any> };
};
const leer = (n: string): Doc =>
  JSON.parse(readFileSync(new URL(`../../server/src/contrato/${n}`, import.meta.url), 'utf8'));
const base = () => leer('openapi.v1.base.json');
const copia = (): Doc => structuredClone(base());

describe('compatibilidad del contrato v1 (FR-019)', () => {
  it('el documento vigente es compatible con la copia congelada', () => {
    expect(compararContratos(base(), leer('openapi.v1.json'))).toEqual([]);
  });

  it('agregar rutas, campos opcionales y valores de enum sigue siendo compatible', () => {
    const d = copia();
    d.paths['/nueva'] = { get: { responses: { '200': { description: 'ok' } } } };
    d.components.schemas['ResultadoGuardar'].properties['extra'] = { type: 'string' };
    d.components.schemas['EstadoObra'].enum.push('nuevo');
    expect(compararContratos(base(), d)).toEqual([]);
  });

  it('detecta una ruta quitada', () => {
    const d = copia();
    delete d.paths['/suscripciones/{id}/rotar-secreto'];
    expect(compararContratos(base(), d).join('\n')).toMatch(/se quitó la ruta/);
  });

  it('detecta una operación quitada', () => {
    const d = copia();
    delete d.paths['/suscripciones']!['post'];
    expect(compararContratos(base(), d).join('\n')).toMatch(
      /POST \/suscripciones: se quitó la operación/,
    );
  });

  it('detecta una respuesta quitada', () => {
    const d = copia();
    delete d.paths['/obras/{cui}']!['put'].responses['412'];
    expect(compararContratos(base(), d).join('\n')).toMatch(/se quitó la respuesta 412/);
  });

  it('detecta un campo de respuesta quitado', () => {
    const d = copia();
    delete d.components.schemas['ResultadoGuardar'].properties['version'];
    const r = compararContratos(base(), d).join('\n');
    expect(r).toMatch(/se quitó el campo de respuesta "version"/);
  });

  it('detecta un valor de enum quitado', () => {
    const d = copia();
    d.components.schemas['EstadoObra'].enum.pop();
    expect(compararContratos(base(), d).join('\n')).toMatch(/se quitó el valor/);
  });

  it('detecta un campo de entrada vuelto obligatorio', () => {
    const d = copia();
    const entrada = d.components.schemas['ObraEntrada'];
    const opcional = Object.keys(entrada.properties).find((k) => !entrada.required.includes(k));
    expect(opcional).toBeDefined();
    entrada.required.push(opcional);
    expect(compararContratos(base(), d).join('\n')).toMatch(
      new RegExp(`"${opcional}" ahora es obligatorio`),
    );
  });
});
