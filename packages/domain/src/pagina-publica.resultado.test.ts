import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  armarInstantanea,
  vistaPublica,
  type EntradaInstantanea,
  type ResultadoPublico,
} from './pagina-publica.js';

/**
 * FR-004, SC-006: la regla de 10 se vuelve a aplicar al armar la instantánea, para la obra y para
 * cada punto, aunque la entrada traiga cifras.
 */

const AHORA = new Date('2026-12-19T15:00:00Z');
const PARAMETROS = { minimoPublicar: 10, rachaMinSemanas: 2 };

const cifras = (base: number): ResultadoPublico => ({
  base,
  pocasOpiniones: base < 10,
  promedio: 4.2,
  distribucion: [0, 1, 2, 10, 12],
  temasTop: [{ temaId: 't1', cantidad: 9 }],
});

function entrada(obra: ResultadoPublico, punto: ResultadoPublico): EntradaInstantanea {
  return {
    obra: { cui: 'DEMO-0001', nombre: 'Obra', estado: 'activa', municipalidad: 'Muni' },
    ficha: null,
    resultados: { obra, puntos: { K7MPQ2RX: punto } },
    temas: [
      { id: 't1', es: 'Ruido', en: 'Noise' },
      { id: 't2', es: 'Polvo', en: 'Dust' },
    ],
    puntos: [{ id: 'p1', codigo: 'K7MPQ2RX', nombre: 'Entrada', estado: 'activo' }],
    fotos: [],
    respuestas: [],
    preguntasFrecuentes: [],
  };
}

describe('FR-004, SC-006: resultados con la regla de 10', () => {
  it('con 25 opiniones publica promedio, distribución y temas con base 25', () => {
    const inst = armarInstantanea(entrada(cifras(25), cifras(25)), AHORA, PARAMETROS);
    expect(inst.resultado).toMatchObject({ base: 25, pocasOpiniones: false, promedio: 4.2 });
    expect(inst.resultado.distribucion).toEqual([0, 1, 2, 10, 12]);
    expect(inst.temas).toEqual([{ id: 't1', es: 'Ruido', en: 'Noise' }]);
    const vista = vistaPublica(inst, 'en');
    expect(vista.resultado.temasTop).toEqual([{ tema: 'Noise', cantidad: 9 }]);
    expect(vista.resultado.ventana).toMatch(/^ultimas_\d+_semanas$/);
  });

  it('con 6 opiniones marca pocasOpiniones y deja las cifras en null', () => {
    const inst = armarInstantanea(entrada(cifras(6), cifras(6)), AHORA, PARAMETROS);
    expect(inst.resultado).toEqual({
      base: 6,
      pocasOpiniones: true,
      promedio: null,
      distribucion: null,
      temasTop: null,
    });
    expect(inst.temas).toEqual([]);
    expect(inst.puntos[0]?.resultado.promedio).toBeNull();
  });

  it('un punto con pocas opiniones no publica cifras aunque la obra sí', () => {
    const inst = armarInstantanea(entrada(cifras(25), cifras(3)), AHORA, PARAMETROS);
    expect(inst.resultado.promedio).toBe(4.2);
    expect(inst.puntos[0]?.resultado).toMatchObject({ base: 3, promedio: null, temasTop: null });
  });

  it('propiedad: ninguna base menor al mínimo produce cifras ni temas', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 9 }),
        fc.integer({ min: 0, max: 9 }),
        fc.integer({ min: 1, max: 20 }),
        (baseObra, basePunto, minimo) => {
          const mal = (base: number): ResultadoPublico => ({
            ...cifras(base),
            pocasOpiniones: false,
          });
          const inst = armarInstantanea(entrada(mal(baseObra), mal(basePunto)), AHORA, {
            ...PARAMETROS,
            minimoPublicar: Math.max(minimo, 10),
          });
          for (const r of [inst.resultado, inst.puntos[0]?.resultado]) {
            expect(r?.promedio).toBeNull();
            expect(r?.distribucion).toBeNull();
            expect(r?.temasTop).toBeNull();
          }
          expect(inst.temas).toEqual([]);
        },
      ),
    );
  });
});
