import { describe, expect, it } from 'vitest';
import type { PuntoPublico } from '../punto/punto.js';
import { distanciaAlPunto, estadoUbicacion, mismosPuntos } from './ubicacion.js';
import { UMBRAL_LEJOS_M } from './zona.js';

const punto = (codigo: string, lat: number, lng: number): PuntoPublico => ({
  codigo,
  nombrePublico: codigo,
  lat,
  lng,
  radioM: 25,
  estado: 'activo',
  siluetaUrl: null,
  obra: { nombre: 'Obra de demostración', estado: 'activa' },
  parametros: {
    esperaGpsS: 30,
    disparoManualTrasS: 20,
    toleranciaRumboGrados: 15,
    toleranciaInclinacionGrados: 10,
    envioPendienteMaxHoras: 24,
  },
});

const PUNTOS = [punto('A', -12.1, -77.03), punto('B', -12.09, -77.02)];

describe('estadoUbicacion', () => {
  it('ok cuando el punto más cercano está dentro del umbral', () => {
    expect(estadoUbicacion({ lat: -12.1, lng: -77.031 }, false, PUNTOS)).toBe('ok');
  });

  it('lejos (6000 km) por encima del umbral de 50 km: no se muestran distancias', () => {
    expect(UMBRAL_LEJOS_M).toBe(50_000);
    expect(estadoUbicacion({ lat: 40.4, lng: -3.7 }, false, PUNTOS)).toBe('lejos');
  });

  it('permiso denegado o sin GPS: aviso; mientras llega la posición: nada', () => {
    expect(estadoUbicacion(undefined, true, PUNTOS)).toBe('sin_ubicacion');
    expect(estadoUbicacion(undefined, false, PUNTOS)).toBe('esperando');
  });

  it('sin puntos no hay nada que medir', () => {
    expect(estadoUbicacion({ lat: 40.4, lng: -3.7 }, false, [])).toBe('ok');
  });
});

describe('distanciaAlPunto', () => {
  it('da metros y un punto cardinal neutro, no grados', () => {
    const d = distanciaAlPunto({ lat: -12.1, lng: -77.03 }, punto('B', -12.09, -77.03));
    expect(d.cardinal).toBe('N');
    expect(d.metros).toBeGreaterThan(1000);
    expect(d.metros).toBeLessThan(1200);
  });
});

describe('mismosPuntos', () => {
  it('detecta lista igual y lista distinta', () => {
    expect(mismosPuntos(PUNTOS, [...PUNTOS])).toBe(true);
    expect(mismosPuntos(PUNTOS, [PUNTOS[0] as PuntoPublico])).toBe(false);
    expect(mismosPuntos(PUNTOS, [PUNTOS[0] as PuntoPublico, punto('B', -12.09, -77.0)])).toBe(
      false,
    );
  });
});
