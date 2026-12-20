/**
 * 009 FR-009, FR-010, SC-002. Recorre todo el catálogo: cada parámetro configurable, en cada
 * nivel permitido, rechaza lo que debe rechazar. Si se agrega un parámetro, esta prueba lo
 * cubre sin tocarla.
 */
import { describe, expect, it } from 'vitest';
import {
  catalogo,
  NIVELES,
  validarRangoAbajo,
  validarValor,
  type NivelConfigurable,
  type Parametro,
  type ParametroNumerico,
} from './catalogo.js';

const NIVELES_CONFIGURABLES: readonly NivelConfigurable[] = NIVELES.filter(
  (n): n is NivelConfigurable => n !== 'codigo',
);

/** Niveles desde el más alto hasta el más bajo que el parámetro permite (el obra admite punto). */
function nivelesPermitidos(p: Parametro): NivelConfigurable[] {
  if (p.cambiaDesde === 'solo_codigo') return [];
  const limite = p.cambiaDesde === 'obra' ? 'punto' : p.cambiaDesde;
  return NIVELES_CONFIGURABLES.filter((n) => NIVELES.indexOf(n) <= NIVELES.indexOf(limite));
}

function nivelesNoAutorizados(p: Parametro): NivelConfigurable[] {
  if (p.cambiaDesde === 'solo_codigo') return [];
  const permitidos = nivelesPermitidos(p);
  return NIVELES_CONFIGURABLES.filter((n) => !permitidos.includes(n));
}

const paso = (p: ParametroNumerico): number => (p.tipo === 'entero' ? 1 : 0.01);
const redondea = (n: number): number => Math.round(n * 1000) / 1000;

const configurables = catalogo.filter((p) => p.cambiaDesde !== 'solo_codigo');
const soloCodigo = catalogo.filter((p) => p.cambiaDesde === 'solo_codigo');
const numericos = configurables.filter((p): p is ParametroNumerico => p.tipo !== 'texto');

describe('FR-009 validarValor sobre todo el catálogo', () => {
  it('hay parámetros configurables y de solo código', () => {
    expect(configurables.length).toBeGreaterThan(40);
    expect(soloCodigo.length).toBeGreaterThan(0);
  });

  describe.each(soloCodigo.map((p) => [p.clave, p] as const))('%s (solo código)', (_c, p) => {
    it.each(NIVELES_CONFIGURABLES)('en %s da solo_codigo', (nivel) => {
      const valor = p.tipo === 'texto' ? p.defecto : p.defecto;
      expect(validarValor(p.clave, valor, nivel)).toEqual({ ok: false, motivo: 'solo_codigo' });
    });
  });

  describe.each(numericos.map((p) => [p.clave, p] as const))('%s', (_c, p) => {
    const niveles = nivelesPermitidos(p);

    it('tiene al menos un nivel permitido', () => {
      expect(niveles.length).toBeGreaterThan(0);
    });

    it.each(niveles)('en %s rechaza min − paso y max + paso con fuera_de_rango', (nivel) => {
      expect(validarValor(p.clave, redondea(p.min - paso(p)), nivel)).toEqual({
        ok: false,
        motivo: 'fuera_de_rango',
      });
      expect(validarValor(p.clave, redondea(p.max + paso(p)), nivel)).toEqual({
        ok: false,
        motivo: 'fuera_de_rango',
      });
    });

    it.each(niveles)('en %s acepta un valor dentro del rango sin privacidad', (nivel) => {
      if (p.privacidad) return;
      expect(validarValor(p.clave, p.min, nivel).ok).toBe(true);
      expect(validarValor(p.clave, p.max, nivel).ok).toBe(true);
    });

    it.each(nivelesNoAutorizados(p))(
      'en %s (más bajo que cambiaDesde) da nivel_no_autorizado',
      (nivel) => {
        expect(validarValor(p.clave, p.defecto, nivel)).toEqual({
          ok: false,
          motivo: 'nivel_no_autorizado',
        });
      },
    );

    it.each(niveles)(
      'en %s rechaza un valor hacia menos privacidad frente a la referencia',
      (nivel) => {
        if (!p.privacidad) return;
        if (p.privacidad === 'solo_bajar') {
          // La referencia es el mínimo: cualquier valor mayor es menos privado.
          expect(validarValor(p.clave, redondea(p.min + paso(p)), nivel, p.min)).toEqual({
            ok: false,
            motivo: 'menos_privado',
          });
          expect(validarValor(p.clave, p.min, nivel, p.min).ok).toBe(true);
        } else {
          expect(validarValor(p.clave, redondea(p.max - paso(p)), nivel, p.max)).toEqual({
            ok: false,
            motivo: 'menos_privado',
          });
          expect(validarValor(p.clave, p.max, nivel, p.max).ok).toBe(true);
        }
      },
    );

    it.each(niveles)('en %s rechaza un valor fuera del rango que llega de arriba', (nivel) => {
      const medio = (p.min + p.max) / 2;
      const mitad = p.tipo === 'entero' ? Math.ceil(medio) : redondea(medio);
      if (mitad <= p.min) return;
      // El rango que llega deja fuera el mínimo del catálogo.
      const rango = { min: mitad, max: p.max };
      const bajo = validarValor(p.clave, p.min, nivel, undefined, rango);
      expect(bajo.ok).toBe(false);
      expect(!bajo.ok && bajo.motivo).toBe('fuera_de_rango');
      // Un valor dentro del rango que llega, sin privacidad, pasa.
      if (!p.privacidad)
        expect(validarValor(p.clave, mitad, nivel, undefined, rango).ok).toBe(true);
    });

    it('validarRangoAbajo exige que contenga el valor y quepa arriba', () => {
      const valor = p.defecto;
      expect(validarRangoAbajo(p.clave, valor, { min: p.min, max: p.max }).ok).toBe(true);
      // No contiene el valor.
      expect(validarRangoAbajo(p.clave, valor, { min: valor + paso(p), max: p.max })).toEqual({
        ok: false,
        motivo: 'fuera_de_rango',
      });
      // Se sale del catálogo.
      expect(
        validarRangoAbajo(p.clave, valor, { min: p.min, max: redondea(p.max + paso(p)) }),
      ).toEqual({ ok: false, motivo: 'fuera_de_rango' });
      // Se sale del rango que llega.
      if (valor > p.min) {
        expect(
          validarRangoAbajo(p.clave, valor, { min: p.min, max: p.max }, { min: valor, max: p.max }),
        ).toEqual({ ok: false, motivo: 'fuera_de_rango' });
      }
      // Min mayor que max.
      expect(validarRangoAbajo(p.clave, valor, { min: p.max, max: p.min }).ok).toBe(
        p.min === p.max,
      );
    });
  });

  it('un parámetro de texto no lleva rango abajo', () => {
    expect(
      validarRangoAbajo('ia.modelo_bedrock', 'us.amazon.nova-2-lite-v1:0', { min: 1, max: 2 }),
    ).toEqual({ ok: false, motivo: 'fuera_de_rango' });
  });

  it('un texto fuera de la lista da valor_no_permitido en todos los niveles permitidos', () => {
    for (const p of configurables) {
      if (p.tipo !== 'texto') continue;
      for (const nivel of nivelesPermitidos(p)) {
        expect(validarValor(p.clave, 'inventado', nivel)).toEqual({
          ok: false,
          motivo: 'valor_no_permitido',
        });
      }
    }
  });
});
