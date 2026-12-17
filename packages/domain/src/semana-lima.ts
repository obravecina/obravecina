/**
 * Semana de la opinión: lunes a domingo en America/Lima (003/research.md D-41).
 * El cambio de semana ocurre a la medianoche de Lima, no a la de UTC. La semana la define
 * el momento de la captura, y el lunes queda como fecha AAAA-MM-DD (data-model.md `opiniones`).
 */
import { periodoDia } from './identificador-rotativo.js';

const ZONA_LIMA = 'America/Lima';

/** Lunes de la semana de Lima que contiene `fecha`, como `AAAA-MM-DD`. */
export function lunesSemanaLima(fecha: Date): string {
  const [anio = 0, mes = 1, dia = 1] = periodoDia(fecha, ZONA_LIMA).split('-').map(Number);
  const local = new Date(Date.UTC(anio, mes - 1, dia));
  const diaSemana = local.getUTCDay() || 7; // lunes = 1 … domingo = 7
  local.setUTCDate(local.getUTCDate() - (diaSemana - 1));
  return local.toISOString().slice(0, 10);
}

/** `true` si los dos instantes caen en la misma semana de Lima. */
export function mismaSemanaLima(a: Date, b: Date): boolean {
  return lunesSemanaLima(a) === lunesSemanaLima(b);
}
