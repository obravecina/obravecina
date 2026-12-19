import { describe, expect, it } from 'vitest';
import { validarAreaGeoJson } from './geo.js';

// Coordenadas sintéticas cerca de Lima. 0,01° ≈ 1,1 km en latitud.
const O = -77.05;
const S = -12.05;
const cuadrado = (lado: number, ox = O, oy = S) => [
  [ox, oy],
  [ox + lado, oy],
  [ox + lado, oy + lado],
  [ox, oy + lado],
  [ox, oy],
];
const limites = { maxVertices: 500, maxKm2: 25 };
const area = (coordinates: unknown, type: unknown = 'Polygon') => ({ type, coordinates });

function codigos(entrada: unknown, l = limites) {
  const r = validarAreaGeoJson(entrada, l);
  return r.ok ? [] : r.errores.map((e) => `${e.codigo}@${e.puntero}`);
}

describe('validarAreaGeoJson (D-123, FR-003)', () => {
  it('acepta un Polygon válido', () => {
    const r = validarAreaGeoJson(area([cuadrado(0.01)]), limites);
    expect(r.ok).toBe(true);
  });

  it('acepta un Polygon con hueco', () => {
    const hueco = cuadrado(0.002, O + 0.004, S + 0.004).reverse();
    expect(validarAreaGeoJson(area([cuadrado(0.01), hueco]), limites).ok).toBe(true);
  });

  it('rechaza MultiPolygon', () => {
    expect(codigos(area([[cuadrado(0.01)]], 'MultiPolygon'))).toEqual([
      'geometria_no_admitida@/area/type',
    ]);
  });

  it('rechaza lo que no es un objeto GeoJSON', () => {
    expect(codigos(null)).toEqual(['formato@/area']);
    expect(codigos({ type: 'Polygon' })).toEqual(['requerido@/area/coordinates']);
    expect(codigos(area('x'))).toEqual(['formato@/area/coordinates']);
    expect(codigos(area([]))).toEqual(['requerido@/area/coordinates']);
  });

  it('rechaza un anillo abierto', () => {
    const abierto = cuadrado(0.01)
      .slice(0, 4)
      .concat([[O + 0.02, S + 0.02]]);
    expect(codigos(area([abierto]))).toContain('poligono_abierto@/area/coordinates/0');
  });

  it('rechaza menos de 4 posiciones', () => {
    expect(
      codigos(
        area([
          [
            [O, S],
            [O + 0.01, S],
            [O, S],
          ],
        ]),
      ),
    ).toEqual(['anillo_corto@/area/coordinates/0']);
  });

  it('rechaza coordenadas fuera de rango con el puntero de la posición', () => {
    const anillo = cuadrado(0.01);
    anillo[1] = [181, S];
    anillo[2] = [O, -91];
    const c = codigos(area([anillo]));
    expect(c).toContain('fuera_de_rango@/area/coordinates/0/1/0');
    expect(c).toContain('fuera_de_rango@/area/coordinates/0/2/1');
  });

  it('rechaza posiciones que no son pares de números', () => {
    const anillo: unknown[] = cuadrado(0.01);
    anillo[1] = ['a', 1];
    expect(codigos(area([anillo]))).toContain('formato@/area/coordinates/0/1');
  });

  it('rechaza la autointersección (moño)', () => {
    const mono = [
      [O, S],
      [O + 0.01, S + 0.01],
      [O + 0.01, S],
      [O, S + 0.01],
      [O, S],
    ];
    expect(codigos(area([mono]))).toEqual(['poligono_autointersectado@/area/coordinates/0']);
  });

  it('rechaza un hueco que cruza el borde exterior', () => {
    const hueco = cuadrado(0.01, O + 0.005, S + 0.005);
    expect(codigos(area([cuadrado(0.01), hueco]))).toContain(
      'poligono_autointersectado@/area/coordinates/1',
    );
  });

  it('rechaza más de maxVertices vértices', () => {
    const pentagono = [
      [O, S],
      [O + 0.01, S],
      [O + 0.012, S + 0.005],
      [O + 0.01, S + 0.01],
      [O, S + 0.01],
      [O, S],
    ];
    expect(validarAreaGeoJson(area([pentagono]), { maxVertices: 5, maxKm2: 25 }).ok).toBe(true);
    expect(codigos(area([pentagono]), { maxVertices: 4, maxKm2: 25 })).toEqual([
      'demasiados_vertices@/area/coordinates',
    ]);
  });

  it('rechaza más de maxKm2 km² (superficie geodésica)', () => {
    // 0,05° ≈ 5,5 km por lado ≈ 30 km².
    expect(codigos(area([cuadrado(0.05)]))).toEqual(['area_demasiado_grande@/area/coordinates']);
    expect(validarAreaGeoJson(area([cuadrado(0.04)]), limites).ok).toBe(true); // ≈ 19,6 km²
  });

  it('calcula la superficie (descontando huecos)', () => {
    const r = validarAreaGeoJson(area([cuadrado(0.04)]), limites);
    if (!r.ok) throw new Error('debía ser válida');
    expect(r.km2).toBeGreaterThan(19);
    expect(r.km2).toBeLessThan(20.5);
    const hueco = cuadrado(0.02, O + 0.01, S + 0.01);
    const h = validarAreaGeoJson(area([cuadrado(0.04), hueco]), limites);
    if (!h.ok) throw new Error('debía ser válida');
    expect(h.km2).toBeCloseTo(r.km2 * (1 - 0.25), 1);
  });

  it('normaliza el anillo exterior a antihorario y los huecos a horario', () => {
    const horario = cuadrado(0.01).reverse();
    const r = validarAreaGeoJson(area([horario]), limites);
    if (!r.ok) throw new Error('debía ser válida');
    const [primero, segundo] = r.area.coordinates[0] ?? [];
    // Antihorario desde el suroeste: primero este, luego norte.
    expect(primero).toEqual([O, S]);
    expect(segundo).toEqual([O + 0.01, S]);
  });

  it('usa el puntero base dado', () => {
    const r = validarAreaGeoJson(null, limites, '/area_geojson');
    expect(r.ok ? [] : r.errores.map((e) => e.puntero)).toEqual(['/area_geojson']);
  });

  it('informa todos los errores a la vez', () => {
    const anillo = cuadrado(0.01)
      .slice(0, 4)
      .concat([[200, 0]]);
    const c = codigos(area([anillo]));
    expect(c).toContain('poligono_abierto@/area/coordinates/0');
    expect(c).toContain('fuera_de_rango@/area/coordinates/0/4/0');
  });
});
