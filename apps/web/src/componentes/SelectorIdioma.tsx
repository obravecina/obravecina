import { useTranslation } from 'react-i18next';
import { IDIOMAS, type Idioma } from '../i18n/index.js';

const CODIGOS = Object.keys(IDIOMAS) as Idioma[];

/** Selector ES/EN siempre visible. Cada botón se anuncia con el nombre del idioma en ese idioma. */
export function SelectorIdioma() {
  const { t, i18n } = useTranslation();
  return (
    <div role="group" aria-label={t('idioma.selector')} className="selector-idioma">
      {CODIGOS.map((codigo) => {
        const { corto, nombre } = IDIOMAS[codigo];
        const activo = i18n.resolvedLanguage === codigo;
        return (
          <button
            key={codigo}
            type="button"
            lang={codigo}
            aria-label={`${corto} · ${nombre}`}
            aria-pressed={activo}
            onClick={() => void i18n.changeLanguage(codigo)}
          >
            {corto}
          </button>
        );
      })}
    </div>
  );
}
