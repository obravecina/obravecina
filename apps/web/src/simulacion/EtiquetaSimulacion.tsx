import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import './simulacion.css';
export function EtiquetaSimulacion() {
  const { t, i18n } = useTranslation();
  useEffect(() => {
    document.title = t('simulacion.tituloPagina');
    return () => {
      document.title = i18n.t('app.titulo');
    };
  }, [t, i18n]);
  return (
    <p className="etiqueta-simulacion" role="note">
      {t('simulacion.etiqueta')}
    </p>
  );
}
