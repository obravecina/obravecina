import { useTranslation } from 'react-i18next';

/** FR-013: antes de pedir cualquier permiso, para qué sirve cada uno. */
export function ExplicacionPermisos() {
  const { t } = useTranslation();
  return (
    <section>
      <h2>{t('permisos.titulo')}</h2>
      <ul>
        <li>{t('permisos.ubicacion')}</li>
        <li>{t('permisos.camara')}</li>
        <li>{t('permisos.orientacion')}</li>
      </ul>
    </section>
  );
}
