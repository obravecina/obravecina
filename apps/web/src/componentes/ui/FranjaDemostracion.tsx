import { useTranslation } from 'react-i18next';

export function FranjaDemostracion() {
  const { t } = useTranslation();
  return (
    <div className="franja-demostracion sobre-oscuro" role="note">
      {t('publica.demostracion.franja')}
    </div>
  );
}
