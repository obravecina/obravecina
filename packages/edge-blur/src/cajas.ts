import type { Caja, Rect } from './puertos.js';

/** Umbral de IoU de la unión de cajas (D-32). */
export const UMBRAL_IOU_NMS = 0.4;

/** Agranda la caja `margenPct` por lado y la recorta a la imagen (FR-002). */
export function aplicarMargen(
  zona: Rect,
  margenPct: number,
  anchoImagen: number,
  altoImagen: number,
): Rect {
  const margenX = zona.ancho * (margenPct / 100);
  const margenY = zona.alto * (margenPct / 100);
  const x1 = Math.max(0, zona.x - margenX);
  const y1 = Math.max(0, zona.y - margenY);
  const x2 = Math.min(anchoImagen, zona.x + zona.ancho + margenX);
  const y2 = Math.min(altoImagen, zona.y + zona.alto + margenY);
  return { x: x1, y: y1, ancho: Math.max(0, x2 - x1), alto: Math.max(0, y2 - y1) };
}

export function iou(a: Rect, b: Rect): number {
  const x1 = Math.max(a.x, b.x);
  const y1 = Math.max(a.y, b.y);
  const x2 = Math.min(a.x + a.ancho, b.x + b.ancho);
  const y2 = Math.min(a.y + a.alto, b.y + b.alto);
  const inter = Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
  const union = a.ancho * a.alto + b.ancho * b.alto - inter;
  return union <= 0 ? 0 : inter / union;
}

/**
 * Supresión de no máximos. Una caja sin solape con otra del mismo tipo se conserva siempre.
 */
export function nms(cajas: readonly Caja[], umbralIou = UMBRAL_IOU_NMS): Caja[] {
  const orden = [...cajas].sort((a, b) => b.confianza - a.confianza);
  const conservadas: Caja[] = [];
  for (const candidata of orden) {
    const choca = conservadas.some(
      (previa) => previa.tipo === candidata.tipo && iou(previa, candidata) > umbralIou,
    );
    if (!choca) conservadas.push(candidata);
  }
  return conservadas;
}

/** Pasa una caja del sistema del mosaico al de la foto original. */
export function aCoordenadasOriginales(caja: Caja, origenX: number, origenY: number): Caja {
  return { ...caja, x: caja.x + origenX, y: caja.y + origenY };
}
