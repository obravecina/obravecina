import { useTranslation } from 'react-i18next';
import type { ResultadoWeb } from './tipos.js';

/** Semanas de la ventana, leídas de `ultimas_{n}_semanas` (el número sale del catálogo). */
function semanasDe(ventana: string): string {
  return /(\d+)/.exec(ventana)?.[1] ?? '';
}

/**
 * Ánimo del barrio (007 US2; FR-004, SC-006): promedio, calificaciones y temas de una obra o de un
 * punto. Con menos opiniones que el mínimo no muestra ninguna cifra: solo dice que todavía hay
 * pocas. Los números ya vienen de la API con la regla de 10 aplicada.
 */
export function Animo({
  resultado,
  nivel,
}: {
  readonly resultado: ResultadoWeb;
  /** Nivel del título: 2 para la obra, 4 para un punto (dentro de su `h3`). */
  readonly nivel: 2 | 4;
}) {
  const { t } = useTranslation();
  const Titulo = nivel === 2 ? 'h2' : 'h4';
  const hayCifras =
    !resultado.pocasOpiniones && resultado.promedio !== null && resultado.distribucion !== null;
  return (
    <section
      className="publica-animo"
      aria-label={t(nivel === 2 ? 'publica.animo.deLaObra' : 'publica.animo.delPunto')}
    >
      <Titulo>{t('publica.animo.titulo')}</Titulo>
      {hayCifras ? (
        <>
          <p>
            {t('publica.animo.base', {
              base: resultado.base,
              semanas: semanasDe(resultado.ventana),
            })}
          </p>
          <p>
            <strong>{t('publica.animo.promedio', { valor: resultado.promedio })}</strong>
          </p>
          <ul aria-label={t('publica.animo.distribucion')}>
            {[...(resultado.distribucion ?? [])].reverse().map((cantidad, i) => (
              <li key={i}>
                {t('publica.animo.estrellas', {
                  n: (resultado.distribucion?.length ?? 0) - i,
                  cantidad,
                })}
              </li>
            ))}
          </ul>
          {resultado.temasTop && resultado.temasTop.length > 0 && (
            <>
              <p>{t('publica.temas.titulo')}</p>
              <ul>
                {resultado.temasTop.map((tema) => (
                  <li key={tema.tema}>
                    {t('publica.temas.conteo', { tema: tema.tema, cantidad: tema.cantidad })}
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      ) : (
        <>
          <p>{t('publica.animo.pocasOpiniones')}</p>
          <p>{t('publica.animo.pocasOpinionesAyuda')}</p>
        </>
      )}
    </section>
  );
}
