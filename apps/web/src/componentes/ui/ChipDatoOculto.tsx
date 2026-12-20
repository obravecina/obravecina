import { DATO_OCULTO_EN, DATO_OCULTO_ES } from '@obravecina/domain';
import { Fragment } from 'react';
import { useTranslation } from 'react-i18next';

const MARCADORES = [DATO_OCULTO_ES, DATO_OCULTO_EN];

/** Reemplaza los marcadores de dato oculto del filtro de datos personales por un chip. */
export function ChipDatoOculto({ texto }: { texto: string }) {
  const { t } = useTranslation();
  let partes: string[] = [texto];
  for (const marcador of MARCADORES) {
    partes = partes.flatMap((parte) =>
      parte === marcador
        ? [parte]
        : parte.split(marcador).flatMap((p, i) => (i === 0 ? [p] : [marcador, p])),
    );
  }
  return (
    <>
      {partes.map((parte, i) =>
        MARCADORES.includes(parte) ? (
          <span key={i} className="chip-oculto" aria-label={t('ui.datoOculto')}>
            {parte}
          </span>
        ) : (
          <Fragment key={i}>{parte}</Fragment>
        ),
      )}
    </>
  );
}
