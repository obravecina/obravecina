import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { esIdioma } from '../i18n/index.js';
import { leerCanalesMunicipalidad, type CanalVecino } from './canales.js';

/**
 * Paso de Denuncia (006 US4; FR-019): el canal oficial de denuncias de la municipalidad y el
 * aviso de que una persona leerá el caso. "Seguir" lleva al formulario con `via = denuncia`.
 */
export function Denuncia({
  cui,
  alSeguir,
  alVolver,
  ejecutar,
}: {
  readonly cui: string;
  readonly alSeguir: () => void;
  readonly alVolver: () => void;
  readonly ejecutar?: typeof fetch;
}) {
  const { t, i18n } = useTranslation();
  const en = esIdioma(i18n.language) && i18n.language === 'en';
  const [canales, setCanales] = useState<readonly CanalVecino[]>();

  useEffect(() => {
    let vivo = true;
    void leerCanalesMunicipalidad(cui, ejecutar).then((c) => {
      if (vivo) setCanales(c.filter((x) => x.tipo === 'denuncia'));
    });
    return () => {
      vivo = false;
    };
  }, [cui, ejecutar]);

  return (
    <main>
      <h1>{t('caso.denuncia.titulo')}</h1>
      <p>{t('caso.denuncia.intro')}</p>
      {canales?.length === 0 && <p>{t('caso.denuncia.sinCanal')}</p>}
      <ul>
        {canales?.map((c) => {
          const nombre = en ? c.nombreEn : c.nombreEs;
          return (
            <li key={`${c.nombreEs}-${c.telefono ?? c.enlace}`}>
              {c.telefono && (
                <a href={`tel:${c.telefono.replace(/[^\d+]/g, '')}`}>
                  {t('caso.denuncia.llamar', { nombre, telefono: c.telefono })}
                </a>
              )}{' '}
              {c.enlace && (
                <a href={c.enlace} rel="noopener noreferrer" target="_blank">
                  {t('caso.denuncia.abrir', { nombre })}
                </a>
              )}
            </li>
          );
        })}
      </ul>
      <p>{t('caso.denuncia.aviso')}</p>
      <button type="button" onClick={alSeguir}>
        {t('caso.denuncia.seguir')}
      </button>{' '}
      <button type="button" onClick={alVolver}>
        {t('caso.denuncia.volver')}
      </button>
    </main>
  );
}
