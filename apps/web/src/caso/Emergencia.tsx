import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Aviso } from '../componentes/ui/index.js';
import { esIdioma } from '../i18n/index.js';
import { leerCanalesMunicipalidad, TELEFONOS_EMERGENCIA, type CanalVecino } from './canales.js';

const TONO_ERROR = 'error';

/** Un botón `tel:` por canal con teléfono. Sin estado ni red: sirve también offline. */
export function Telefonos({ canales }: { readonly canales: readonly CanalVecino[] }) {
  const { t, i18n } = useTranslation();
  const en = esIdioma(i18n.language) && i18n.language === 'en';
  return (
    <ul className="telefonos">
      {canales
        .filter((c) => c.telefono)
        .map((c) => (
          <li key={`${c.tipo}-${c.telefono}`}>
            <a href={`tel:${(c.telefono ?? '').replace(/[^\d+]/g, '')}`}>
              {t('caso.emergencia.llamar', {
                nombre: en ? c.nombreEn : c.nombreEs,
                telefono: c.telefono ?? '',
              })}
            </a>
          </li>
        ))}
    </ul>
  );
}

/**
 * Paso de Emergencia (006 US4; FR-009, D-81). Muestra de inmediato los teléfonos del perfil de
 * país empaquetados en la app, sin esperar a la red, y suma los de la municipalidad si ya están
 * en caché. No guarda nada: el caso solo existe si el vecino sigue al formulario.
 */
export function Emergencia({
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
  const { t } = useTranslation();
  const [propios, setPropios] = useState<readonly CanalVecino[]>([]);

  useEffect(() => {
    let vivo = true;
    void leerCanalesMunicipalidad(cui, ejecutar).then((c) => {
      if (vivo) setPropios(c.filter((x) => x.tipo === 'emergencia' && x.telefono));
    });
    return () => {
      vivo = false;
    };
  }, [cui, ejecutar]);

  return (
    <main>
      <h1>{t('caso.emergencia.titulo')}</h1>
      <Aviso tono={TONO_ERROR}>{t('caso.emergencia.intro')}</Aviso>
      <Telefonos canales={TELEFONOS_EMERGENCIA} />
      {propios.length > 0 && (
        <section>
          <h2>{t('caso.emergencia.municipalidad')}</h2>
          <Telefonos canales={propios} />
        </section>
      )}
      <p>{t('caso.emergencia.pregunta')}</p>
      <button type="button" onClick={alSeguir}>
        {t('caso.emergencia.seguir')}
      </button>{' '}
      <button type="button" onClick={alVolver}>
        {t('caso.emergencia.volver')}
      </button>
    </main>
  );
}
