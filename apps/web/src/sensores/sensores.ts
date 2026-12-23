import { modoDeGuia, type ModoGuia, type PosicionMedida } from '@obravecina/domain';
import { useEffect, useState } from 'react';

/**
 * Sensores de la captura (research.md D-20): ubicación con `watchPosition`, rumbo absoluto o
 * `webkitCompassHeading` (iOS) e inclinación. Sin WebXR (FR-011).
 */

interface LecturaOrientacion {
  readonly alpha?: number | null;
  readonly beta?: number | null;
  readonly absolute?: boolean;
  readonly webkitCompassHeading?: number;
}

/** Rumbo en grados [0, 360), o nada si el teléfono no tiene brújula. */
export function rumboDe(e: LecturaOrientacion): number | undefined {
  if (typeof e.webkitCompassHeading === 'number') return e.webkitCompassHeading;
  if (!e.absolute || typeof e.alpha !== 'number') return undefined;
  return (360 - e.alpha) % 360;
}

/** Inclinación en grados: 0 es vertical, positiva hacia arriba (como `@obravecina/domain`). */
export function inclinacionDe(e: LecturaOrientacion): number | undefined {
  return typeof e.beta === 'number' ? e.beta - 90 : undefined;
}

/** Resultado del permiso de orientación. `no_requerido` si el navegador no lo pide. */
export type PermisoOrientacion = 'concedido' | 'denegado' | 'no_requerido';

/** iOS pide permiso para la orientación, y solo dentro de un gesto del vecino. */
export async function pedirPermisoOrientacion(): Promise<PermisoOrientacion> {
  if (typeof DeviceOrientationEvent === 'undefined') return 'no_requerido';
  const pedir = (DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<string> })
    .requestPermission;
  if (typeof pedir !== 'function') return 'no_requerido';
  try {
    // Sin permiso, la guía sigue con lo que haya (FR-008).
    // Chromium puede responder `prompt` y aun así entregar la brújula: solo `denied` la apaga.
    const r = await pedir.call(DeviceOrientationEvent);
    if (r === 'granted') return 'concedido';
    if (r === 'denied') return 'denegado';
    return 'no_requerido';
  } catch {
    return 'denegado';
  }
}

export interface EstadoSensores {
  readonly posicion: PosicionMedida | undefined;
  readonly ubicacionDenegada: boolean;
  readonly rumbo: number | undefined;
  readonly inclinacion: number | undefined;
  readonly giro: number | undefined;
  readonly modo: ModoGuia;
}

/** Estado único de los sensores y el modo de guía (FR-016) según lo disponible. */
export function useSensores(silueta: boolean, brujulaPermitida = true): EstadoSensores {
  const [posicion, setPosicion] = useState<PosicionMedida>();
  const [ubicacionDenegada, setDenegada] = useState(false);
  const [giro, setGiro] = useState<number>();
  const [rumbo, setRumbo] = useState<number>();
  const [inclinacion, setInclinacion] = useState<number>();

  useEffect(() => {
    const id = navigator.geolocation?.watchPosition(
      (p) => {
        setDenegada(false);
        setPosicion({
          lat: p.coords.latitude,
          lng: p.coords.longitude,
          precisionM: p.coords.accuracy,
        });
      },
      (error) => setDenegada(error.code === error.PERMISSION_DENIED),
      { enableHighAccuracy: true },
    );
    const alOrientar = (e: Event) => {
      const lectura = e as DeviceOrientationEvent & LecturaOrientacion;
      // FR-008: sin permiso no se usa la brújula; la inclinación sí, si llega.
      if (brujulaPermitida) {
        const r = rumboDe(lectura);
        if (r !== undefined) setRumbo(r);
      }
      if (typeof lectura.gamma === 'number') setGiro(lectura.gamma);
      const i = inclinacionDe(lectura);
      if (i !== undefined) setInclinacion(i);
    };
    window.addEventListener('deviceorientationabsolute', alOrientar);
    window.addEventListener('deviceorientation', alOrientar);
    return () => {
      if (id !== undefined) navigator.geolocation.clearWatch(id);
      window.removeEventListener('deviceorientationabsolute', alOrientar);
      window.removeEventListener('deviceorientation', alOrientar);
    };
  }, [brujulaPermitida]);

  const modo = modoDeGuia({
    brujula: brujulaPermitida && rumbo !== undefined,
    inclinacion: inclinacion !== undefined,
    silueta,
  });
  return { posicion, ubicacionDenegada, rumbo, inclinacion, giro, modo };
}
