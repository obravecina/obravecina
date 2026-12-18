import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Enlace } from '../componentes/Enlace.js';
import type { VistaObraWeb } from './tipos.js';

/** T025 (US3): cola de puntos propuestos; la decisión llega con la especificación 005 (D-57). */
export function Propuestas({ obraId }: { readonly obraId: string }) {
  const { t } = useTranslation();
  const [cantidad, setCantidad] = useState<number>();
  const [error, setError] = useState<'noEncontrada' | 'conexion'>();

  useEffect(() => {
    const control = new AbortController();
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
        const vista = (await r.json()) as VistaObraWeb;
        setCantidad(vista.contadores.propuestas);
      } catch {
        if (!control.signal.aborted) setError('conexion');
      }
    })();
    return () => control.abort();
  }, [obraId]);

  return (
    <section className="panel-cola">
      <p>
        <Enlace href={`/panel/obras/${encodeURIComponent(obraId)}`}>{t('panel.volverObra')}</Enlace>
      </p>
      <h1>{t('panel.propuestas.titulo')}</h1>
      {error === 'noEncontrada' ? (
        <p role="alert">{t('panel.obra.noEncontrada')}</p>
      ) : error === 'conexion' ? (
        <p role="alert">{t('errores.panel.conexion')}</p>
      ) : cantidad === undefined ? (
        <p role="status">{t('panel.cargando')}</p>
      ) : (
        <p>{t('panel.propuestas.pendientes', { n: cantidad })}</p>
      )}
      <p>{t('panel.propuestas.aviso')}</p>
    </section>
  );
}
