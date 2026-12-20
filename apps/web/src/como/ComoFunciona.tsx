import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { numeroVigente, type ValoresSimples } from '@obravecina/domain';
import { Enlace } from '../componentes/Enlace.js';
import { Tarjeta } from '../componentes/ui/index.js';
import { pedirListaObras, type ObraEnListaWeb } from '../inicio/lista-obras.js';

const PASOS = ['p1', 'p2', 'p3', 'p4', 'p5'] as const;
const TERMINOS = [
  'cui',
  'expediente',
  'residente',
  'supervisor',
  'valorizacion',
  'adicional',
  'ampliacion',
  'recepcion',
  'liquidacion',
] as const;
const MAX_DEMOSTRACION = 3;
const ID_PASOS = 'como-pasos';
const ID_SALVAGUARDAS = 'como-salvaguardas';
const ID_GLOSARIO = 'como-glosario';

/**
 * Guía estática (010 US4): todo el texto sale del catálogo y las cifras de las salvaguardas, de
 * `numeroVigente`. `valores` solo existe para probar que el texto sigue al catálogo.
 */
export function ComoFunciona({
  ejecutar,
  valores = {},
}: {
  readonly ejecutar?: typeof fetch;
  readonly valores?: Readonly<Record<string, ValoresSimples>>;
}) {
  const { t } = useTranslation();
  const pedir = ejecutar ?? ((...args: Parameters<typeof fetch>) => fetch(...args));
  const [demostracion, setDemostracion] = useState<readonly ObraEnListaWeb[]>([]);
  const numero = (clave: string) => numeroVigente(clave, valores[clave]);

  useEffect(() => {
    let vivo = true;
    pedirListaObras(pedir)
      .then((lista) => {
        if (vivo)
          setDemostracion(lista.obras.filter((o) => o.demostracion).slice(0, MAX_DEMOSTRACION));
      })
      .catch(() => undefined);
    return () => {
      vivo = false;
    };
    // `pedir` se rehace en cada render y solo envuelve `fetch`.
  }, [ejecutar]);

  const app = t('app.nombre');
  return (
    <main className="como-funciona">
      <h1>{t('como.titulo', { app })}</h1>
      <p>{t('como.intro', { app })}</p>

      <section aria-labelledby={ID_PASOS}>
        <h2 id={ID_PASOS}>{t('como.pasos.titulo')}</h2>
        <ol>
          {PASOS.map((p) => (
            <li key={p}>
              <strong>{t(`como.pasos.${p}.titulo`)}</strong> {t(`como.pasos.${p}.texto`)}
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby={ID_SALVAGUARDAS}>
        <h2 id={ID_SALVAGUARDAS}>{t('como.salvaguardas.titulo')}</h2>
        <ul aria-label={t('como.salvaguardas.lista')}>
          <li>
            {t('como.salvaguardas.unaOpinion', {
              count: numero('opinion.por_telefono_punto_semana'),
            })}
          </li>
          <li>{t('como.salvaguardas.umbral', { n: numero('opinion.minimo_publicar') })}</li>
          <li>{t('como.salvaguardas.topeIa', { usd: numero('ia.tope_mensual_usd') })}</li>
          <li>
            {t('como.salvaguardas.privacidad')}{' '}
            <Enlace href="/privacidad">{t('como.salvaguardas.privacidadEnlace')}</Enlace>
          </li>
        </ul>
      </section>

      <section aria-labelledby={ID_GLOSARIO}>
        <h2 id={ID_GLOSARIO}>{t('como.glosario.titulo')}</h2>
        <dl>
          {TERMINOS.map((k) => (
            <div key={k}>
              <dt>{t(`como.glosario.${k}.termino`)}</dt>
              <dd>{t(`como.glosario.${k}.definicion`)}</dd>
            </div>
          ))}
        </dl>
      </section>

      {demostracion.length > 0 && (
        <Tarjeta titulo={t('como.pruebalo.titulo')}>
          <p>{t('como.pruebalo.texto')}</p>
          <ul>
            {demostracion.map((o) => (
              <li key={o.cui}>
                <Enlace href={`/obras/${encodeURIComponent(o.cui)}`}>{o.nombre}</Enlace>
              </li>
            ))}
          </ul>
          <p>
            <Enlace href="/panel">{t('como.pruebalo.entrar')}</Enlace>
          </p>
        </Tarjeta>
      )}
    </main>
  );
}
