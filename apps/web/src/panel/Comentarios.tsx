import { useEffect, useState, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { puedeModerar, type RolPanel } from '@obravecina/domain';
import { Enlace } from '../componentes/Enlace.js';
import { ChipDatoOculto } from '../componentes/ui/ChipDatoOculto.js';
import type { ComentarioPendienteWeb } from './tipos.js';

function esCampoTexto(objetivo: EventTarget | null): boolean {
  if (!(objetivo instanceof HTMLElement)) return false;
  const tag = objetivo.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || objetivo.isContentEditable;
}

/** T032 (US4): cola de moderación de comentarios (FR-009, FR-010). */
export function Comentarios({ obraId, rol }: { readonly obraId: string; readonly rol: RolPanel }) {
  const { t } = useTranslation();
  const [items, setItems] = useState<readonly ComentarioPendienteWeb[]>();
  const [error, setError] = useState(false);
  const [aviso, setAviso] = useState<string>();
  const [ocupadoId, setOcupadoId] = useState<string>();
  const puedeActuar = puedeModerar(rol);

  useEffect(() => {
    const control = new AbortController();
    setItems(undefined);
    setError(false);
    void (async () => {
      try {
        const r = await fetch(`/api/v1/panel/obras/${encodeURIComponent(obraId)}/comentarios`, {
          signal: control.signal,
          cache: 'no-store',
        });
        if (!r.ok) {
          setError(true);
          return;
        }
        setItems((await r.json()) as ComentarioPendienteWeb[]);
      } catch {
        if (!control.signal.aborted) setError(true);
      }
    })();
    return () => control.abort();
  }, [obraId]);

  async function decidir(id: string, decision: 'aprobado' | 'rechazado') {
    if (!puedeActuar || ocupadoId) return;
    setOcupadoId(id);
    setAviso(undefined);
    try {
      const r = await fetch(`/api/v1/panel/comentarios/${encodeURIComponent(id)}/decidir`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ decision }),
      });
      if (r.status === 409) {
        setItems((prev) => prev?.filter((item) => item.id !== id));
        setAviso(t('errores.panel.ya_moderado'));
        return;
      }
      if (!r.ok) {
        setAviso(t('errores.panel.conexion'));
        return;
      }
      setItems((prev) => prev?.filter((item) => item.id !== id));
      setAviso(
        decision === 'aprobado'
          ? t('panel.comentarios.aprobado')
          : t('panel.comentarios.rechazado'),
      );
    } catch {
      setAviso(t('errores.panel.conexion'));
    } finally {
      setOcupadoId(undefined);
    }
  }

  function alPresionarTecla(id: string, e: KeyboardEvent<HTMLLIElement>) {
    if (!puedeActuar || ocupadoId || e.metaKey || e.ctrlKey || e.altKey || esCampoTexto(e.target)) {
      return;
    }
    const tecla = e.key.toLowerCase();
    if (tecla === 'a') {
      e.preventDefault();
      void decidir(id, 'aprobado');
    } else if (tecla === 'r') {
      e.preventDefault();
      void decidir(id, 'rechazado');
    }
  }

  return (
    <section className="panel-cola">
      <p>
        <Enlace href={`/panel/obras/${encodeURIComponent(obraId)}`}>{t('panel.volverObra')}</Enlace>
      </p>
      <h1>{t('panel.comentarios.titulo')}</h1>
      <p className="panel-demo-nota">{t('panel.comentarios.avisoPrivado')}</p>
      {!puedeActuar && <p className="panel-demo-nota">{t('panel.comentarios.soloLectura')}</p>}
      {aviso && <p role="status">{aviso}</p>}
      {error ? (
        <p role="alert">{t('errores.panel.conexion')}</p>
      ) : !items ? (
        <p role="status">{t('panel.cargando')}</p>
      ) : items.length === 0 ? (
        <p>{t('panel.comentarios.vacia')}</p>
      ) : (
        <ul className="panel-cola-lista">
          {items.map((item) => (
            <li
              key={item.id}
              className="panel-foto-tarjeta"
              tabIndex={0}
              onKeyDown={(e) => alPresionarTecla(item.id, e)}
            >
              <div className="panel-foto-meta">
                <h2>{item.puntoNombre ?? item.puntoId}</h2>
                <p>
                  {t('panel.comentarios.meta', {
                    semana: item.semana,
                    calificacion: item.calificacion,
                  })}
                </p>
                <blockquote>
                  <ChipDatoOculto texto={item.comentario} />
                </blockquote>
                {item.comentarioTuvoOcultamiento && (
                  <p className="panel-demo-nota">{t('panel.comentarios.tuvoOcultamiento')}</p>
                )}
                {puedeActuar && (
                  <div className="panel-acciones-fila">
                    <button
                      type="button"
                      disabled={ocupadoId === item.id}
                      onClick={() => void decidir(item.id, 'aprobado')}
                    >
                      {t('panel.comentarios.aprobar')}
                    </button>
                    <button
                      type="button"
                      className="secundario"
                      disabled={ocupadoId === item.id}
                      onClick={() => void decidir(item.id, 'rechazado')}
                    >
                      {t('panel.comentarios.rechazar')}
                    </button>
                  </div>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
