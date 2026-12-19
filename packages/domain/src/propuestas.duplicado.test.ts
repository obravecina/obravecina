import { describe, expect, it } from 'vitest';
import { desplazar } from './geo.js';
import { calcularMarcas, marcaDuplicado, type Ubicada } from './propuestas.js';

/** T028: posibles duplicados entre propuestas y puntos, en las dos direcciones (D-63). */

const PARAMS = { distanciaM: 15, rumboGrados: 30 };
const BASE = { lat: -12.0464, lng: -77.0428 };

const punto = (id: string, rumbo: number, metros = 0): Ubicada & { id: string } => ({
  id,
  ...desplazar(BASE, 90, metros),
  rumbo,
});

describe('FR-004 D-63: marca de posible duplicado', () => {
  it('FR-004: 10 m y 20° marca', () => {
    const p = punto('p1', 0, 0);
    const prop = punto('n1', 20, 10);
    expect(marcaDuplicado(prop, [p], [], PARAMS)).toEqual({ tipo: 'punto', id: 'p1' });
  });

  it('FR-004: 10 m y 90° no marca', () => {
    const p = punto('p1', 0, 0);
    const prop = punto('n1', 90, 10);
    expect(marcaDuplicado(prop, [p], [], PARAMS)).toBeUndefined();
  });

  it('FR-004: a más de 15 m no marca aunque el rumbo coincida', () => {
    const p = punto('p1', 0, 0);
    expect(marcaDuplicado(punto('n1', 0, 40), [p], [], PARAMS)).toBeUndefined();
  });

  it('D-63: el rumbo se compara por el camino corto (350° y 10° difieren 20°)', () => {
    const p = punto('p1', 350, 0);
    expect(marcaDuplicado(punto('n1', 10, 5), [p], [], PARAMS)).toEqual({
      tipo: 'punto',
      id: 'p1',
    });
  });

  it('D-63: a igual distancia gana el punto sobre la propuesta', () => {
    const prop = punto('n1', 0, 0);
    const p = punto('p1', 0, 8);
    const otra = punto('n2', 0, -8);
    expect(marcaDuplicado(prop, [p], [otra], PARAMS)).toEqual({ tipo: 'punto', id: 'p1' });
  });

  it('D-63: gana el más cercano', () => {
    const prop = punto('n1', 0, 0);
    expect(marcaDuplicado(prop, [punto('p1', 0, 12)], [punto('n2', 0, 4)], PARAMS)).toEqual({
      tipo: 'propuesta',
      id: 'n2',
    });
  });

  it('D-63: una propuesta no se marca contra sí misma', () => {
    const prop = punto('n1', 0, 0);
    expect(marcaDuplicado(prop, [], [prop], PARAMS)).toBeUndefined();
  });
});

describe('FR-023 D-63: marcas en las dos direcciones', () => {
  it('FR-023: dos propuestas pendientes parecidas se marcan entre sí', () => {
    const a = punto('a', 0, 0);
    const b = punto('b', 10, 6);
    const marcas = calcularMarcas([a, b], [], PARAMS);
    expect(marcas.get('a')).toEqual({ tipo: 'propuesta', id: 'b' });
    expect(marcas.get('b')).toEqual({ tipo: 'propuesta', id: 'a' });
  });

  it('FR-023: aprobar una pasa la marca de la otra al punto nuevo', () => {
    const a = punto('a', 0, 0);
    const b = punto('b', 10, 6);
    // A se aprueba y se vuelve punto activo; solo B sigue pendiente.
    const nuevo = { id: 'punto-a', lat: a.lat, lng: a.lng, rumbo: a.rumbo };
    const marcas = calcularMarcas([b], [nuevo], PARAMS);
    expect(marcas.get('b')).toEqual({ tipo: 'punto', id: 'punto-a' });
  });

  it('FR-023: rechazar una recalcula y la otra queda sin marca', () => {
    const b = punto('b', 10, 6);
    const marcas = calcularMarcas([b], [], PARAMS);
    expect(marcas.get('b')).toBeUndefined();
  });

  it('FR-023: con tres, cada una apunta a la más cercana', () => {
    const a = punto('a', 0, 0);
    const b = punto('b', 0, 5);
    const c = punto('c', 0, 14);
    const marcas = calcularMarcas([a, b, c], [], PARAMS);
    expect(marcas.get('a')).toEqual({ tipo: 'propuesta', id: 'b' });
    expect(marcas.get('b')).toEqual({ tipo: 'propuesta', id: 'a' });
    expect(marcas.get('c')).toEqual({ tipo: 'propuesta', id: 'b' });
  });
});
