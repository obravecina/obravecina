import { useTranslation } from 'react-i18next';
import { fechaLima, type RespuestaWeb, type TextoWeb } from './tipos.js';

/** Nota de idioma de un texto: «Publicado en español» o la traducción aprobada (FR-005, FR-014). */
export function NotaIdioma({ texto }: { readonly texto: TextoWeb }) {
  const { t } = useTranslation();
  if (texto.etiqueta === 'publicado_en_espanol') {
    return <p className="publica-nota">{t('publica.respuestas.publicadoEnEspanol')}</p>;
  }
  if (texto.etiqueta === 'traduccion_aprobada') {
    return <p className="publica-nota">{t('publica.respuestas.traduccionAprobada')}</p>;
  }
  return null;
}

/**
 * «Nos dijeron, hicimos» (007 US2; FR-005): las respuestas publicadas de la más reciente a la más
 * antigua, siempre firmadas por la municipalidad y nunca por quien las escribió.
 */
export function Respuestas({
  respuestas,
  municipalidad,
}: {
  readonly respuestas: readonly RespuestaWeb[];
  readonly municipalidad: string;
}) {
  const { t, i18n } = useTranslation();
  if (respuestas.length === 0) return null;
  return (
    <section aria-label={t('publica.respuestas.titulo')}>
      <h2>{t('publica.respuestas.titulo')}</h2>
      <ul>
        {respuestas.map((r) => (
          <li key={r.id}>
            <p lang={r.texto.idioma}>{r.texto.texto}</p>
            <NotaIdioma texto={r.texto} />
            <p>
              {t('publica.respuestas.publicadaEl', {
                fecha: fechaLima(r.publicadaEn, i18n.language),
              })}
            </p>
            <p>{t('publica.firma', { nombre: municipalidad })}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
