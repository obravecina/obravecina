import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { esIdioma } from '../i18n/index.js';

interface Frecuente {
  readonly pregunta: string;
  readonly respuesta: string;
  readonly idioma: 'es' | 'en';
  readonly traduccionAprobada?: boolean;
  readonly publicadaEnEspanol?: boolean;
}

/**
 * `/obras/:cui/preguntas-frecuentes` (006 US3; FR-023, FR-025). Solo las publicadas. En inglés
 * muestra la traducción aprobada con "Machine translation approved by the municipality", o el
 * texto en español con "Published in Spanish". Nunca lleva el caso de origen (FR-024).
 */
export function PreguntasFrecuentes({
  cui,
  ejecutar,
}: {
  readonly cui: string;
  readonly ejecutar?: typeof fetch;
}) {
  const { t, i18n } = useTranslation();
  const lang = esIdioma(i18n.language) ? i18n.language : 'es';
  const [lista, setLista] = useState<readonly Frecuente[]>();
  const [error, setError] = useState(false);

  useEffect(() => {
    let vivo = true;
    setLista(undefined);
    setError(false);
    void (async () => {
      try {
        const r = await (ejecutar ?? fetch)(
          `/api/v1/obras/${encodeURIComponent(cui)}/preguntas-frecuentes?lang=${lang}`,
        );
        if (!r.ok) throw new Error('respuesta');
        const datos = (await r.json()) as Frecuente[];
        if (vivo) setLista(datos);
      } catch {
        if (vivo) setError(true);
      }
    })();
    return () => {
      vivo = false;
    };
  }, [cui, lang, ejecutar]);

  return (
    <main>
      <h1>{t('caso.frecuentes.titulo')}</h1>
      <p>{t('caso.frecuentes.obra', { cui })}</p>
      {error ? (
        <p role="alert">{t('caso.frecuentes.error')}</p>
      ) : !lista ? (
        <p role="status">{t('caso.frecuentes.cargando')}</p>
      ) : lista.length === 0 ? (
        <p>{t('caso.frecuentes.vacia')}</p>
      ) : (
        <ul>
          {lista.map((f, i) => (
            <li key={`${i}-${f.pregunta}`}>
              <h2>{f.pregunta}</h2>
              <p>{f.respuesta}</p>
              {f.traduccionAprobada && <p>{t('caso.frecuentes.traduccionAprobada')}</p>}
              {f.publicadaEnEspanol && <p>{t('caso.frecuentes.publicadaEnEspanol')}</p>}
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
