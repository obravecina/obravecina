import { useTranslation } from 'react-i18next';
import { Enlace } from '../Enlace.js';

/** Icono de la marca junto al nombre como texto vivo (FR-008): el nombre nunca es una imagen. */
export function Marca() {
  const { t } = useTranslation();
  return (
    <Enlace href="/" className="marca">
      <img src="/icono.svg" alt="" width={32} height={32} />
      <span>{t('app.nombre')}</span>
    </Enlace>
  );
}
