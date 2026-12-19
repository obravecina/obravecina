import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { IDIOMAS, esIdioma } from '../i18n/index.js';
import { navegar } from '../componentes/Enlace.js';
import type { CasoConsultado } from './mis-casos.js';

/** Clave de `sessionStorage` con el código del caso anterior; el código nunca va en la URL. */
export const CLAVE_CASO_ANTERIOR = 'obravecina.casoAnterior';

type Reaccion = 'me_sirvio' | 'no_me_sirvio';

/**
 * Lo que la vecina ve de un caso: estado, y si hay, la respuesta aprobada en su idioma y el canal
 * general cuando se archivó (006 FR-027, FR-029). No muestra la pregunta de otra persona: solo la
 * de quien tiene el código. Con `codigo`, ofrece «Me sirvió» / «No me sirvió» mientras la última
 * respuesta no tenga reacción (FR-010, FR-012); un caso cerrado es de solo lectura y deja hacer una
 * pregunta nueva que lo enlaza como anterior (D-89).
 */
export function DetalleCaso({
  caso: inicial,
  codigo,
  ejecutar,
}: {
  readonly caso: CasoConsultado;
  readonly codigo?: string;
  readonly ejecutar?: typeof fetch;
}) {
  const { t, i18n } = useTranslation();
  const [caso, setCaso] = useState(inicial);
  const [error, setError] = useState<'error' | 'noDisponible'>();
  const [enviando, setEnviando] = useState(false);
  const lang = esIdioma(i18n.language) ? IDIOMAS[i18n.language].htmlLang : undefined;
  const fecha = (iso: string) => new Date(iso).toLocaleDateString(lang, { dateStyle: 'medium' });
  const canal = caso.canalGeneral;

  async function reaccionar(reaccion: Reaccion) {
    if (!codigo) return;
    setError(undefined);
    setEnviando(true);
    try {
      const r = await (ejecutar ?? fetch)('/api/v1/casos/reaccion', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ codigo, reaccion }),
      });
      if (r.ok) setCaso((await r.json()) as CasoConsultado);
      else setError(r.status === 409 ? 'noDisponible' : 'error');
    } catch {
      setError('error');
    } finally {
      setEnviando(false);
    }
  }

  function preguntarDeNuevo() {
    if (!codigo || !caso.obraCui) return;
    sessionStorage.setItem(CLAVE_CASO_ANTERIOR, codigo);
    navegar(`/obras/${encodeURIComponent(caso.obraCui)}/preguntar`);
  }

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
      {codigo && caso.respuesta?.puedeReaccionar && (
        <p>
          {t('caso.reaccion.pregunta')}{' '}
          <button type="button" disabled={enviando} onClick={() => void reaccionar('me_sirvio')}>
            {t('caso.reaccion.meSirvio')}
          </button>{' '}
          <button type="button" disabled={enviando} onClick={() => void reaccionar('no_me_sirvio')}>
            {t('caso.reaccion.noMeSirvio')}
          </button>
        </p>
      )}
      {error && <p role="alert">{t(`caso.reaccion.${error}`)}</p>}
      {caso.estado === 'cerrado' && (
        <>
          <p>{t('caso.reaccion.soloLectura')}</p>
          {codigo && caso.obraCui && (
            <button type="button" onClick={preguntarDeNuevo}>
              {t('caso.reaccion.nueva')}
            </button>
          )}
        </>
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
