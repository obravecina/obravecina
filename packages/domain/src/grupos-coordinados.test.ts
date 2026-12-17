import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { numeroVigente } from './configuracion/catalogo.js';
import {
  detectarGruposCoordinados,
  respuestaAlVecino,
  type OpinionParaDeteccion,
} from './grupos-coordinados.js';

/**
 * T027: detección de opiniones coordinadas (FR-011, FR-020; SC-006, SC-007; research.md D-44).
 * Los umbrales salen del catálogo (principio XIII). La detección nunca cambia lo que ve el vecino.
 */

const MIN_IGUALES = numeroVigente('opinion.coordinadas_min_iguales');
const MAX_REDES = numeroVigente('opinion.coordinadas_max_redes');
const MAX_TELEFONOS = numeroVigente('opinion.coordinadas_max_telefonos');

function opinion(i: number, cambios: Partial<OpinionParaDeteccion> = {}): OpinionParaDeteccion {
  return {
    id: `op-${i}`,
    calificacion: 2,
    temas: ['00000000-0000-4000-8000-000000000041'],
    huellaRed: `red-${i % 2}`,
    idAnonimoSemana: `tel-${i % 2}`,
    estado: 'valida',
    ...cambios,
  };
}

function grupoIgual(
  cantidad: number,
  redes: number,
  telefonos: number,
  extra: Partial<OpinionParaDeteccion> = {},
): OpinionParaDeteccion[] {
  return Array.from({ length: cantidad }, (_, i) =>
    opinion(i, {
      huellaRed: `red-${i % redes}`,
      idAnonimoSemana: `tel-${i % telefonos}`,
      ...extra,
    }),
  );
}

describe('detectarGruposCoordinados (FR-011, FR-020)', () => {
  it('FR-011: 25 iguales desde 2 redes y 2 teléfonos forman un grupo', () => {
    expect(25).toBeGreaterThanOrEqual(MIN_IGUALES);
    expect(2).toBeLessThanOrEqual(MAX_REDES);
    expect(2).toBeLessThanOrEqual(MAX_TELEFONOS);
    const grupos = detectarGruposCoordinados(grupoIgual(25, 2, 2));
    expect(grupos).toHaveLength(1);
    expect(grupos[0]).toMatchObject({
      cantidad: 25,
      redes: 2,
      telefonos: 2,
      calificacion: 2,
    });
    expect(grupos[0]?.opinionIds).toHaveLength(25);
  });

  it('FR-020 SC-007: 30 teléfonos distintos en una red con calificaciones variadas no forman grupo', () => {
    const opiniones = Array.from({ length: 30 }, (_, i) =>
      opinion(i, {
        calificacion: ((i % 5) + 1) as OpinionParaDeteccion['calificacion'],
        huellaRed: 'red-compartida',
        idAnonimoSemana: `tel-${i}`,
        temas: [],
      }),
    );
    expect(detectarGruposCoordinados(opiniones)).toEqual([]);
  });

  it('FR-020: 25 iguales desde 1 red y 25 teléfonos (reunión) no forman grupo', () => {
    expect(25).toBeGreaterThan(MAX_TELEFONOS);
    expect(detectarGruposCoordinados(grupoIgual(25, 1, 25))).toEqual([]);
  });

  it('FR-011: la detección nunca cambia la respuesta al vecino', () => {
    const visibles = grupoIgual(25, 2, 2).map((o) =>
      respuestaAlVecino({ comentarioTuvoOcultamiento: false, opinionId: o.id }),
    );
    const copia = visibles.map((r) => ({ ...r }));
    detectarGruposCoordinados(grupoIgual(25, 2, 2));
    expect(visibles).toEqual(copia);
    expect(visibles[0]).toEqual({ comentarioTuvoOcultamiento: false });
    expect(JSON.stringify(visibles)).not.toContain('separada');
    expect(JSON.stringify(visibles)).not.toContain('grupo');
  });

  it('FR-011: sin huella de red la opinión no participa y no se separa', () => {
    const opiniones = grupoIgual(MIN_IGUALES, 2, 2).map((o, i) =>
      i === 0 ? { ...o, huellaRed: null } : o,
    );
    const grupos = detectarGruposCoordinados(opiniones);
    const ids = new Set(grupos.flatMap((g) => g.opinionIds));
    expect(ids.has('op-0')).toBe(false);
  });

  it('SC-006: en simulaciones de grupos coordinados, al menos el 95% se detecta', () => {
    let detectados = 0;
    const total = 40;
    for (let n = 0; n < total; n++) {
      const redes = 1 + (n % MAX_REDES);
      const telefonos = 1 + (n % MAX_TELEFONOS);
      const cantidad = MIN_IGUALES + (n % 8);
      const grupos = detectarGruposCoordinados(grupoIgual(cantidad, redes, telefonos));
      if (grupos.length === 1 && grupos[0]?.cantidad === cantidad) detectados++;
    }
    expect(detectados / total).toBeGreaterThanOrEqual(0.95);
  });

  it('SC-007: en redes compartidas legítimas, menos del 5% de los días genera un aviso falso', () => {
    let falsos = 0;
    const dias = 40;
    for (let dia = 0; dia < dias; dia++) {
      const telefonos = 20 + (dia % 15);
      const opiniones = Array.from({ length: telefonos }, (_, i) =>
        opinion(i, {
          calificacion: (((i + dia) % 5) + 1) as OpinionParaDeteccion['calificacion'],
          huellaRed: dia % 2 === 0 ? 'wifi-colegio' : `datos-moviles`,
          idAnonimoSemana: `tel-${dia}-${i}`,
          temas: i % 3 === 0 ? ['00000000-0000-4000-8000-000000000041'] : [],
        }),
      );
      if (detectarGruposCoordinados(opiniones).length > 0) falsos++;
    }
    expect(falsos / dias).toBeLessThan(0.05);
  });

  it('FR-020: una red compartida con muchos teléfonos e iguales todavía no avisa si hay más teléfonos que el tope', () => {
    fc.assert(
      fc.property(fc.integer({ min: MAX_TELEFONOS + 1, max: MAX_TELEFONOS + 20 }), (telefonos) => {
        const grupos = detectarGruposCoordinados(
          grupoIgual(Math.max(MIN_IGUALES, telefonos), 1, telefonos),
        );
        expect(grupos).toEqual([]);
      }),
    );
  });
});
