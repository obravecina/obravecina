import { useTranslation } from 'react-i18next';
import { NotaIdioma } from './Respuestas.js';
import type { PreguntaFrecuenteWeb } from './tipos.js';

/** Preguntas frecuentes de la obra (007 US2; FR-015), con la misma nota de idioma que las respuestas. */
export function PreguntasFrecuentes({
  preguntas,
}: {
  readonly preguntas: readonly PreguntaFrecuenteWeb[];
}) {
  const { t } = useTranslation();
  if (preguntas.length === 0) return null;
  return (
    <section aria-label={t('publica.preguntas.titulo')}>
      <h2>{t('publica.preguntas.titulo')}</h2>
      {preguntas.map((p) => (
        <details key={p.id} className="acordeon">
          <summary lang={p.pregunta.idioma}>{p.pregunta.texto}</summary>
          <p lang={p.respuesta.idioma}>{p.respuesta.texto}</p>
          <NotaIdioma texto={p.respuesta} />
        </details>
      ))}
    </section>
  );
}
