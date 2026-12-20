import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { numeroVigente, puedeDecidirGrupo, type RolPanel } from '@obravecina/domain';
import { Enlace } from '../componentes/Enlace.js';
import { codigoInsercion } from './insertar.js';
import type { VistaObraWeb } from './tipos.js';

function formatearFecha(iso: string, idioma: string): string {
  const fecha = new Date(iso);
  if (Number.isNaN(fecha.getTime())) return iso;
  return new Intl.DateTimeFormat(idioma.startsWith('es') ? 'es-PE' : 'en', {
    dateStyle: 'medium',
  }).format(fecha);
}

/** 007 T034: código de inserción listo para copiar, con el `title` en el idioma de la interfaz. */
function Insertar({ cui }: { readonly cui: string }) {
  const { t, i18n } = useTranslation();
  const [copiado, setCopiado] = useState(false);
  const lang = i18n.language.startsWith('es') ? 'es' : 'en';
  const codigo = codigoInsercion({
    origen: window.location.origin,
    cui,
    lang,
    titulo: t('panel.obra.insertar.titulo_marco'),
  });
  return (
    <section aria-label={t('panel.obra.insertar.titulo')}>
      <h2>{t('panel.obra.insertar.titulo')}</h2>
      <p>{t('panel.obra.insertar.ayuda')}</p>
      <label>
        {t('panel.obra.insertar.codigo')}
        <textarea
          readOnly
          rows={4}
          value={codigo}
          onFocus={(e) => e.currentTarget.select()}
          style={{ width: '100%' }}
        />
      </label>
      <button
        type="button"
        onClick={() => {
          void navigator.clipboard
            ?.writeText(codigo)
            .then(() => setCopiado(true))
            .catch(() => setCopiado(false));
        }}
      >
        {t('panel.obra.insertar.copiar')}
      </button>
      {copiado && <p role="status">{t('panel.obra.insertar.copiado')}</p>}
    </section>
  );
}

