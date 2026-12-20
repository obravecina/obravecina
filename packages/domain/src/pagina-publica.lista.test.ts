import { describe, expect, it } from 'vitest';
import { obraEnLista, type InstantaneaPublica } from './pagina-publica.js';

/** 010 FR-016: lo único que sale de una instantánea en la lista pública. */

const SIN = { base: 0, pocasOpiniones: true, promedio: null, distribucion: null, temasTop: null };

function inst(cambios: Partial<InstantaneaPublica> = {}): InstantaneaPublica {
  return {
    obra: {
      cui: '1234567',
      nombre: 'Obra',
      estado: 'activa',
      municipalidad: 'Muni',
      demostracion: true,
    },
    ficha: null,
    resultado: SIN,
    temas: [],
    puntos: [
      {
        codigo: 'AAAAAAAA',
        nombre: 'Uno',
        estado: 'activo',
        resultado: SIN,
        cuadros: [
          { clave: 'a'.repeat(22), capturadaEn: '2026-12-10T10:00:00.000Z' },
          { clave: 'b'.repeat(22), capturadaEn: '2026-12-01T10:00:00.000Z' },
        ],
      },
      {
        codigo: 'BBBBBBBB',
        nombre: 'Dos',
        estado: 'inactivo',
        resultado: SIN,
        cuadros: [{ clave: 'c'.repeat(22), capturadaEn: '2026-12-12T10:00:00.000Z' }],
      },
      { codigo: 'CCCCCCCC', nombre: 'Tres', estado: 'activo', resultado: SIN, cuadros: [] },
    ],
    respuestas: [],
    preguntasFrecuentes: [],
    metas: [],
    generadaEn: '2026-12-19T15:00:00.000Z',
    ...cambios,
  };
}

describe('FR-016 obraEnLista', () => {
  it('devuelve solo los campos de ObraEnLista', () => {
    expect(Object.keys(obraEnLista(inst())).sort()).toEqual([
      'cui',
      'demostracion',
      'estado',
      'generadaEn',
      'municipalidad',
      'nombre',
      'puntos',
      'ultimaFotoEn',
    ]);
  });

  it('puntos cuenta solo los activos y ultimaFotoEn es el cuadro más reciente', () => {
    const o = obraEnLista(inst());
    expect(o.puntos).toBe(2);
    expect(o.ultimaFotoEn).toBe('2026-12-12T10:00:00.000Z');
    expect(o.generadaEn).toBe('2026-12-19T15:00:00.000Z');
  });

  it('sin cuadros, ultimaFotoEn es null; sin el campo guardado, demostracion es false', () => {
    const obra: { demostracion?: boolean } = { ...inst().obra };
    delete obra.demostracion;
    const o = obraEnLista(inst({ puntos: [], obra: obra as InstantaneaPublica['obra'] }));
    expect(o.ultimaFotoEn).toBeNull();
    expect(o.puntos).toBe(0);
    expect(o.demostracion).toBe(false);
  });
});
