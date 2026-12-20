/**
 * Semana de la opinión: lunes a domingo en la zona horaria del perfil del país (America/Lima para
 * Perú; 003/research.md D-41 y 009 FR-015). El cambio de semana ocurre a la medianoche de esa zona,
 * no a la de UTC. La semana la define el momento de la captura, y el lunes queda como fecha
 * AAAA-MM-DD (data-model.md `opiniones`).
 */
import { zonaHorariaDe } from './configuracion/paises.js';
import { periodoDia } from './identificador-rotativo.js';

/**
 * Lunes de la semana local que contiene `fecha`, como `AAAA-MM-DD`. Sin `zonaHoraria`, la del país
 * por defecto (`pe`).
 */
export function lunesSemanaLima(fecha: Date, zonaHoraria: string = zonaHorariaDe()): string {
  const [anio = 0, mes = 1, dia = 1] = periodoDia(fecha, zonaHoraria).split('-').map(Number);
  const local = new Date(Date.UTC(anio, mes - 1, dia));
  const diaSemana = local.getUTCDay() || 7; // lunes = 1 … domingo = 7
  local.setUTCDate(local.getUTCDate() - (diaSemana - 1));
  return local.toISOString().slice(0, 10);
}

/** `true` si los dos instantes caen en la misma semana local. */
export function mismaSemanaLima(a: Date, b: Date, zonaHoraria: string = zonaHorariaDe()): boolean {
  return lunesSemanaLima(a, zonaHoraria) === lunesSemanaLima(b, zonaHoraria);
}
