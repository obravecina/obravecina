import { parametro } from './configuracion/catalogo.js';
import { identificadorRotativo } from './identificador-rotativo.js';
import { lunesSemanaLima } from './semana-lima.js';

/** Principio V: un resultado se publica solo con 10 o más opiniones. */
export const MINIMO_OPINIONES_PARA_PUBLICAR = 10;

export function puedePublicarResultado(totalOpiniones: number): boolean {
  return Number.isInteger(totalOpiniones) && totalOpiniones >= MINIMO_OPINIONES_PARA_PUBLICAR;
}

/** Lunes de la semana de Lima de la captura (D-41). El envío posterior no cambia la semana. */
export function semanaDeCaptura(capturadaEn: Date): string {
  return lunesSemanaLima(capturadaEn);
}

/**
 * D-41: identificador anónimo semanal.
 * `HMAC(clave opinion_semana, token ‖ punto ‖ semana)`. Nunca contiene el token.
 */
export async function idAnonimoOpinion(
  claveSemana: Uint8Array,
  tokenDispositivo: string,
  puntoId: string,
  semana: string,
): Promise<string> {
  return identificadorRotativo(
    claveSemana,
    tokenDispositivo,
    'opinion_semana',
    `${puntoId}:${semana}`,
  );
}

/**
 * Hasta cuándo se guarda la clave de la semana. Una opinión puede llegar desde la cola hasta el
 * máximo del rango de `captura.envio_pendiente_max_horas` después de terminada la semana.
 */
export function finDeRetencionClaveSemana(lunes: string): Date {
  const p = parametro('captura.envio_pendiente_max_horas');
  const maxHoras = p.tipo === 'texto' ? 0 : p.max;
  const inicioLunesLima = new Date(`${lunes}T05:00:00.000Z`);
  return new Date(inicioLunesLima.getTime() + 7 * 86_400_000 + maxHoras * 3_600_000);
}
