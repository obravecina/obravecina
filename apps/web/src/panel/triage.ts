import type { CasoColaWeb } from './tipos.js';

const HORA = 3600000;
const DIA = 24 * HORA;

export function antiguedad(creadoEn: string, ahora: number) {
  const ms = Math.max(0, ahora - Date.parse(creadoEn));
  return ms < DIA
    ? ({ unidad: 'horas', count: Math.floor(ms / HORA) } as const)
    : ({ unidad: 'dias', count: Math.floor(ms / DIA) } as const);
}

export function vencimiento(caso: Pick<CasoColaWeb, 'venceEn' | 'vencido'>, ahora: number) {
  if (!caso.venceEn) return null;
  const ms = Date.parse(caso.venceEn) - ahora;
  // El reloj local solo cuantifica el plazo. La cola decide si ya venció.
  if (caso.vencido) return { tipo: 'vencida', dias: Math.max(0, Math.floor(-ms / DIA)) } as const;
  if (ms <= 0 || new Date(caso.venceEn).toDateString() === new Date(ahora).toDateString())
    return { tipo: 'hoy' } as const;
  return { tipo: 'faltan', dias: Math.ceil(ms / DIA) } as const;
}
