/**
 * Resolución del valor vigente de un parámetro (009 research.md D-139; FR-008 a FR-010).
 *
 * De arriba abajo: código → país → instalación → municipalidad → obra → punto. En cada nivel:
 * 1. el rango que llega es el del catálogo ∩ los `rangoAbajo` de los niveles de arriba;
 * 2. si el nivel fijó un valor autorizado, se **ajusta** a ese rango (no se ignora) y, si el
 *    parámetro protege la privacidad, al vigente de arriba;
 * 3. el resultado es el vigente para el nivel siguiente.
 *
 * Se ignoran: un nivel más bajo que `cambiaDesde`, un parámetro `solo_codigo`, un texto fuera de
 * la lista y un valor de otro tipo. La función SQL `parametro_vigente` hace el mismo cálculo;
 * las dos se prueban con `contracts/vectores-herencia.json`. Sin dependencias de nube.
 */
import { parametro, type CambiaDesde, type ValorParametro } from './catalogo.js';

/** Niveles que pueden fijar un valor, de arriba abajo. El punto hereda de la obra. */
export const NIVELES_RESOLUCION = [
  'pais',
  'instalacion',
  'municipalidad',
  'obra',
  'punto',
] as const;
export type NivelResolucion = (typeof NIVELES_RESOLUCION)[number];

/** De dónde viene el valor vigente: el nivel más bajo que fijó un valor no ignorado. */
export type Origen = 'codigo' | NivelResolucion;

/** Rango que un nivel deja a los de abajo. */
export interface Rango {
  readonly min: number;
  readonly max: number;
}

/** Lo que fijó un nivel: su valor y, si quiere, el rango que deja a los de abajo. */
export interface ValorDeNivel {
  readonly valor: ValorParametro;
  readonly rangoAbajo?: Rango;
}

export type ValoresPorNivel = Partial<Record<NivelResolucion, ValorDeNivel>>;

export interface Resolucion {
  readonly vigente: ValorParametro;
  readonly origen: Origen;
  /** El valor propio del nivel de `origen` cambió al resolver (rango o privacidad). */
  readonly ajustado: boolean;
  /** Rango que llega a un nivel (nulo en un parámetro de texto). */
  rangoParaNivel(nivel: NivelResolucion): Rango | null;
}

/** Índice del nivel más bajo que puede fijar el parámetro; -1 si solo cambia el código. */
export function indiceMasBajoPermitido(cambiaDesde: CambiaDesde): number {
  switch (cambiaDesde) {
    case 'solo_codigo':
      return -1;
    case 'pais':
      return 0;
    case 'instalacion':
      return 1;
    case 'municipalidad':
      return 2;
    case 'obra':
      return NIVELES_RESOLUCION.length - 1; // el nivel obra admite también el punto
  }
}

export function resolverParametro(clave: string, niveles: ValoresPorNivel = {}): Resolucion {
  const p = parametro(clave);
  const tope = indiceMasBajoPermitido(p.cambiaDesde);
  const rangos = new Map<NivelResolucion, Rango | null>();

  let vigente: ValorParametro = p.defecto;
  let origen: Origen = 'codigo';
  let ajustado = false;
  let min = p.tipo === 'texto' ? 0 : p.min;
  let max = p.tipo === 'texto' ? 0 : p.max;

  for (const [i, nivel] of NIVELES_RESOLUCION.entries()) {
    rangos.set(nivel, p.tipo === 'texto' ? null : { min, max });
    const propio = niveles[nivel];
    if (propio === undefined || i > tope) continue;
    const { valor, rangoAbajo } = propio;

    if (p.tipo === 'texto') {
      if (typeof valor === 'string' && p.permitidos.includes(valor)) {
        vigente = valor;
        origen = nivel;
        ajustado = false;
      }
      continue;
    }

    if (typeof valor !== 'number' || !Number.isFinite(valor)) continue;
    if (p.tipo === 'entero' && !Number.isInteger(valor)) continue;
    const arriba = vigente as number;
    let ajustada = Math.max(min, Math.min(max, valor));
    if (p.privacidad === 'solo_bajar') ajustada = Math.min(ajustada, arriba);
    else if (p.privacidad === 'solo_subir') ajustada = Math.max(ajustada, arriba);
    ajustado = ajustada !== valor;
    origen = nivel;
    vigente = ajustada;
    if (rangoAbajo) {
      min = Math.max(min, rangoAbajo.min);
      max = Math.min(max, rangoAbajo.max);
    }
  }

  return {
    vigente,
    origen,
    ajustado,
    rangoParaNivel: (nivel) => rangos.get(nivel) ?? null,
  };
}
