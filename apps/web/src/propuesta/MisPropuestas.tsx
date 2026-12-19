import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { IDIOMAS, esIdioma } from '../i18n/index.js';
import { listarMisPropuestas, type MiPropuesta } from './mis-propuestas.js';

/** `/propuestas`: lo que este teléfono recuerda de sus propuestas (FR-005, FR-021). */
export function MisPropuestas({ fabrica = indexedDB }: { fabrica?: IDBFactory }) {
  const { t, i18n } = useTranslation();
  const [lista, setLista] = useState<readonly MiPropuesta[]>();
  useEffect(() => void listarMisPropuestas(fabrica).then(setLista), [fabrica]);
  const lang = esIdioma(i18n.language) ? IDIOMAS[i18n.language].htmlLang : undefined;
  const fecha = (iso: string) => new Date(iso).toLocaleDateString(lang, { dateStyle: 'medium' });
  return (
    <main>
      <h1>{t('propuesta.mis.titulo')}</h1>
      {lista?.length === 0 && <p>{t('propuesta.mis.vacia')}</p>}
      <ul>
        {lista?.map((p) => (
          <li key={p.id}>
            {p.codigo
              ? t('propuesta.mis.conCodigo', {
                  obra: p.cui,
                  fecha: fecha(p.enviadaEn),
                  codigo: p.codigo,
                })
              : t('propuesta.mis.sinCodigo', { obra: p.cui, fecha: fecha(p.enviadaEn) })}
            {p.noAceptada && (
              <>
                {' '}
                {t(`errores.propuestas.${p.noAceptada}` as 'errores.propuestas.pedido_invalido')}
              </>
            )}
          </li>
        ))}
      </ul>
    </main>
  );
}
