import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { SelectorIdioma } from '../componentes/SelectorIdioma.js';
import { Boton } from '../componentes/ui/Boton.js';
import { Marca } from '../componentes/ui/Marca.js';
import { Enlace, navegar } from '../componentes/Enlace.js';
import { PantallaConfiguracion } from '../configuracion/PantallaConfiguracion.js';
import { Auditoria } from './Auditoria.js';
import { Entrar } from './Entrar.js';
import { Ficha } from './Ficha.js';
import { Inicio } from './Inicio.js';
import { Municipalidades } from './Municipalidades.js';
import { Operadores } from './Operadores.js';
import type { ErrorOperacion, SesionOperadorWeb } from './tipos.js';
import '../estilos/administracion.css';

const SECUNDARIO = 'secundario';

const api = '/api/v1/operacion/sesion';

/** Marco de `/operacion` (009): comprueba la sesión y reparte las pantallas por ruta. */
export function Operacion({ ruta }: { readonly ruta: string }) {
  const { t } = useTranslation();
  const [sesion, setSesion] = useState<SesionOperadorWeb>();
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<ErrorOperacion>();

  useEffect(() => {
    const control = new AbortController();
    void (async () => {
      try {
        const r = await fetch(api, { signal: control.signal, cache: 'no-store' });
        if (r.ok) setSesion((await r.json()) as SesionOperadorWeb);
      } catch {
        if (!control.signal.aborted) setError('conexion');
      } finally {
        if (!control.signal.aborted) setCargando(false);
      }
    })();
    return () => control.abort();
  }, []);

  useEffect(() => {
    if (!sesion) return;
    const timer = window.setTimeout(
      () => {
        setSesion(undefined);
        setError('sin_sesion');
      },
      Math.max(0, Date.parse(sesion.venceEn) - Date.now()),
    );
    return () => window.clearTimeout(timer);
  }, [sesion]);

  async function cerrar() {
    try {
      const r = await fetch(api, { method: 'DELETE' });
      if (!r.ok) return setError('conexion');
      setSesion(undefined);
      setError(undefined);
      navegar('/operacion/entrar');
    } catch {
      setError('conexion');
    }
  }

  function recibirSesion(nueva: SesionOperadorWeb) {
    setSesion(nueva);
    setError(undefined);
    if (/^\/operacion\/entrar\/?$/.test(ruta)) navegar('/operacion');
  }

  const normal = ruta.replace(/\/+$/, '');
  const idFicha = /^\/operacion\/municipalidades\/([^/]+)$/.exec(normal)?.[1];
  return (
    <main className="zona-admin operacion-marco">
      <header>
        <Marca />
        <SelectorIdioma />
        {sesion && (
          <Boton variante={SECUNDARIO} onClick={() => void cerrar()}>
            {t('operacion.cerrar')}
          </Boton>
        )}
      </header>
      {cargando ? (
        <p role="status">{t('operacion.cargando')}</p>
      ) : !sesion ? (
        <>
          {error && <p role="alert">{t(`operacion.errores.${error}`)}</p>}
          <Entrar onSesion={recibirSesion} />
        </>
      ) : normal === '/operacion/operadores' ? (
        <Operadores />
      ) : normal === '/operacion/municipalidades' ? (
        <Municipalidades />
      ) : idFicha ? (
        <Ficha id={decodeURIComponent(idFicha)} />
      ) : normal === '/operacion/configuracion' ? (
        <>
          <PantallaConfiguracion ambito={{ api: 'operacion' }} />
          <p>
            <Enlace href="/operacion">{t('configuracion.volverInicio')}</Enlace>
          </p>
        </>
      ) : normal === '/operacion/auditoria' ? (
        <Auditoria />
      ) : (
        <Inicio sesion={sesion} />
      )}
    </main>
  );
}
