import { parametro } from './configuracion/index.js';
import { zonaHorariaDe } from './configuracion/paises.js';
import { diferenciaAngulo } from './geo.js';

/**
 * Reglas de la captura guiada (001 FR-006 a FR-010, FR-016 a FR-018; research.md D-08, D-17 y
 * D-21). Las tolerancias y los plazos de comportamiento llegan como argumentos, leídos del
 * catálogo. Lo que sigue son constantes técnicas, ajustables tras las pruebas en campo.
 */

/** Tiempo que la imagen debe seguir alineada para disparar sola (D-21, FR-007). */
export const ESTABLE_MS = 500;
/** Coincidencia mínima con la silueta, de 0 a 1 (D-21; la calcula el Worker de alineación). */
export const UMBRAL_COINCIDENCIA = 0.6;
/** Vigencia del POST firmado de subida (D-08). */
export const VIGENCIA_SUBIDA_S = 300;
/** Vigencia de la URL firmada de lectura de la silueta (D-08). */
export const VIGENCIA_SILUETA_S = 600;
/** Una reserva sin archivo pasa a `vencida` después de este tiempo (data-model.md `capturas`). */
export const RESERVA_VENCE_MS = 15 * 60_000;
/** Tamaño máximo de la foto difuminada (D-08 y `PedidoCaptura.bytes` del contrato). */
export const MAX_BYTES_FOTO = 1_048_576;
/** Adelanto aceptado del reloj del teléfono respecto del servidor. */
export const TOLERANCIA_RELOJ_MS = 5 * 60_000;
/**
 * Zona horaria del día de FR-017, la del perfil del país por defecto (009 FR-015). Igual que la
 * unicidad de `capturas`.
 */
export const ZONA_HORARIA_PAIS = zonaHorariaDe();

const HORA_MS = 3_600_000;

export type ModoGuia = 'completa' | 'solo_silueta' | 'sin_silueta' | 'manual';

export interface SensoresDisponibles {
  readonly brujula: boolean;
  readonly inclinacion: boolean;
  /** El punto tiene silueta (una foto aprobada). */
  readonly silueta: boolean;
}

/** FR-006, FR-008, FR-010 y FR-016: el modo de guía según lo que hay. */
export function modoDeGuia(d: SensoresDisponibles): ModoGuia {
  if (d.silueta) return d.brujula ? 'completa' : 'solo_silueta';
  return d.brujula ? 'sin_silueta' : 'manual';
}

export interface LecturaGuia {
  /** Rumbo del teléfono en grados [0, 360). */
  readonly rumbo?: number;
  /** Inclinación en grados: 0 es vertical, positivo hacia arriba. */
  readonly inclinacion?: number;
  /** Coincidencia con la silueta, de 0 a 1. */
  readonly coincidencia?: number;
}

export interface ReferenciaPunto {
  readonly rumbo: number;
  readonly inclinacion: number;
}

export interface ToleranciasGuia {
  readonly rumboGrados: number;
  readonly inclinacionGrados: number;
}

function dentro(valor: number | undefined, ok: (v: number) => boolean): boolean {
  return valor !== undefined && Number.isFinite(valor) && ok(valor);
}

/**
 * FR-007: ¿la lectura cumple lo que el modo exige? La inclinación se exige si el teléfono la da.
 * El modo manual nunca dispara solo.
 */
export function alineado(
  modo: ModoGuia,
  lectura: LecturaGuia,
  referencia: ReferenciaPunto,
  tolerancias: ToleranciasGuia,
): boolean {
  if (modo === 'manual') return false;
  if (
    lectura.inclinacion !== undefined &&
    !dentro(
      lectura.inclinacion,
      (v) => Math.abs(v - referencia.inclinacion) <= tolerancias.inclinacionGrados,
    )
  ) {
    return false;
  }
  const rumboOk = () =>
    dentro(lectura.rumbo, (v) => diferenciaAngulo(v, referencia.rumbo) <= tolerancias.rumboGrados);
  const siluetaOk = () => dentro(lectura.coincidencia, (v) => v >= UMBRAL_COINCIDENCIA);
  switch (modo) {
    case 'completa':
      return rumboOk() && siluetaOk();
    case 'solo_silueta':
      return siluetaOk();
    case 'sin_silueta':
      return rumboOk();
  }
}

/** FR-007: dispara cuando la alineación se mantiene `ESTABLE_MS` sin cortes. */
export class DisparadorEstable {
  #desde: number | undefined;

  /** `t` en milisegundos, creciente. Devuelve `true` cuando hay que disparar. */
  actualizar(t: number, estaAlineado: boolean): boolean {
    if (!estaAlineado) {
      this.#desde = undefined;
      return false;
    }
    this.#desde ??= t;
    return t - this.#desde >= ESTABLE_MS;
  }

  reiniciar(): void {
    this.#desde = undefined;
  }
}

/** FR-009: el disparo manual aparece a los `disparoManualTrasS` de cámara activa. */
export function manualDisponible(
  camaraActivaDesdeMs: number | undefined,
  ahoraMs: number,
  disparoManualTrasS: number,
): boolean {
  return (
    camaraActivaDesdeMs !== undefined && ahoraMs - camaraActivaDesdeMs >= disparoManualTrasS * 1000
  );
}

export type ValidacionCapturadaEn = 'ok' | 'futura' | 'vencida';

/** FR-018 y data-model.md `capturas.capturada_en`. */
export function validarCapturadaEn(
  capturadaEn: Date,
  ahora: Date,
  envioPendienteMaxHoras: number,
): ValidacionCapturadaEn {
  const t = capturadaEn.getTime();
  if (!Number.isFinite(t) || t > ahora.getTime() + TOLERANCIA_RELOJ_MS) return 'futura';
  if (ahora.getTime() - t >= envioPendienteMaxHoras * HORA_MS) return 'vencida';
  return 'ok';
}

/** Instante UTC en que empieza el día siguiente a `dia` (`AAAA-MM-DD`) en la zona horaria. */
function finDelDiaLocal(dia: string, zonaHoraria: string): Date {
  const [anio = 0, mes = 1, d = 1] = dia.split('-').map(Number);
  const supuesto = Date.UTC(anio, mes - 1, d + 1);
  const partes = new Intl.DateTimeFormat('en-US', {
    timeZone: zonaHoraria,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(new Date(supuesto));
  const v = (tipo: string) => Number(partes.find((p) => p.type === tipo)?.value ?? 0);
  const localComoUtc = Date.UTC(
    v('year'),
    v('month') - 1,
    v('day'),
    v('hour'),
    v('minute'),
    v('second'),
  );
  return new Date(supuesto - (localComoUtc - supuesto));
}

/**
 * D-07 y FR-017: hasta cuándo se guarda la clave de un día. Una foto de ese día puede llegar
 * desde la cola hasta el máximo del rango de `captura.envio_pendiente_max_horas` después de
 * terminado el día, y su reserva tiene que poder confirmarse.
 */
export function finDeRetencionClaveDia(dia: string, zonaHoraria: string): Date {
  const p = parametro('captura.envio_pendiente_max_horas');
  const maxHoras = p.tipo === 'texto' ? 0 : p.max;
  return new Date(
    finDelDiaLocal(dia, zonaHoraria).getTime() + maxHoras * HORA_MS + RESERVA_VENCE_MS + HORA_MS,
  );
}
