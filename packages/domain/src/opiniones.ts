/** Principio V: un resultado se publica solo con 10 o más opiniones. */
export const MINIMO_OPINIONES_PARA_PUBLICAR = 10;

export function puedePublicarResultado(totalOpiniones: number): boolean {
  return Number.isInteger(totalOpiniones) && totalOpiniones >= MINIMO_OPINIONES_PARA_PUBLICAR;
}

/**
 * Principio V: una opinión por persona, punto y semana.
 * La clave no guarda datos personales: `huellaVecino` es un identificador opaco.
 */
export function claveOpinionSemanal(huellaVecino: string, puntoId: string, fecha: Date): string {
  return `${huellaVecino}:${puntoId}:${semanaIso(fecha)}`;
}

/** Devuelve la semana ISO 8601 como `AAAA-Www`. */
export function semanaIso(fecha: Date): string {
  const d = new Date(Date.UTC(fecha.getUTCFullYear(), fecha.getUTCMonth(), fecha.getUTCDate()));
  const dia = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dia);
  const inicioAnio = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const semana = Math.ceil(((d.getTime() - inicioAnio.getTime()) / 86_400_000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(semana).padStart(2, '0')}`;
}
