import { describe, expect, it } from 'vitest';
import {
  armarInstantanea,
  puntoPorDefecto,
  type EntradaInstantanea,
  type FotoEntrada,
} from './pagina-publica.js';

/** FR-012, Q5: el punto con el que abre el marco insertable. */

const AHORA = new Date('2026-12-19T15:00:00Z');
const PARAMETROS = { minimoPublicar: 10, rachaMinSemanas: 2 };
const DIA_MS = 86_400_000;

const clave = (n: number) => String(n).padStart(22, 'A');
const foto = (puntoId: string, n: number, dias: number): FotoEntrada => ({
  puntoId,
  clave: clave(n),
  capturadaEn: new Date(AHORA.getTime() - dias * DIA_MS),
});

function entrada(fotos: readonly FotoEntrada[], conPuntos = true): EntradaInstantanea {
  return {
    obra: { cui: 'DEMO-0001', nombre: 'Obra', estado: 'activa', municipalidad: 'Muni' },
    ficha: null,
    resultados: {
      obra: { base: 0, pocasOpiniones: true, promedio: null, distribucion: null, temasTop: null },
      puntos: {},
    },
    temas: [],
    puntos: conPuntos
      ? [
          { id: 'p1', codigo: 'K7MPQ2RX', nombre: 'Entrada', estado: 'activo' },
          { id: 'p2', codigo: 'H4TWN8CE', nombre: 'Esquina', estado: 'activo' },
        ]
      : [],
    fotos,
    respuestas: [],
    preguntasFrecuentes: [],
  };
}

describe('FR-012, Q5: punto por defecto del marco insertable', () => {
  // p2 tiene la foto más reciente (hace 1 día); p1, hace 5.
  const inst = armarInstantanea(entrada([foto('p1', 1, 5), foto('p2', 2, 1)]), AHORA, PARAMETROS);

  it('devuelve el punto pedido si es de la obra', () => {
    expect(puntoPorDefecto(inst, 'K7MPQ2RX')?.codigo).toBe('K7MPQ2RX');
  });

  it('con un código que no existe, o de otra obra, devuelve el de la foto más reciente', () => {
    expect(puntoPorDefecto(inst, 'ZZZZZZZZ')?.codigo).toBe('H4TWN8CE');
    expect(puntoPorDefecto(inst, 'no-valido')?.codigo).toBe('H4TWN8CE');
  });

  it('sin parámetro devuelve el de la foto más reciente', () => {
    expect(puntoPorDefecto(inst)?.codigo).toBe('H4TWN8CE');
  });

  it('si ningún punto tiene fotos, devuelve el primero', () => {
    const sinFotos = armarInstantanea(entrada([]), AHORA, PARAMETROS);
    expect(puntoPorDefecto(sinFotos)?.codigo).toBe(sinFotos.puntos[0]?.codigo);
  });

  it('con una obra sin puntos devuelve undefined', () => {
    const vacia = armarInstantanea(entrada([], false), AHORA, PARAMETROS);
    expect(puntoPorDefecto(vacia, 'K7MPQ2RX')).toBeUndefined();
  });
});
