// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { inclinacionDe, pedirPermisoOrientacion, rumboDe } from './sensores.js';

describe('FR-006 FR-008: lectura de la orientación', () => {
  it('el rumbo sale de alpha absoluto o de la brújula de iOS', () => {
    expect(rumboDe({ alpha: 270, absolute: true })).toBe(90);
    expect(rumboDe({ alpha: 0, absolute: true })).toBe(0);
    expect(rumboDe({ alpha: 10, absolute: false, webkitCompassHeading: 45 })).toBe(45);
  });

  it('sin brújula no hay rumbo (alpha relativo no sirve)', () => {
    expect(rumboDe({ alpha: 10, absolute: false })).toBeUndefined();
    expect(rumboDe({ alpha: null, absolute: true })).toBeUndefined();
  });

  it('la inclinación es 0 con el teléfono vertical y positiva hacia arriba', () => {
    expect(inclinacionDe({ beta: 90 })).toBe(0);
    expect(inclinacionDe({ beta: 100 })).toBe(10);
    expect(inclinacionDe({ beta: null })).toBeUndefined();
  });
});

describe('FR-008: permiso de orientación', () => {
  beforeEach(() => {
    if (typeof DeviceOrientationEvent === 'undefined') {
      Object.defineProperty(globalThis, 'DeviceOrientationEvent', {
        configurable: true,
        value: function DeviceOrientationEvent() {},
      });
    }
  });

  afterEach(() => {
    delete (DeviceOrientationEvent as unknown as { requestPermission?: unknown }).requestPermission;
  });

  it('si el navegador no pide el permiso, la guía sigue', async () => {
    delete (DeviceOrientationEvent as unknown as { requestPermission?: unknown }).requestPermission;
    await expect(pedirPermisoOrientacion()).resolves.toBe('no_requerido');
  });

  it('si el vecino deniega, no se trata como concedido', async () => {
    Object.defineProperty(DeviceOrientationEvent, 'requestPermission', {
      configurable: true,
      value: async () => 'denied',
    });
    await expect(pedirPermisoOrientacion()).resolves.toBe('denegado');
  });

  it('si el navegador responde prompt, la brújula sigue disponible', async () => {
    Object.defineProperty(DeviceOrientationEvent, 'requestPermission', {
      configurable: true,
      value: async () => 'prompt',
    });
    await expect(pedirPermisoOrientacion()).resolves.toBe('no_requerido');
  });
});
