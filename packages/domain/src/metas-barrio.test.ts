import { describe, expect, expectTypeOf, it } from 'vitest';
import { calcularMetas, rachaSemanas, type MetaBarrio } from './metas-barrio.js';

/** FR-007, Q4: metas del barrio con semanas de Lima. */

// Sábado 19-dic-2026 (Lima); su semana empieza el lunes 14.
const AHORA = new Date('2026-12-19T15:00:00Z');
const ACTUAL = '2026-12-14';
const lunes = (atras: number) => {
  const d = new Date(`${ACTUAL}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - atras * 7);
  return d.toISOString().slice(0, 10);
};
const foto = (puntoId: string, fecha: string) => ({ puntoId, capturadaEn: new Date(fecha) });
const activo = (id: string) => ({ id, estado: 'activo' as const });

describe('rachaSemanas', () => {
  it('12 semanas con foto → 12', () => {
    const lunes12 = Array.from({ length: 12 }, (_, i) => lunes(i));
    expect(rachaSemanas(lunes12, ACTUAL)).toBe(12);
  });

  it('una semana vacía en medio: la racha empieza después', () => {
    expect(rachaSemanas([lunes(0), lunes(1), lunes(3), lunes(4)], ACTUAL)).toBe(2);
  });

  it('la semana en curso sin foto todavía no corta', () => {
    expect(rachaSemanas([lunes(1), lunes(2), lunes(3)], ACTUAL)).toBe(3);
    expect(rachaSemanas([lunes(2), lunes(3)], ACTUAL)).toBe(0);
  });
});

describe('calcularMetas', () => {
  it('una foto del domingo 23:30 en Lima (lunes 04:30 UTC) cuenta en esa semana, no en la siguiente', () => {
    // Domingo 13 23:30 en Lima: semana del 7. Por UTC sería la del 14 y saldría «1 de 1».
    const domingo = calcularMetas(
      [foto('p1', '2026-12-14T04:30:00Z')],
      [activo('p1')],
      [],
      AHORA,
      1,
    );
    expect(domingo).toEqual([{ tipo: 'racha_semanas', valor: 1 }]);
    // Lunes 14 00:30 en Lima (05:30 UTC): ya es la semana en curso.
    const lunesLima = calcularMetas(
      [foto('p1', '2026-12-14T05:30:00Z')],
      [activo('p1')],
      [],
      AHORA,
      1,
    );
    expect(lunesLima.map((m) => m.tipo)).toEqual(['racha_semanas', 'puntos_con_foto_semana']);
  });

  it('racha_semanas solo aparece si llega a publica.racha_min_semanas', () => {
    const fotos = [foto('p1', '2026-12-16T15:00:00Z')];
    expect(calcularMetas(fotos, [activo('p1')], [], AHORA, 2).map((m) => m.tipo)).not.toContain(
      'racha_semanas',
    );
    const dos = [...fotos, foto('p1', '2026-12-09T15:00:00Z')];
    expect(calcularMetas(dos, [activo('p1')], [], AHORA, 2)[0]).toEqual({
      tipo: 'racha_semanas',
      valor: 2,
    });
  });

  it('puntos con foto esta semana: «N de N», «M de N» y nada con M = 0; el inactivo no cuenta', () => {
    const puntos = [activo('p1'), activo('p2'), { id: 'p3', estado: 'inactivo' as const }];
    const todos = calcularMetas(
      [
        foto('p1', '2026-12-16T15:00:00Z'),
        foto('p2', '2026-12-17T15:00:00Z'),
        foto('p3', '2026-12-17T15:00:00Z'),
      ],
      puntos,
      [],
      AHORA,
      12,
    );
    expect(todos).toEqual([{ tipo: 'puntos_con_foto_semana', valor: 2, total: 2 }]);
    const uno = calcularMetas([foto('p1', '2026-12-16T15:00:00Z')], puntos, [], AHORA, 12);
    expect(uno).toEqual([{ tipo: 'puntos_con_foto_semana', valor: 1, total: 2 }]);
    expect(calcularMetas([foto('p3', '2026-12-16T15:00:00Z')], puntos, [], AHORA, 12)).toEqual([]);
    expect(calcularMetas([foto('p1', '2026-12-01T15:00:00Z')], puntos, [], AHORA, 12)).toEqual([]);
  });

  it('respuestas_publicadas solo con N ≥ 1 y sin las retiradas', () => {
    expect(calcularMetas([], [], [], AHORA, 2)).toEqual([]);
    expect(calcularMetas([], [], [{ estado: 'retirada' }], AHORA, 2)).toEqual([]);
    expect(
      calcularMetas(
        [],
        [],
        [{ estado: 'publicada' }, { estado: 'retirada' }, { estado: 'publicada' }],
        AHORA,
        2,
      ),
    ).toEqual([{ tipo: 'respuestas_publicadas', valor: 2 }]);
  });

  it('MetaBarrio solo admite números y una clave del catálogo', () => {
    expectTypeOf<keyof MetaBarrio>().toEqualTypeOf<'tipo' | 'valor' | 'total'>();
    expectTypeOf<MetaBarrio['valor']>().toEqualTypeOf<number>();
    expectTypeOf<MetaBarrio['total']>().toEqualTypeOf<number | undefined>();
    expectTypeOf<MetaBarrio['tipo']>().toEqualTypeOf<
      'racha_semanas' | 'puntos_con_foto_semana' | 'respuestas_publicadas'
    >();
  });
});
