import { describe, expect, it } from 'vitest';
import { problema, problemaValidacion, punteroJson } from './problema.js';

describe('problema (D-124, FR-003, FR-022)', () => {
  it('arma type, title, status y codigo en español', () => {
    const p = problema('no_encontrado', 404, 'es');
    expect(p.type).toBe('https://obravecina.org/problemas/no_encontrado');
    expect(p.status).toBe(404);
    expect(p.codigo).toBe('no_encontrado');
    expect(p.title).toBe('No encontrado');
  });

  it('el title sale del catálogo en inglés', () => {
    expect(problema('no_encontrado', 404, 'en').title).toBe('Not found');
  });

  it('incluye detail solo si se da', () => {
    expect('detail' in problema('sin_credencial', 401, 'es')).toBe(false);
    expect(problema('sin_credencial', 401, 'es', 'Falta la clave').detail).toBe('Falta la clave');
  });

  it('un código fuera del catálogo usa un título genérico y conserva el código', () => {
    const p = problema('algo_nuevo', 500, 'en');
    expect(p.title).toBe('Error');
    expect(p.codigo).toBe('algo_nuevo');
  });

  it('problemaValidacion lleva errors[] con puntero, codigo y detalle', () => {
    const p = problemaValidacion(
      [{ puntero: '/nombre', codigo: 'requerido', detalle: 'Falta el nombre.' }],
      'es',
    );
    expect(p.status).toBe(422);
    expect(p.codigo).toBe('datos_invalidos');
    expect(p.type).toBe('https://obravecina.org/problemas/datos_invalidos');
    expect(p.title).toBe('Datos inválidos');
    expect(p.errors).toEqual([
      { puntero: '/nombre', codigo: 'requerido', detalle: 'Falta el nombre.' },
    ]);
  });

  it('la variante del CSV lleva fila', () => {
    const p = problemaValidacion(
      [{ puntero: '/cui', codigo: 'cui_invalido', detalle: 'x' }],
      'en',
      7,
    );
    expect(p.fila).toBe(7);
    expect(p.title).toBe('Invalid data');
    expect(problemaValidacion([], 'es').fila).toBeUndefined();
  });

  it('punteroJson escapa ~ y / (RFC 6901) y acepta índices', () => {
    expect(punteroJson()).toBe('');
    expect(punteroJson('area', 'coordinates', 0)).toBe('/area/coordinates/0');
    expect(punteroJson('a/b', 'c~d')).toBe('/a~1b/c~0d');
    expect(punteroJson('~1')).toBe('/~01');
  });
});
