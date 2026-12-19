import { describe, expect, it } from 'vitest';
import {
  armarInstantanea,
  cuadrosDePunto,
  vistaPublica,
  type EntradaInstantanea,
  type FotoEntrada,
} from './pagina-publica.js';

/**
 * FR-002, FR-017: los cuadros del time-lapse. El filtro por estado de la captura (cuarentena,
 * revisada, rechazada, retirada) lo hace el repositorio: `FotoEntrada` solo describe fotos
 * aprobadas con versión liviana, y el dominio las ordena y las reparte por punto.
 */

const AHORA = new Date('2026-12-19T15:00:00Z');
const PARAMETROS = { minimoPublicar: 10, rachaMinSemanas: 2 };
const SEMANA_MS = 7 * 86_400_000;

const clave = (n: number) => String(n).padStart(22, 'A');

function foto(puntoId: string, n: number): FotoEntrada {
  return { puntoId, clave: clave(n), capturadaEn: new Date(AHORA.getTime() - n * SEMANA_MS) };
}

function entrada(fotos: readonly FotoEntrada[]): EntradaInstantanea {
  return {
    obra: { cui: 'DEMO-0001', nombre: 'Obra', estado: 'activa', municipalidad: 'Muni' },
    ficha: null,
    resultados: {
      obra: { base: 0, pocasOpiniones: true, promedio: null, distribucion: null, temasTop: null },
      puntos: {},
    },
    temas: [],
    puntos: [
      { id: 'p1', codigo: 'K7MPQ2RX', nombre: 'Entrada', estado: 'activo' },
      { id: 'p2', codigo: 'H4TWN8CE', nombre: 'Esquina', estado: 'activo' },
      { id: 'p3', codigo: 'Z3VFB6JY', nombre: 'Antiguo', estado: 'inactivo' },
    ],
    fotos,
    respuestas: [],
    preguntasFrecuentes: [],
  };
}

describe('FR-002, FR-017: cuadros de la instantánea', () => {
  it('trae las 10 fotos del punto de la más reciente a la más antigua', () => {
    // Se entregan desordenadas a propósito.
    const fotos = [4, 1, 9, 2, 7, 3, 10, 5, 8, 6].map((n) => foto('p1', n));
    const inst = armarInstantanea(entrada(fotos), AHORA, PARAMETROS);
    const cuadros = cuadrosDePunto(inst, 'K7MPQ2RX');
    expect(cuadros).toHaveLength(10);
    expect(cuadros?.map((c) => c.clave)).toEqual(
      [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => clave(n)),
    );
    const fechas = cuadros?.map((c) => Date.parse(c.capturadaEn)) ?? [];
    expect([...fechas].sort((a, b) => b - a)).toEqual(fechas);
  });

  it('reparte las fotos por punto y descarta las de puntos que no son de la obra', () => {
    const inst = armarInstantanea(
      entrada([foto('p1', 1), foto('p2', 2), foto('p2', 3), foto('otro-punto', 4)]),
      AHORA,
      PARAMETROS,
    );
    expect(cuadrosDePunto(inst, 'K7MPQ2RX')).toHaveLength(1);
    expect(cuadrosDePunto(inst, 'H4TWN8CE')).toHaveLength(2);
    const total = inst.puntos.reduce((suma, p) => suma + p.cuadros.length, 0);
    expect(total).toBe(3);
  });

  it('un punto sin fotos queda con lista vacía y un código desconocido da undefined', () => {
    const inst = armarInstantanea(entrada([foto('p1', 1)]), AHORA, PARAMETROS);
    expect(cuadrosDePunto(inst, 'H4TWN8CE')).toEqual([]);
    expect(cuadrosDePunto(inst, 'ZZZZZZZZ')).toBeUndefined();
  });

  it('un punto inactivo conserva sus cuadros', () => {
    const inst = armarInstantanea(entrada([foto('p3', 1), foto('p3', 2)]), AHORA, PARAMETROS);
    const punto = inst.puntos.find((p) => p.codigo === 'Z3VFB6JY');
    expect(punto?.estado).toBe('inactivo');
    expect(punto?.cuadros).toHaveLength(2);
  });

  it('vistaPublica quita los cuadros salvo el último y trae el total por punto', () => {
    const inst = armarInstantanea(
      entrada([foto('p1', 3), foto('p1', 1), foto('p1', 2)]),
      AHORA,
      PARAMETROS,
    );
    const vista = vistaPublica(inst, 'es');
    const p1 = vista.puntos.find((p) => p.codigo === 'K7MPQ2RX');
    expect(p1?.total).toBe(3);
    expect(p1?.ultimo?.clave).toBe(clave(1));
    expect(vista.puntos.find((p) => p.codigo === 'H4TWN8CE')).toMatchObject({
      total: 0,
      ultimo: null,
    });
    // Ningún punto de la vista lleva la lista de cuadros.
    for (const p of vista.puntos) expect(p).not.toHaveProperty('cuadros');
    expect(vista.obra.cui).toBe('DEMO-0001');
  });
});
