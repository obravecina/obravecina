import { numeroVigente } from '@obravecina/domain';
import { useEffect, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { navegar } from '../componentes/Enlace.js';
import { tokenDispositivo } from '../dispositivo/token.js';
import type { OpinionPendiente } from '../cola/cola.js';
import { en } from '../i18n/en.js';
import { es } from '../i18n/es.js';

interface TemaPublico {
  readonly id: string;
  readonly textoEs: string;
  readonly textoEn: string;
}

const CODIGOS = [
  'ya_opino_esta_semana',
  'captura_invalida',
  'temas_invalidos',
  'pedido_invalido',
] as const;

type CodigoOpinion = (typeof CODIGOS)[number];

function esCodigo(valor: unknown): valor is CodigoOpinion {
  return typeof valor === 'string' && (CODIGOS as readonly string[]).includes(valor);
}

/**
 * Pantalla única de 10 segundos (D-49; FR-001 a FR-004, FR-013, FR-014, FR-025).
 * La escala es un radiogroup con etiqueta de texto. Los temas son casillas. El comentario
 * empieza plegado y avisa que solo lo lee la municipalidad.
 */
export function Opinion({
  capturaId,
  municipalidadId,
  onGuardarEnCola,
}: {
  capturaId: string | null;
  municipalidadId: string | undefined;
  onGuardarEnCola?: (opinion: OpinionPendiente) => Promise<void>;
}) {
  const { t, i18n } = useTranslation();
  const idPregunta = useId();
  const [calificacion, setCalificacion] = useState<1 | 2 | 3 | 4 | 5>();
  const [temas, setTemas] = useState<string[]>([]);
  const [comentario, setComentario] = useState('');
  const [abierto, setAbierto] = useState(false);
  const [lista, setLista] = useState<readonly TemaPublico[]>([]);
  const [aviso, setAviso] = useState<string>();
  const [enviando, setEnviando] = useState(false);
  const maxTemas = numeroVigente('opinion.temas_max_por_opinion');
  const maxComentario = numeroVigente('opinion.comentario_max_caracteres');
  const ingles = i18n.language.startsWith('en');

  useEffect(() => {
    if (!municipalidadId) return;
    void fetch(`/api/v1/municipalidades/${encodeURIComponent(municipalidadId)}/temas`)
      .then(async (r) => (r.ok ? ((await r.json()) as TemaPublico[]) : []))
      .then(setLista)
      .catch(() => setLista([]));
  }, [municipalidadId]);

  function elegir(valor: 1 | 2 | 3 | 4 | 5) {
    setCalificacion(valor);
  }

  function alternar(id: string) {
    setTemas((actuales) => {
      if (actuales.includes(id)) return actuales.filter((t) => t !== id);
      if (actuales.length >= maxTemas) return actuales;
      return [...actuales, id];
    });
  }

  async function enviar() {
    if (!calificacion || enviando) return;
    setEnviando(true);
    const opinion: OpinionPendiente = {
      calificacion,
      temas,
      ...(comentario.trim() ? { comentario: comentario.trim() } : {}),
    };
    try {
      if (!capturaId) {
        await onGuardarEnCola?.(opinion);
        navegar('/');
        return;
      }
      const res = await fetch('/api/v1/opiniones', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          capturaId,
          tokenDispositivo: await tokenDispositivo(),
          calificacion,
          ...(temas.length > 0 && { temas }),
          ...(opinion.comentario && { comentario: opinion.comentario }),
        }),
      });
      if (res.status === 201) {
        navegar('/');
        return;
      }
      let codigo: CodigoOpinion | undefined;
      try {
        const cuerpo = (await res.json()) as { codigo?: unknown };
        if (esCodigo(cuerpo.codigo)) codigo = cuerpo.codigo;
      } catch {
        // Sin cuerpo de problema.
      }
      if (codigo === 'ya_opino_esta_semana') {
        setAviso(t('opinion.yaOpino'));
        return;
      }
      if (!navigator.onLine) {
        await onGuardarEnCola?.(opinion);
        navegar('/');
        return;
      }
      setAviso(t(codigo ? `errores.opinion.${codigo}` : 'errores.opinion.pedido_invalido'));
    } catch {
      await onGuardarEnCola?.(opinion);
      navegar('/');
    } finally {
      setEnviando(false);
    }
  }

  const escala = ingles ? en.opinion.escala : es.opinion.escala;

  return (
    <>
      <h2 id={idPregunta}>{t('opinion.pregunta')}</h2>
      <div role="radiogroup" aria-labelledby={idPregunta}>
        {escala.map((etiqueta, indice) => {
          const valor = (indice + 1) as 1 | 2 | 3 | 4 | 5;
          return (
            <button
              key={etiqueta}
              type="button"
              role="radio"
              aria-checked={calificacion === valor}
              onClick={() => elegir(valor)}
              onKeyDown={(evento) => {
                if (evento.key === 'ArrowRight' || evento.key === 'ArrowDown') {
                  evento.preventDefault();
                  elegir(Math.min(5, valor + 1) as 1 | 2 | 3 | 4 | 5);
                }
                if (evento.key === 'ArrowLeft' || evento.key === 'ArrowUp') {
                  evento.preventDefault();
                  elegir(Math.max(1, valor - 1) as 1 | 2 | 3 | 4 | 5);
                }
                if (evento.key === 'Home') {
                  evento.preventDefault();
                  elegir(1);
                }
                if (evento.key === 'End') {
                  evento.preventDefault();
                  elegir(5);
                }
              }}
            >
              {etiqueta}
            </button>
          );
        })}
      </div>
      <fieldset>
        <legend>{t('opinion.temas')}</legend>
        {lista.map((tema) => {
          const marcado = temas.includes(tema.id);
          const texto = ingles ? tema.textoEn : tema.textoEs;
          return (
            <button
              key={tema.id}
              type="button"
              role="checkbox"
              aria-checked={marcado}
              disabled={!marcado && temas.length >= maxTemas}
              onClick={() => alternar(tema.id)}
            >
              {texto}
            </button>
          );
        })}
      </fieldset>
      {abierto ? (
        <p>
          <label>
            {t('opinion.comentario')}
            <textarea
              value={comentario}
              maxLength={maxComentario}
              onChange={(e) => setComentario(e.target.value)}
            />
          </label>
          <span>{t('opinion.soloMunicipalidad')}</span>
        </p>
      ) : (
        <button type="button" onClick={() => setAbierto(true)}>
          {t('opinion.abrirComentario')}
        </button>
      )}
      {aviso && <p role="alert">{aviso}</p>}
      <button type="button" disabled={!calificacion || enviando} onClick={() => void enviar()}>
        {t('opinion.enviar')}
      </button>
      <button type="button" onClick={() => navegar('/')}>
        {t('opinion.ahoraNo')}
      </button>
    </>
  );
}

export function YaOpino() {
  const { t } = useTranslation();
  return <p role="status">{t('opinion.yaOpino')}</p>;
}
