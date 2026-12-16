/** Rectángulo inicial del mapa de demostración. Cubre los puntos inventados de las semillas. */
export const ZONA_DEMO = {
  oeste: -77.05,
  sur: -12.12,
  este: -77.01,
  norte: -12.08,
  lng: -77.03,
  lat: -12.1,
} as const;

export const MAPA_PMTILES = '/mapas/demostracion.pmtiles';

export function bboxDeZona(zona: typeof ZONA_DEMO = ZONA_DEMO): string {
  return `${zona.oeste},${zona.sur},${zona.este},${zona.norte}`;
}
