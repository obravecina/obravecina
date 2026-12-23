import { cardinal, distanciaM, rumbo, type Cardinal, type Coordenada } from '@obravecina/domain';
import type { PuntoPublico } from '../punto/punto.js';
import { UMBRAL_LEJOS_M } from './zona.js';

/** `esperando`: aún no hay posición y tampoco se negó: no se dice nada. */
export type EstadoUbicacion = 'ok' | 'esperando' | 'sin_ubicacion' | 'lejos';

export function distanciaAlMasCercanoM(
  posicion: Coordenada,
  puntos: readonly Coordenada[],
): number | undefined {
  let minima: number | undefined;
  for (const p of puntos) {
    const d = distanciaM(posicion, p);
    if (minima === undefined || d < minima) minima = d;
  }
  return minima;
}

/**
 * ¿Se pueden mostrar distancias? Sin permiso o sin GPS, no; y si el punto más cercano está a más de
 * `UMBRAL_LEJOS_M`, tampoco (una distancia de miles de km no ayuda a nadie).
 */
export function estadoUbicacion(
  posicion: Coordenada | undefined,
  ubicacionNoDisponible: boolean,
  puntos: readonly Coordenada[],
): EstadoUbicacion {
  if (!posicion) return ubicacionNoDisponible ? 'sin_ubicacion' : 'esperando';
  const minima = distanciaAlMasCercanoM(posicion, puntos);
  return minima !== undefined && minima > UMBRAL_LEJOS_M ? 'lejos' : 'ok';
}

export interface DistanciaPunto {
  readonly metros: number;
  readonly cardinal: Cardinal;
}

export function distanciaAlPunto(posicion: Coordenada, punto: Coordenada): DistanciaPunto {
  return {
    metros: Math.round(distanciaM(posicion, punto)),
    cardinal: cardinal(rumbo(posicion, punto)),
  };
}

/** Misma lista (mismos códigos y posiciones): evita rehacer marcadores y perder el foco. */
export function mismosPuntos(a: readonly PuntoPublico[], b: readonly PuntoPublico[]): boolean {
  return (
    a.length === b.length &&
    a.every((p, i) => {
      const q = b[i] as PuntoPublico;
      return (
        p.codigo === q.codigo &&
        p.lat === q.lat &&
        p.lng === q.lng &&
        p.nombrePublico === q.nombrePublico &&
        p.siluetaUrl === q.siluetaUrl &&
        p.municipalidadId === q.municipalidadId &&
        p.obra.nombre === q.obra.nombre &&
        p.obra.cui === q.obra.cui
      );
    })
  );
}
