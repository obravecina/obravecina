import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import type { VistaLista } from './useVistaLista.js';
import { UMBRAL_LEJOS_M } from './zona.js';
export function SelectorVista({
  vista,
  elegir,
  disponible,
}: {
  vista: VistaLista;
  elegir: (v: VistaLista) => void;
  disponible: boolean;
}) {
  const { t } = useTranslation();
  const motivo = useId();
  return (
    <>
      <div className="mapa-selector" role="group" aria-label={t('mapa.vista.grupo')}>
        <button
          type="button"
          aria-pressed={vista === 'por_obra'}
          onClick={() => elegir('por_obra')}
        >
          {t('mapa.vista.por_obra')}
        </button>
        <button
          type="button"
          aria-pressed={vista === 'cercanos'}
          aria-disabled={!disponible}
          aria-describedby={disponible ? undefined : motivo}
          onClick={() => disponible && elegir('cercanos')}
        >
          {t('mapa.vista.cercanos')}
        </button>
      </div>
      {!disponible && (
        <small id={motivo}>{t('mapa.cercanosNoDisponible', { km: UMBRAL_LEJOS_M / 1000 })}</small>
      )}
    </>
  );
}
