import { useState, useId } from 'react';
import { useTranslation } from 'react-i18next';
export function AtribucionMapa({ real }: { real: boolean }) {
  const { t } = useTranslation();
  const [abierto, mostrar] = useState(false);
  const id = useId();
  return (
    <>
      <div className="mapa-pie">
        {t(real ? 'mapa.atribucionCorta' : 'mapa.demoCorta')}
        {real && <span>{t('mapa.datos')}</span>}
        <button
          className="boton boton-secundario"
          type="button"
          aria-label={t('mapa.creditos')}
          aria-expanded={abierto}
          aria-controls={id}
          onClick={() => mostrar(!abierto)}
        >
          {t('mapa.info')}
        </button>
      </div>
      <p id={id} hidden={!abierto}>
        {real ? (
          <>
            {t('mapa.atribucion')} ·{' '}
            <a href="https://www.openstreetmap.org/copyright">{t('mapa.licencia')}</a>{' '}
            {t('mapa.pieReal')}
          </>
        ) : (
          t('mapa.pie')
        )}
      </p>
    </>
  );
}