/** T025 (US3): vista de una obra en el panel municipal (FR-005, FR-006, FR-011, FR-037). */
export function Obra({ obraId, rol }: { readonly obraId: string; readonly rol: RolPanel }) {
  const { t, i18n } = useTranslation();
  const [vista, setVista] = useState<VistaObraWeb>();
  const [error, setError] = useState<'noEncontrada' | 'conexion'>();
  const [grupoOcupado, setGrupoOcupado] = useState(false);
  const [grupoAviso, setGrupoAviso] = useState<string>();
  const esEspanol = i18n.language.startsWith('es');
  const dias = numeroVigente('panel.punto_sin_fotos_dias');

  useEffect(() => {
    const control = new AbortController();
    setVista(undefined);
    setError(undefined);
    void (async () => {
      try {
        const r = await fetch(`/api/v1/panel/obras/${encodeURIComponent(obraId)}`, {
          signal: control.signal,
          cache: 'no-store',
        });
        if (r.status === 404) {
          setError('noEncontrada');
          return;
        }
        if (!r.ok) {
          setError('conexion');
          return;
        }
        setVista((await r.json()) as VistaObraWeb);
      } catch {
        if (!control.signal.aborted) setError('conexion');
      }
    })();
    return () => control.abort();
  }, [obraId]);

  if (error === 'noEncontrada') {
    return (
      <section className="panel-obra">
        <p>
          <Enlace href="/panel">{t('panel.volverObras')}</Enlace>
        </p>
        <p role="alert">{t('panel.obra.noEncontrada')}</p>
      </section>
    );
  }

  if (error === 'conexion') {
    return (
      <section className="panel-obra">
        <p>
          <Enlace href="/panel">{t('panel.volverObras')}</Enlace>
        </p>
        <p role="alert">{t('errores.panel.conexion')}</p>
      </section>
    );
  }

  if (!vista) {
    return (
      <section className="panel-obra">
        <p role="status">{t('panel.cargando')}</p>
      </section>
    );
  }

  const baseUrl = `/panel/obras/${encodeURIComponent(vista.obra.id)}`;
  const hayCifras = vista.pocasOpiniones === false && typeof vista.promedio === 'number';

  async function decidirGrupo(grupoId: string, decision: 'reintegrado' | 'mantenido_fuera') {
    if (grupoOcupado) return;
    setGrupoOcupado(true);
    setGrupoAviso(undefined);
    try {
      const r = await fetch(`/api/v1/panel/grupos/${encodeURIComponent(grupoId)}/decidir`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ decision }),
      });
      if (r.status === 409) {
        setVista((prev) => (prev ? { ...prev, grupoAdvertencia: null } : prev));
        setGrupoAviso(t('errores.panel.ya_moderado'));
        return;
      }
      if (!r.ok) {
        setGrupoAviso(t('errores.panel.conexion'));
        return;
      }
      setVista((prev) => (prev ? { ...prev, grupoAdvertencia: null } : prev));
      setGrupoAviso(
        decision === 'reintegrado'
          ? t('panel.obra.grupoReintegrado')
          : t('panel.obra.grupoMantenidoFuera'),
      );
    } catch {
      setGrupoAviso(t('errores.panel.conexion'));
    } finally {
      setGrupoOcupado(false);
    }
  }

  return (
    <article className="panel-obra">
      <p>
        <Enlace href="/panel">{t('panel.volverObras')}</Enlace>
      </p>
      <h1>{vista.obra.nombre}</h1>
      {grupoAviso && <p role="status">{grupoAviso}</p>}

      {vista.grupoAdvertencia && (
        <section className="panel-alerta-grupo" aria-label={t('panel.obra.grupoTitulo')}>
          <h2>{t('panel.obra.grupoTitulo')}</h2>
          <p>
            {t('panel.obra.grupoTexto', {
              cantidad: vista.grupoAdvertencia.cantidad,
              dia: vista.grupoAdvertencia.dia,
            })}
          </p>
          {(() => {
            const grupoId = vista.grupoAdvertencia.id;
            if (puedeDecidirGrupo(rol) && grupoId) {
              return (
                <div className="panel-acciones-fila">
                  <button
                    type="button"
                    disabled={grupoOcupado}
                    onClick={() => void decidirGrupo(grupoId, 'reintegrado')}
                  >
                    {t('panel.obra.grupoReintegrar')}
                  </button>
                  <button
                    type="button"
                    className="secundario"
                    disabled={grupoOcupado}
                    onClick={() => void decidirGrupo(grupoId, 'mantenido_fuera')}
                  >
                    {t('panel.obra.grupoMantenerFuera')}
                  </button>
                </div>
              );
            }
            return !puedeDecidirGrupo(rol) ? <p>{t('panel.obra.grupoSoloLectura')}</p> : null;
          })()}
        </section>
      )}

      <section aria-label={t('panel.obra.pendientes')}>
        <h2>{t('panel.obra.pendientes')}</h2>
        <ul className="panel-contadores">
          <li>
            <Enlace href={`${baseUrl}/fotos`}>
              {t('panel.obra.colaFotos', { n: vista.contadores.fotos })}
            </Enlace>
          </li>
          <li>
            <Enlace href={`${baseUrl}/comentarios`}>
              {t('panel.obra.colaComentarios', { n: vista.contadores.comentarios })}
            </Enlace>
          </li>
          <li>
            <Enlace href={`${baseUrl}/preguntas`}>
              {t('panel.obra.colaPreguntas', { n: vista.contadores.preguntas })}
            </Enlace>
          </li>
          <li>
            <Enlace href={`${baseUrl}/propuestas`}>
              {t('panel.obra.colaPropuestas', { n: vista.contadores.propuestas })}
            </Enlace>
          </li>
        </ul>
      </section>

      <p>
        <Enlace href={`${baseUrl}/configuracion`}>{t('configuracion.enlaceObra')}</Enlace>
      </p>

      <section aria-label={t('panel.obra.respuestasTitulo')}>
        <h2>{t('panel.obra.respuestasTitulo')}</h2>
        <p>
          <Enlace href={`${baseUrl}/respuestas`}>{t('panel.obra.verRespuestas')}</Enlace>
        </p>
      </section>

      <section aria-label={t('panel.obra.preocupaciones')}>
        <h2>{t('panel.obra.preocupaciones')}</h2>
        {hayCifras && vista.promedio !== null && vista.promedio !== undefined ? (
          <>
            <p>
              {t('panel.obra.promedio', {
                valor: vista.promedio.toFixed(1),
                base: vista.base ?? 0,
              })}
            </p>
            {vista.distribucion && (
              <>
                <h3>{t('panel.obra.distribucion')}</h3>
                <ul>
                  {vista.distribucion.map((cantidad, indice) => (
                    <li key={indice + 1}>
                      {t('panel.obra.estrella', { n: indice + 1, cantidad })}
                    </li>
                  ))}
                </ul>
              </>
            )}
            <h3>{t('panel.obra.temas')}</h3>
            {vista.temasTop && vista.temasTop.length > 0 ? (
              <ul>
                {vista.temasTop.map((tema) => (
                  <li key={tema.temaId}>
                    {t('panel.obra.temaConteo', {
                      nombre: (esEspanol ? tema.textoEs : tema.textoEn) ?? tema.temaId,
                      cantidad: tema.cantidad,
                    })}
                  </li>
                ))}
              </ul>
            ) : (
              <p>{t('panel.obra.sinTemas')}</p>
            )}
          </>
        ) : (
          <p>{t('panel.obra.pocasOpiniones')}</p>
        )}
      </section>

      <section aria-label={t('panel.obra.tendencia')}>
        <h2>{t('panel.obra.tendencia')}</h2>
        {vista.tendencia && vista.tendencia.length > 0 ? (
          <ul>
            {vista.tendencia.map((s) => (
              <li key={s.semana}>
                {s.pocasOpiniones || s.promedio === null
                  ? t('panel.obra.semanaSinDatos', { semana: s.semana })
                  : t('panel.obra.semanaConDatos', {
                      semana: s.semana,
                      valor: s.promedio.toFixed(1),
                      base: s.base,
                    })}
              </li>
            ))}
          </ul>
        ) : (
          <p>{t('panel.obra.sinTendencia')}</p>
        )}
      </section>

      {vista.cuiPublico && <Insertar cui={vista.cuiPublico} />}

      <section aria-label={t('panel.obra.puntosSinFotos')}>
        <h2>{t('panel.obra.puntosSinFotos')}</h2>
        {vista.puntosSinFotos.length > 0 ? (
          <ul>
            {vista.puntosSinFotos.map((p) => (
              <li key={p.puntoId}>
                <strong>{p.nombre ?? p.puntoId}</strong>
                <p>
                  {p.ultimaFoto
                    ? t('panel.obra.ultimaFoto', {
                        fecha: formatearFecha(p.ultimaFoto, i18n.language),
                      })
                    : t('panel.obra.sinFotoAprobada')}
                </p>
                <Enlace href={`${baseUrl}/puntos/${encodeURIComponent(p.puntoId)}/configuracion`}>
                  {t('configuracion.enlacePunto')}
                </Enlace>
              </li>
            ))}
          </ul>
        ) : (
          <p>{t('panel.obra.todosConFotos', { dias })}</p>
        )}
      </section>
    </article>
  );
}
