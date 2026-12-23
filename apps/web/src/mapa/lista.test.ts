/** FR-003, FR-004, FR-009, SC-001 (013): agrupación por obra y cercanía en el teléfono. */
import { distanciaM } from '@obravecina/domain';
import { describe, expect, it } from 'vitest';
import type { PuntoPublico } from '../punto/punto.js';
import { UMBRAL_LEJOS_M } from './zona.js';
import { agruparPorObra, cercanos, filtrarPuntos } from './lista.js';

function punto(
  codigo: string,
  nombre: string,
  lat: number,
  lng: number,
  obraNombre: string,
  cui?: string,
): PuntoPublico {
  return {
    codigo,
    nombrePublico: nombre,
    lat,
    lng,
    obra: { nombre: obraNombre, ...(cui ? { cui } : {}) },
    siluetaUrl: null,
  } as PuntoPublico;
}

describe('lista del mapa (FR-003, FR-004, FR-009, SC-001)', () => {
  it('FR-004, SC-001: agrupa por obra conservando el orden de primera aparición', () => {
    const puntos = [
      punto('P1', 'Esquina norte', -12.05, -77.04, 'Parque Central', '2123456'),
      punto('P2', 'Entrada sur', -12.06, -77.05, 'Calle Lima', '2654321'),
      punto('P3', 'Esquina sur', -12.051, -77.041, 'Parque Central', '2123456'),
      punto('P4', 'Puerta sin CUI', -12.07, -77.06, 'Obra Local'),
      punto('P5', 'Otra esquina sin CUI', -12.071, -77.061, 'Obra Local'),
    ];
    const grupos = agruparPorObra(puntos);
    expect(grupos).toHaveLength(3);
    expect(grupos.map((g) => g.obra.nombre)).toEqual([
      'Parque Central',
      'Calle Lima',
      'Obra Local',
    ]);
    expect(grupos[0]?.puntos.map((p) => p.codigo)).toEqual(['P1', 'P3']);
    expect(grupos[1]?.puntos.map((p) => p.codigo)).toEqual(['P2']);
    expect(grupos[2]?.puntos.map((p) => p.codigo)).toEqual(['P4', 'P5']);
  });

  it('FR-003, FR-009: cercanos filtra a UMBRAL_LEJOS_M o menos y ordena de menor a mayor distancia', () => {
    const posicion = { lat: -12.05, lng: -77.04 };
    const muyLejos = punto('LEJOS', 'Otra ciudad', -13.5, -71.97, 'Lejana', '9999999');
    const medio = punto('MED', 'A ~1.1 km', -12.06, -77.04, 'Media', '2222222');
    const cerca = punto('CERCA', 'A ~111 m', -12.051, -77.04, 'Cercana', '1111111');

    const limite = distanciaM(posicion, cerca);
    expect(cercanos([cerca], posicion, limite)).toHaveLength(1);
    expect(cercanos([cerca], posicion, limite - 0.01)).toHaveLength(0);
    const resultado = cercanos([muyLejos, medio, cerca], posicion);
    expect(resultado.map((r) => r.punto.codigo)).toEqual(['CERCA', 'MED']);
    expect(resultado.map((r) => r.distancia.metros)).toEqual([
      Math.round(limite),
      Math.round(distanciaM(posicion, medio)),
    ]);
    expect(resultado.every((r) => r.distancia.metros <= UMBRAL_LEJOS_M)).toBe(true);
  });

  it('FR-003: cercanos devuelve lista vacía si todos los puntos están más lejos que UMBRAL_LEJOS_M', () => {
    const posicion = { lat: -12.05, lng: -77.04 };
    const lejano = punto('L1', 'Muy lejos', -13.5, -71.97, 'Lejana');
    expect(cercanos([lejano], posicion)).toEqual([]);
  });
});

it('FR-003 FR-004 FR-009 combina municipio, obra, CUI y punto sin alterar el orden', () => {
  const nombres = new Map([['a', 'Zona Ámbar']]);
  const primero = {
    ...punto('P1', 'Pórtico', 0, 0, 'Jardín de prueba', 'DEMO-42'),
    municipalidadId: 'a',
  };
  const segundo = punto('P2', 'Puerta', 0, 0, 'Jardín de prueba');
  const puntos = [primero, segundo];
  expect(filtrarPuntos(puntos, '  ', nombres)).toBe(puntos);
  expect(filtrarPuntos(puntos, 'jardin', nombres)).toEqual(puntos);
  expect(filtrarPuntos(puntos, '  AMBAR   portico demo-42  ', nombres)).toEqual([primero]);
  expect(filtrarPuntos(puntos, 'p2', nombres)).toEqual([segundo]);
  expect(filtrarPuntos(puntos, 'ambar puerta', nombres)).toEqual([]);
});
