import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { NavPildoras } from '../componentes/ui/NavPildoras.js';
import type { AvisoWeb, ErrorOperacion, SesionOperadorWeb } from './tipos.js';

/** Inicio de `/operacion`: banner con las altas de operadores sin ver (FR-023) y los accesos. */
export function Inicio({ sesion }: { readonly sesion: SesionOperadorWeb }) {
  const { t } = useTranslation();
  const [avisos, setAvisos] = useState<readonly AvisoWeb[]>(sesion.avisos);
  const [error, setError] = useState<ErrorOperacion>();

  async function marcarVisto(id: string) {
    setError(undefined);
    try {
      const r = await fetch(`/api/v1/operacion/avisos/${encodeURIComponent(id)}/visto`, {
        method: 'POST',
      });
      // 404: ya estaba visto (otra pestaña). El resultado es el mismo para quien mira.
      if (r.ok || r.status === 404) setAvisos((a) => a.filter((x) => x.id !== id));
      else setError('conexion');
    } catch {
      setError('conexion');
    }
  }

  return (
    <section>
      <h1>{t('operacion.inicio.titulo')}</h1>
      <p>{t('operacion.inicio.saludo', { nombre: sesion.nombre })}</p>
      {avisos.length > 0 && (
        <section aria-label={t('operacion.inicio.avisos')}>
          <ul>
            {avisos.map((a) => (
              <li key={a.id}>
                {t('operacion.inicio.aviso', { nombre: a.operadorNuevo })}{' '}
                <button type="button" onClick={() => void marcarVisto(a.id)}>
                  {t('operacion.inicio.visto')}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {error && <p role="alert">{t(`operacion.errores.${error}`)}</p>}
      <NavPildoras
        etiqueta={t('operacion.inicio.nav')}
        actual=""
        enlaces={[
          { href: '/operacion/operadores', texto: t('operacion.inicio.operadores') },
          { href: '/operacion/municipalidades', texto: t('operacion.inicio.municipalidades') },
          { href: '/operacion/configuracion', texto: t('configuracion.enlaceInstalacion') },
          { href: '/operacion/auditoria', texto: t('operacion.inicio.auditoria') },
        ]}
      />
    </section>
  );
}
