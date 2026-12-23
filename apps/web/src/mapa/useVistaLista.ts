import { useState } from 'react';
import type { EstadoUbicacion } from './ubicacion.js';
export type VistaLista = 'por_obra' | 'cercanos';
export function useVistaLista(estado: EstadoUbicacion) {
  const [elegida, elegir] = useState<VistaLista>();
  const vista: VistaLista = estado === 'ok' ? (elegida ?? 'cercanos') : 'por_obra';
  return { vista, elegir };
}
