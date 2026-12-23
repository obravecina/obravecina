import type { CasoColaWeb, TotalesCasosWeb } from './tipos.js';

export type FiltroCola = 'todos' | 'atencion_personal' | 'por_atender';
export type ClaveCategoria = 'emergencia' | 'peligro' | 'denuncia' | 'sensible';

export interface KpisCasos {
  readonly porAtender: number;
  readonly derivados: number;
  readonly vencidos: number;
}

export interface CategoriaCaso {
  readonly principal?: ClaveCategoria;
  readonly otras: readonly ClaveCategoria[];
}

const ESTADOS_POR_ATENDER = new Set(['abierto', 'en_revision', 'atencion_personal']);

/** Tres mini-KPI calculados desde `GET …/casos/totales` (FR-013, D-188). */
export function kpis(totales: TotalesCasosWeb): KpisCasos {
  return {
    porAtender:
      (totales.porEstado['abierto'] ?? 0) +
      (totales.porEstado['en_revision'] ?? 0) +
      (totales.porEstado['atencion_personal'] ?? 0),
    derivados:
      totales.derivadosPorBarrera.boton +
      totales.derivadosPorBarrera.lista +
      totales.derivadosPorBarrera.indeterminado,
    vencidos: totales.vencidos,
  };
}

/** Emergencia o peligro: van primero en la cola con borde rojo sutil (FR-015). */
export function esUrgente(caso: Pick<CasoColaWeb, 'via' | 'marca'>): boolean {
  return caso.via === 'emergencia' || caso.marca === 'peligro';
}

/** Orden estable que coloca emergencias y peligros arriba conservando el orden del servidor. */
export function ordenarUrgentes<T extends Pick<CasoColaWeb, 'via' | 'marca'>>(
  cola: readonly T[],
): T[] {
  const urgentes: T[] = [];
  const resto: T[] = [];
  for (const item of cola) {
    if (esUrgente(item)) urgentes.push(item);
    else resto.push(item);
  }
  return [...urgentes, ...resto];
}

/** Filtra la cola ya cargada en el cliente (FR-014). */
export function filtrar(cola: readonly CasoColaWeb[], filtro: FiltroCola): CasoColaWeb[] {
  if (filtro === 'atencion_personal') return cola.filter((c) => c.requierePersona);
  if (filtro === 'por_atender') return cola.filter((c) => ESTADOS_POR_ATENDER.has(c.estado));
  return [...cola];
}

/**
 * Consolida a un solo chip con la categoría más grave (FR-017):
 * emergencia > peligro > denuncia > sensible. Las demás van en `otras` para el nombre accesible.
 */
export function categoria(caso: Pick<CasoColaWeb, 'via' | 'marca'>): CategoriaCaso {
  const todas: ClaveCategoria[] = [];
  if (caso.via === 'emergencia') todas.push('emergencia');
  if (caso.marca === 'peligro') todas.push('peligro');
  if (caso.via === 'denuncia') todas.push('denuncia');
  if (caso.marca === 'sensible') todas.push('sensible');
  const [principal, ...otras] = todas;
  return principal ? { principal, otras } : { otras };
}
