import { numeroVigente } from './configuracion/catalogo.js';
import { lunesSemanaLima } from './semana-lima.js';

/**
 * Resultados públicos de la opinión (FR-010, FR-022, FR-023; research.md D-45).
 * La misma regla que las vistas: solo opiniones `valida` de las últimas
 * `opinion.ventana_semanas` semanas, y cifras solo con `opinion.minimo_publicar` o más.
 */

/** Principio V: el mínimo por defecto del catálogo. `puedePublicarResultado` lee el vigente. */
export const MINIMO_OPINIONES_PARA_PUBLICAR = 10;

export function puedePublicarResultado(
  totalOpiniones: number,
  minimo: number = numeroVigente('opinion.minimo_publicar'),
): boolean {
  return Number.isInteger(totalOpiniones) && totalOpiniones >= minimo;
}

export function ventanaSemanasVigente(): number {
  return numeroVigente('opinion.ventana_semanas');
}

/** Lunes `semanasAtras` semanas antes de `lunes`, en fecha `AAAA-MM-DD`. */
export function lunesAnterior(lunes: string, semanasAtras: number): string {
  const fecha = new Date(`${lunes}T12:00:00.000Z`);
  fecha.setUTCDate(fecha.getUTCDate() - semanasAtras * 7);
  return fecha.toISOString().slice(0, 10);
}

/** Semanas de la ventana móvil, de la más antigua a la actual, en America/Lima. */
export function semanasDeVentana(
  ahora: Date,
  ventana: number = ventanaSemanasVigente(),
): readonly string[] {
  const actual = lunesSemanaLima(ahora);
  const semanas: string[] = [];
  for (let atras = ventana - 1; atras >= 0; atras--) semanas.push(lunesAnterior(actual, atras));
  return semanas;
}

export interface OpinionParaResultado {
  readonly semana: string;
  readonly calificacion: number;
  readonly temas: readonly string[];
  readonly estado: 'valida' | 'separada';
}

export interface CifrasResultado {
  readonly base: number;
  readonly pocasOpiniones: boolean;
  readonly promedio: number | null;
  readonly distribucion: readonly number[] | null;
  readonly temasTop: readonly { readonly temaId: string; readonly cantidad: number }[] | null;
}

export interface SemanaTendencia {
  readonly semana: string;
  readonly base: number;
  readonly pocasOpiniones: boolean;
  readonly promedio: number | null;
}

function validasEn(
  opiniones: readonly OpinionParaResultado[],
  semanas: ReadonlySet<string>,
): OpinionParaResultado[] {
  return opiniones.filter((o) => o.estado === 'valida' && semanas.has(o.semana));
}

/** Agrega calificación, distribución y temas. Con menos del mínimo, las cifras son nulas. */
export function agregarResultado(
  opiniones: readonly OpinionParaResultado[],
  semanas: readonly string[],
  minimo: number = numeroVigente('opinion.minimo_publicar'),
): CifrasResultado {
  const enVentana = validasEn(opiniones, new Set(semanas));
  const base = enVentana.length;
  if (!puedePublicarResultado(base, minimo)) {
    return {
      base,
      pocasOpiniones: true,
      promedio: null,
      distribucion: null,
      temasTop: null,
    };
  }
  const distribucion = [0, 0, 0, 0, 0];
  const temas = new Map<string, number>();
  let suma = 0;
  for (const opinion of enVentana) {
    suma += opinion.calificacion;
    const indice = opinion.calificacion - 1;
    distribucion[indice] = (distribucion[indice] ?? 0) + 1;
    for (const tema of opinion.temas) temas.set(tema, (temas.get(tema) ?? 0) + 1);
  }
  const temasTop = [...temas.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([temaId, cantidad]) => ({ temaId, cantidad }));
  return {
    base,
    pocasOpiniones: false,
    promedio: Math.round((suma / base) * 100) / 100,
    distribucion,
    temasTop,
  };
}

/** Tendencia semanal: cifra solo si esa semana llega al mínimo (FR-023). */
export function tendenciaSemanal(
  opiniones: readonly OpinionParaResultado[],
  semanas: readonly string[],
  minimo: number = numeroVigente('opinion.minimo_publicar'),
): readonly SemanaTendencia[] {
  return semanas.map((semana) => {
    const deLaSemana = opiniones.filter((o) => o.estado === 'valida' && o.semana === semana);
    const base = deLaSemana.length;
    if (!puedePublicarResultado(base, minimo)) {
      return { semana, base, pocasOpiniones: true, promedio: null };
    }
    const suma = deLaSemana.reduce((total, o) => total + o.calificacion, 0);
    return {
      semana,
      base,
      pocasOpiniones: false,
      promedio: Math.round((suma / base) * 100) / 100,
    };
  });
}

export function ventanaContrato(ventana: number = ventanaSemanasVigente()): string {
  return `ultimas_${ventana}_semanas`;
}
