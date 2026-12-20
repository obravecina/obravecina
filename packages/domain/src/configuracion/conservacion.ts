/**
 * Conservación de fotos (009 FR-019; research.md D-143). Cuándo vence una captura y cuándo está
 * "por vencer". Es la misma regla que `capturas_vencidas_por_plazo` y `v_panel_cola_fotos` en la
 * base; aquí sin dependencias de nube (principio VI).
 *
 * - Las que esperan moderación (`en_cuarentena` y `revisada`) vencen `fotos.cuarentena_max_dias`
 *   después de `enviada_en`.
 * - Las aprobadas vencen `fotos.aprobadas_tras_cierre_dias` después de que la obra terminó. Con
 *   la obra sin terminar o reabierta (`terminada_en` nula) el plazo no corre.
 * - Las rechazadas se borran al rechazarlas (004 D-52) y las reservadas o vencidas no tienen foto.
 */

const DIA_MS = 24 * 60 * 60 * 1000;

export type EstadoCaptura =
  'reservada' | 'en_cuarentena' | 'revisada' | 'aprobada' | 'rechazada' | 'vencida';

export interface CapturaConservacion {
  readonly estado: EstadoCaptura;
  readonly enviadaEn: Date;
}

export interface ObraConservacion {
  /** Cuándo terminó la obra; `null` si sigue activa o se reabrió. */
  readonly terminadaEn: Date | null;
}

/** Valores vigentes de la municipalidad de la obra. */
export interface PlazosConservacion {
  readonly cuarentenaMaxDias: number;
  readonly aprobadasTrasCierreDias: number;
}

export function venceEn(
  captura: CapturaConservacion,
  obra: ObraConservacion,
  parametros: PlazosConservacion,
): Date | null {
  if (captura.estado === 'en_cuarentena' || captura.estado === 'revisada') {
    return new Date(captura.enviadaEn.getTime() + parametros.cuarentenaMaxDias * DIA_MS);
  }
  if (captura.estado === 'aprobada' && obra.terminadaEn !== null) {
    return new Date(obra.terminadaEn.getTime() + parametros.aprobadasTrasCierreDias * DIA_MS);
  }
  return null;
}

/** Faltan `avisoDias` o menos para que venza (o ya venció y la tarea aún no la borró). */
export function porVencer(vence: Date | null, ahora: Date, avisoDias: number): boolean {
  if (vence === null) return false;
  return ahora.getTime() >= vence.getTime() - avisoDias * DIA_MS;
}

/**
 * Los objetos que guarda una captura: el suyo y el que pudo quedar en la etapa vecina
 * (`cuarentena/` ↔ `revisadas/`, 004 D-52). El borrado por plazo los quita todos.
 */
export function objetosDeCaptura(objeto: string): readonly string[] {
  const objetos = new Set([objeto]);
  if (objeto.startsWith('revisadas/'))
    objetos.add(`cuarentena/${objeto.slice('revisadas/'.length)}`);
  else if (objeto.startsWith('cuarentena/')) {
    objetos.add(`revisadas/${objeto.slice('cuarentena/'.length)}`);
  }
  return [...objetos];
}
