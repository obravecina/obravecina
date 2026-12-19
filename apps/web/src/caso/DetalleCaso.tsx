import { useTranslation } from 'react-i18next';
import { IDIOMAS, esIdioma } from '../i18n/index.js';
import type { CasoConsultado } from './mis-casos.js';

/**
 * Lo que la vecina ve de un caso: estado, y si hay, la respuesta aprobada en su idioma y el canal
 * general cuando se archivó (006 FR-027, FR-029). No muestra la pregunta de otra persona: solo la
 * de quien tiene el código.
 */
export function DetalleCaso({ caso }: { readonly caso: CasoConsultado }) {
  const { t, i18n } = useTranslation();
  const lang = esIdioma(i18n.language) ? IDIOMAS[i18n.language].htmlLang : undefined;
  const fecha = (iso: string) => new Date(iso).toLocaleDateString(lang, { dateStyle: 'medium' });
  const canal = caso.canalGeneral;
  return (
    <>
      <p>{t(`caso.estado.${caso.estado}`)}</p>
      {caso.pregunta && <blockquote>{caso.pregunta}</blockquote>}
      {caso.vencido && caso.ultimaActualizacionEn && (
        <p role="status">{t('caso.vencido', { fecha: fecha(caso.ultimaActualizacionEn) })}</p>
      )}
      {caso.respuesta && (
        <p lang={caso.respuesta.idioma}>
          {t('caso.mis.respuesta', {
            fecha: fecha(caso.respuesta.aprobadaEn),
            texto: caso.respuesta.texto,
          })}
        </p>
      )}
      {caso.estado === 'archivado' && canal && (
        <p>
          {t('caso.archivadoCanal', {
            nombre: i18n.language === 'en' ? canal.nombreEn : canal.nombreEs,
          })}{' '}
          {canal.telefono && <a href={`tel:${canal.telefono}`}>{canal.telefono}</a>}
        </p>
      )}
    </>
  );
}
