import type { TFunction } from 'i18next';
import type { DistanciaPunto } from './ubicacion.js';

/** «Estás a 350 m. Camina hacia el noreste.» o, desde 1000 m, en km. */
export function textoDistancia(t: TFunction, idioma: string, d: DistanciaPunto): string {
  const rumbo = t(`mapa.cardinal.${d.cardinal}`);
  return d.metros >= 1000
    ? t('mapa.distanciaKm', {
        km: (d.metros / 1000).toLocaleString(idioma, { maximumFractionDigits: 1 }),
        rumbo,
      })
    : t('mapa.distancia', { metros: d.metros, rumbo });
}
