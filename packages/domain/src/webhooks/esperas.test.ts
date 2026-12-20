import { describe, expect, it } from 'vitest';
import { esperaAntesDeIntento, vencioPlazo } from './esperas.js';

const defecto = { timeoutEnvioSeg: 10, reintentosMaxHoras: 24 };
const sinAzar = () => 0.5; // factor 1,0: sin fluctuación

describe('esperaAntesDeIntento (D-119, FR-011)', () => {
  it('sigue min(2^(n−2) × 6 × timeout, reintentos_max_horas) en segundos', () => {
    // Con el valor por defecto: 1 min, 2, 4, 8, 16, 32 min, 1 h 4 min…
    const esperadas = [60, 120, 240, 480, 960, 1920, 3840];
    esperadas.forEach((seg, i) => expect(esperaAntesDeIntento(i + 2, defecto, sinAzar)).toBe(seg));
  });

  it('se topa en webhook.reintentos_max_horas', () => {
    expect(esperaAntesDeIntento(30, defecto, sinAzar)).toBe(24 * 3600);
    expect(esperaAntesDeIntento(30, { ...defecto, reintentosMaxHoras: 2 }, sinAzar)).toBe(7200);
  });

  it('deriva de los parámetros: cambia con webhook.timeout_envio_seg', () => {
    expect(esperaAntesDeIntento(2, { ...defecto, timeoutEnvioSeg: 2 }, sinAzar)).toBe(12);
    expect(esperaAntesDeIntento(3, { ...defecto, timeoutEnvioSeg: 2 }, sinAzar)).toBe(24);
  });

  it('fluctúa ±20 %', () => {
    expect(esperaAntesDeIntento(4, defecto, () => 0)).toBeCloseTo(240 * 0.8, 9);
    expect(esperaAntesDeIntento(4, defecto, () => 0.999999)).toBeCloseTo(240 * 1.2, 3);
    for (let i = 0; i <= 100; i++) {
      const e = esperaAntesDeIntento(5, defecto, () => i / 101);
      expect(e).toBeGreaterThanOrEqual(480 * 0.8);
      expect(e).toBeLessThanOrEqual(480 * 1.2);
    }
  });

  it('el primer intento no espera y n inválido falla', () => {
    expect(esperaAntesDeIntento(1, defecto, sinAzar)).toBe(0);
    expect(() => esperaAntesDeIntento(0, defecto, sinAzar)).toThrow();
    expect(() => esperaAntesDeIntento(2.5, defecto, sinAzar)).toThrow();
  });
});

describe('vencioPlazo (D-119, FR-011)', () => {
  const creado = Date.UTC(2026, 11, 19, 12, 0, 0);
  const hora = 3600_000;

  it('vence al cumplirse webhook.reintentos_max_horas desde el evento', () => {
    expect(vencioPlazo(creado, creado + 24 * hora - 1, 24)).toBe(false);
    expect(vencioPlazo(creado, creado + 24 * hora, 24)).toBe(true);
    expect(vencioPlazo(creado, creado + 25 * hora, 24)).toBe(true);
  });

  it('usa el parámetro, no un valor fijo', () => {
    expect(vencioPlazo(creado, creado + 2 * hora, 1)).toBe(true);
    expect(vencioPlazo(creado, creado + 2 * hora, 72)).toBe(false);
  });

  it('acepta fechas', () => {
    expect(vencioPlazo(new Date(creado), new Date(creado + 30 * hora), 24)).toBe(true);
  });
});
