import { useTranslation } from 'react-i18next';
import { Enlace } from '../Enlace.js';

export function Pie() {
  const { t } = useTranslation();
  return (
    <footer className="pie sobre-oscuro">
      <nav aria-label={t('pie.navegacion')}>
        <ul>
          <li>
            <Enlace href="/privacidad">{t('pie.privacidad')}</Enlace>
          </li>
          <li>
            <Enlace href="/como-funciona">{t('pie.comoFunciona')}</Enlace>
          </li>
        </ul>
      </nav>
      <p>{t('pie.licencia')}</p>
    </footer>
  );
}
