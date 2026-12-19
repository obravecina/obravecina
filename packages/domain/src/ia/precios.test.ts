import { describe, expect, it } from 'vitest';
import { costoEstimadoUsd, MODELOS_CON_PRECIO, topeAlcanzado } from './precios.js';

// Tope mensual de gasto en IA (006 D-79; principio VII).
describe('ia tope', () => {
  it('ia tope: los dos modelos del catálogo tienen precio', () => {
    expect([...MODELOS_CON_PRECIO].sort()).toEqual([
      'gemini-3.1-flash-lite',
      'us.amazon.nova-2-lite-v1:0',
    ]);
  });

  it.each(['us.amazon.nova-2-lite-v1:0', 'gemini-3.1-flash-lite'])(
    'ia tope: %s cuesta más con más tokens y nunca es negativo',
    (modelo) => {
      const chico = costoEstimadoUsd(modelo, { entrada: 1000, salida: 200 });
      const grande = costoEstimadoUsd(modelo, { entrada: 10_000, salida: 2000 });
      expect(chico).toBeGreaterThan(0);
      expect(grande).toBeGreaterThan(chico);
      expect(costoEstimadoUsd(modelo, { entrada: 0, salida: 0 })).toBe(0);
    },
  );

  it('ia tope: un pedido típico cuesta una fracción de centavo', () => {
    expect(
      costoEstimadoUsd('us.amazon.nova-2-lite-v1:0', { entrada: 3000, salida: 500 }),
    ).toBeLessThan(0.01);
  });

  it('ia tope: un modelo desconocido falla cerrado y cuenta como tope alcanzado', () => {
    const costo = costoEstimadoUsd('modelo-que-no-existe', { entrada: 1, salida: 1 });
    expect(costo).toBe(Number.POSITIVE_INFINITY);
    expect(topeAlcanzado(costo, 10)).toBe(true);
  });

  it('ia tope: topeAlcanzado compara el consumo con el tope', () => {
    expect(topeAlcanzado(9.99, 10)).toBe(false);
    expect(topeAlcanzado(10, 10)).toBe(true);
    expect(topeAlcanzado(12, 10)).toBe(true);
    expect(topeAlcanzado(0, 0)).toBe(true); // tope 0: la IA está apagada
  });

  it('ia tope: un consumo o tope inválido falla cerrado', () => {
    expect(topeAlcanzado(Number.NaN, 10)).toBe(true);
    expect(topeAlcanzado(1, Number.NaN)).toBe(true);
    expect(topeAlcanzado(-1, 10)).toBe(true);
  });
});
