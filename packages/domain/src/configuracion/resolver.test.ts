/**
 * 009 D-139; FR-008, FR-009, FR-010, SC-002. El resolver y la función SQL `parametro_vigente`
 * comparten los vectores de `contracts/vectores-herencia.json`: si difieren, el CI falla.
 */
import vectoresJson from '../../../../specs/009-configuracion-instalacion/contracts/vectores-herencia.json' with { type: 'json' };
import { describe, expect, it } from 'vitest';
import { numeroVigente, parametro, valorVigente } from './catalogo.js';
import { NIVELES_RESOLUCION, resolverParametro, type ValoresPorNivel } from './resolver.js';

interface Vector {
  readonly id: string;
  readonly clave: string;
  readonly niveles: ValoresPorNivel;
  readonly esperado: {
    readonly vigente: number | string;
    readonly origen: string;
    readonly ajustado: boolean;
  };
}

const vectores = (vectoresJson as unknown as { vectores: Vector[] }).vectores;

describe('resolverParametro: vectores compartidos con la base (D-139)', () => {
  it('hay vectores', () => {
    expect(vectores.length).toBeGreaterThanOrEqual(15);
  });

  describe.each(vectores.map((v) => [v.id, v] as const))('%s', (_id, v) => {
    it('FR-008 SC-002: vigente, origen y ajustado', () => {
      const r = resolverParametro(v.clave, v.niveles);
      expect({ vigente: r.vigente, origen: r.origen, ajustado: r.ajustado }).toEqual(v.esperado);
    });

    it('valorVigente y numeroVigente dan el mismo vigente', () => {
      // La firma de valorVigente no lleva el rango estrechado ni el nivel punto.
      const sinRango = Object.values(v.niveles).every((n) => n.rangoAbajo === undefined);
      if (!sinRango || 'punto' in v.niveles) return;
      const simples = Object.fromEntries(
        Object.entries(v.niveles).map(([nivel, n]) => [nivel, n.valor]),
      );
      expect(valorVigente(v.clave, simples)).toBe(v.esperado.vigente);
      if (typeof v.esperado.vigente === 'number') {
        expect(numeroVigente(v.clave, simples)).toBe(v.esperado.vigente);
      }
    });

    it('FR-009: rangoParaNivel es el rango del catálogo ∩ los rangoAbajo de arriba', () => {
      const p = parametro(v.clave);
      const resolucion = resolverParametro(v.clave, v.niveles);
      for (const [i, nivel] of NIVELES_RESOLUCION.entries()) {
        const rango = resolucion.rangoParaNivel(nivel);
        if (p.tipo === 'texto') {
          expect(rango).toBeNull();
          continue;
        }
        // Se recalcula a mano con los niveles de arriba que el resolver no ignora.
        let min = p.min;
        let max = p.max;
        for (const arriba of NIVELES_RESOLUCION.slice(0, i)) {
          const n = v.niveles[arriba];
          if (!n?.rangoAbajo) continue;
          if (resolverParametro(v.clave, { [arriba]: n }).origen !== arriba) continue;
          min = Math.max(min, n.rangoAbajo.min);
          max = Math.min(max, n.rangoAbajo.max);
        }
        expect(rango).toEqual({ min, max });
      }
    });
  });
});

describe('resolverParametro: reglas', () => {
  it('FR-009: un valor por debajo del rango pasa al límite más cercano, no se ignora', () => {
    const r = resolverParametro('opinion.minimo_publicar', { municipalidad: { valor: 5 } });
    expect(r.vigente).toBe(10);
    expect(r.ajustado).toBe(true);
    expect(r.origen).toBe('municipalidad');
  });

  it('FR-010: el punto hereda del nivel obra', () => {
    const r = resolverParametro('captura.radio_validacion_m', { obra: { valor: 28 } });
    expect(r.vigente).toBe(28);
    expect(r.rangoParaNivel('punto')).toEqual({ min: 20, max: 30 });
  });

  it('un parámetro de texto no tiene rango', () => {
    expect(resolverParametro('ia.modelo_bedrock').rangoParaNivel('obra')).toBeNull();
  });

  it('el rango que llega al primer nivel es el del catálogo', () => {
    const r = resolverParametro('opinion.ventana_semanas');
    expect(r.rangoParaNivel('pais')).toEqual({ min: 2, max: 12 });
  });

  it('un valor no numérico en un parámetro numérico se ignora', () => {
    const r = resolverParametro('opinion.ventana_semanas', {
      municipalidad: { valor: 'cuatro' },
    });
    expect(r).toMatchObject({ vigente: 4, origen: 'codigo', ajustado: false });
  });

  it('un decimal en un parámetro entero se ignora', () => {
    const r = resolverParametro('opinion.ventana_semanas', { municipalidad: { valor: 5.5 } });
    expect(r).toMatchObject({ vigente: 4, origen: 'codigo' });
  });

  it('falla con una clave que no existe', () => {
    expect(() => resolverParametro('no.existe')).toThrow();
  });
});
