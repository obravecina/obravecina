/**
 * Curva de esperas de los reintentos (D-119, FR-011). Todo sale de parámetros del catálogo
 * (principio XIII): `webhook.timeout_envio_seg` y `webhook.reintentos_max_horas`. El 2 (base) y el
 * 6 (factor) son la forma de la curva, documentada en `contracts/eventos.md`.
 */

export interface ParametrosEsperas {
  /** `webhook.timeout_envio_seg`. */
  readonly timeoutEnvioSeg: number;
  /** `webhook.reintentos_max_horas`. */
  readonly reintentosMaxHoras: number;
}

const SEGUNDOS_POR_HORA = 3600;
const MS_POR_HORA = 3_600_000;
const BASE = 2;
const FACTOR = 6;
const FLUCTUACION = 0.2;

/**
 * Segundos que deben pasar antes del intento `n` (n ≥ 2): `min(2^(n−2) × 6 × timeout, tope)` con
 * ±20 % de fluctuación. `azar` devuelve un número en [0, 1). Es un "no antes de": el reintento
 * ocurre en la siguiente oportunidad de envío de la instalación. El primer intento no espera.
 */
export function esperaAntesDeIntento(
  n: number,
  parametros: ParametrosEsperas,
  azar: () => number,
): number {
  if (!Number.isInteger(n) || n < 1) throw new Error('El número de intento debe ser un entero ≥ 1');
  if (n === 1) return 0;
  const tope = parametros.reintentosMaxHoras * SEGUNDOS_POR_HORA;
  const base = Math.min(BASE ** (n - 2) * FACTOR * parametros.timeoutEnvioSeg, tope);
  return base * (1 - FLUCTUACION + 2 * FLUCTUACION * azar());
}

/** Si ya pasaron `webhook.reintentos_max_horas` desde que se creó el evento. */
export function vencioPlazo(
  creadoEn: Date | number,
  ahora: Date | number,
  reintentosMaxHoras: number,
): boolean {
  const desde = typeof creadoEn === 'number' ? creadoEn : creadoEn.getTime();
  const hasta = typeof ahora === 'number' ? ahora : ahora.getTime();
  return hasta - desde >= reintentosMaxHoras * MS_POR_HORA;
}
