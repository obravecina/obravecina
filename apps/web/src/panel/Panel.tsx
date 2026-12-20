import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  numeroVigente,
  puedeAdministrar,
  puedeConsultarAuditoria,
  puedeGestionarCanales,
} from '@obravecina/domain';
import { PantallaConfiguracion } from '../configuracion/PantallaConfiguracion.js';
import { Enlace, navegar } from '../componentes/Enlace.js';
import { SelectorIdioma } from '../componentes/SelectorIdioma.js';
import { Aviso } from '../componentes/ui/Aviso.js';
import { Boton } from '../componentes/ui/Boton.js';
import { Marca } from '../componentes/ui/Marca.js';
import { NavPildoras } from '../componentes/ui/NavPildoras.js';
import { Auditoria } from './Auditoria.js';
import { Comentarios } from './Comentarios.js';
import { Entrar } from './Entrar.js';
import { Fotos } from './Fotos.js';
import { Funcionarios } from './Funcionarios.js';
import { CargasCsv } from './integracion/CargasCsv.js';
import { Claves } from './integracion/Claves.js';
import { Envios } from './integracion/Envios.js';
import { Obra } from './Obra.js';
import { ConfiguracionPreguntas } from './ConfiguracionPreguntas.js';
import { Preguntas } from './Preguntas.js';
import { Propuestas } from './Propuestas.js';
import { Respuestas } from './Respuestas.js';
import { seccionActual } from './seccion.js';
import type { ErrorPanelWeb, ObraResumen, SesionWeb } from './tipos.js';
import '../estilos/administracion.css';
import './entrar.css';

const SECUNDARIO = 'secundario';
const TONO_INFO = 'info';

const apiSesion = '/api/v1/panel/sesion';
const apiObras = '/api/v1/panel/obras';

function ListaObras() {
  const { t } = useTranslation();
  const [obras, setObras] = useState<readonly ObraResumen[]>();
  const [error, setError] = useState(false);

  useEffect(() => {
    const control = new AbortController();
    void (async () => {
      try {
        const r = await fetch(apiObras, { signal: control.signal, cache: 'no-store' });
        if (!r.ok) {
          setError(true);
          return;
        }
        setObras((await r.json()) as ObraResumen[]);
      } catch {
        if (!control.signal.aborted) setError(true);
      }
    })();
    return () => control.abort();
  }, []);

  return (
    <section>
      <h1>{t('panel.obras')}</h1>
      {error ? (
        <p role="alert">{t('errores.panel.conexion')}</p>
      ) : !obras ? (
        <p role="status">{t('panel.cargando')}</p>
      ) : obras.length === 0 ? (
        <p>{t('panel.sinObras')}</p>
      ) : (
        <ul className="panel-lista-obras">
          {obras.map((o) => (
            <li key={o.id}>
              <Enlace href={`/panel/obras/${encodeURIComponent(o.id)}`}>{o.nombre}</Enlace>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Marco compartido del panel municipal (US1, US2, US3). */
export function Panel({ ruta }: { readonly ruta: string }) {
  const { t } = useTranslation();
  const [sesion, setSesion] = useState<SesionWeb>();
  const [cargando, setCargando] = useState(true);
  const [cerrando, setCerrando] = useState(false);
  const [error, setError] = useState<ErrorPanelWeb>();

  useEffect(() => {
    const control = new AbortController();
    void (async () => {
      try {
        const r = await fetch(apiSesion, { signal: control.signal, cache: 'no-store' });
        if (r.ok) setSesion((await r.json()) as SesionWeb);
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
    const hasta = Date.parse(sesion.inactivaEn ?? sesion.venceEn);
    const timer = window.setTimeout(
      () => {
        setSesion(undefined);
        setError('sin_sesion');
      },
      Math.max(0, hasta - Date.now()),
    );
    return () => window.clearTimeout(timer);
  }, [sesion]);

  async function cerrar() {
    setCerrando(true);
    try {
      const r = await fetch(apiSesion, { method: 'DELETE' });
      if (!r.ok) {
        setError('conexion');
        return;
      }
      setSesion(undefined);
      setError(undefined);
      navegar('/panel/entrar');
    } catch {
      setError('conexion');
    } finally {
      setCerrando(false);
    }
  }

  function recibirSesion(nueva: SesionWeb) {
    setSesion(nueva);
    setError(undefined);
    if (!nueva.codigos && (ruta === '/panel/entrar' || ruta === '/panel/entrar/')) {
      navegar('/panel');
    }
  }

  const esDemo = sesion?.demostracion === true;
  const veFuncionarios = sesion !== undefined && puedeAdministrar(sesion.rol) && !esDemo;
  const veIntegracion =
    sesion !== undefined && puedeAdministrar(sesion.rol) && sesion.funcionarioPrueba !== true;
  const veAuditoria = sesion !== undefined && (puedeConsultarAuditoria(sesion.rol) || esDemo);

  const obraCoincide =
    /^\/panel\/obras\/([^/]+)(?:\/(fotos|comentarios|preguntas|propuestas|respuestas|configuracion))?\/?$/.exec(
      ruta,
    );

  const puntoCoincide = /^\/panel\/obras\/([^/]+)\/puntos\/([^/]+)\/configuracion\/?$/.exec(ruta);

  function contenidoAutenticado(actual: SesionWeb) {
    if (actual.codigos) {
      return (
        <section>
          <p role="status">{t('panel.activa')}</p>
          <h2>{t('panel.codigos')}</h2>
          <p>{t('panel.guardar')}</p>
          <ul>
            {actual.codigos.map((c) => (
              <li key={c}>
                <code>{c}</code>
              </li>
            ))}
          </ul>
          <button
            type="button"
            onClick={() => {
              setSesion({ ...actual, codigos: undefined });
              navegar('/panel');
            }}
          >
            {t('panel.guardados')}
          </button>
        </section>
      );
    }

    if (
      ruta === '/panel' ||
      ruta === '/panel/' ||
      ruta === '/panel/entrar' ||
      ruta === '/panel/entrar/'
    ) {
      return <ListaObras />;
    }

    if (ruta === '/panel/configuracion' || ruta === '/panel/configuracion/') {
      return <PantallaConfiguracion ambito={{ api: 'panel', nivel: 'municipalidad' }} />;
    }

    if (puntoCoincide?.[1] && puntoCoincide[2]) {
      const obraId = decodeURIComponent(puntoCoincide[1]);
      return (
        <>
          <p>
            <Enlace href={`/panel/obras/${encodeURIComponent(obraId)}`}>
              {t('configuracion.volverObra')}
            </Enlace>
          </p>
          <PantallaConfiguracion
            ambito={{
              api: 'panel',
              nivel: 'punto',
              obraId,
              puntoId: decodeURIComponent(puntoCoincide[2]),
            }}
          />
        </>
      );
    }

    if (obraCoincide?.[1]) {
      const obraId = decodeURIComponent(obraCoincide[1]);
      const cola = obraCoincide[2];
      if (!cola) return <Obra obraId={obraId} rol={actual.rol} />;
      if (cola === 'configuracion')
        return (
          <>
            <p>
              <Enlace href={`/panel/obras/${encodeURIComponent(obraId)}`}>
                {t('configuracion.volverObra')}
              </Enlace>
            </p>
            <PantallaConfiguracion ambito={{ api: 'panel', nivel: 'obra', obraId }} />
          </>
        );
      if (cola === 'fotos') return <Fotos obraId={obraId} rol={actual.rol} />;
      if (cola === 'comentarios') return <Comentarios obraId={obraId} rol={actual.rol} />;
      if (cola === 'preguntas') return <Preguntas obraId={obraId} rol={actual.rol} />;
      if (cola === 'propuestas') return <Propuestas obraId={obraId} rol={actual.rol} />;
      if (cola === 'respuestas')
        return (
          <Respuestas
            obraId={obraId}
            rol={actual.rol}
            puedeConfigurarIngles={veFuncionarios && !actual.funcionarioPrueba}
          />
        );
      return (
        <section>
          <p>
            <Enlace href={`/panel/obras/${encodeURIComponent(obraId)}`}>
              {t('panel.volverObra')}
            </Enlace>
          </p>
          <p>{t('panel.proximamente')}</p>
        </section>
      );
    }

    if (ruta === '/panel/funcionarios' || ruta === '/panel/funcionarios/') {
      if (!veFuncionarios) return <p>{t('panel.noDisponible')}</p>;
      return <Funcionarios actualId={actual.funcionarioId} />;
    }

    if (ruta === '/panel/integracion/claves' || ruta === '/panel/integracion/claves/') {
      if (!veIntegracion) return <p>{t('panel.noDisponible')}</p>;
      return <Claves />;
    }

    if (ruta === '/panel/integracion/envios' || ruta === '/panel/integracion/envios/') {
      if (!veIntegracion) return <p>{t('panel.noDisponible')}</p>;
      return <Envios />;
    }

    if (ruta === '/panel/integracion/csv' || ruta === '/panel/integracion/csv/') {
      if (!veIntegracion) return <p>{t('panel.noDisponible')}</p>;
      return <CargasCsv />;
    }

    if (ruta === '/panel/configuracion/preguntas' || ruta === '/panel/configuracion/preguntas/') {
      if (!puedeGestionarCanales(actual.rol)) return <p>{t('panel.noDisponible')}</p>;
      return <ConfiguracionPreguntas rol={actual.rol} />;
    }

    if (ruta === '/panel/auditoria' || ruta === '/panel/auditoria/') {
      if (!veAuditoria) return <p>{t('panel.noDisponible')}</p>;
      return <Auditoria />;
    }

    return <p>{t('panel.noDisponible')}</p>;
  }

  const enlacesNav: { href: string; texto: string }[] = [];
  if (sesion) {
    enlacesNav.push({ href: '/panel', texto: t('panel.obras') });
    enlacesNav.push({ href: '/panel/configuracion', texto: t('configuracion.enlace') });
    if (veAuditoria) enlacesNav.push({ href: '/panel/auditoria', texto: t('panel.auditoria') });
    if (veFuncionarios)
      enlacesNav.push({ href: '/panel/funcionarios', texto: t('panel.funcionarios') });
    if (veIntegracion) {
      enlacesNav.push({
        href: '/panel/integracion/claves',
        texto: t('panel.integracion.claves.enlace'),
      });
      enlacesNav.push({
        href: '/panel/integracion/envios',
        texto: t('panel.integracion.envios.enlace'),
      });
      enlacesNav.push({ href: '/panel/integracion/csv', texto: t('panel.integracion.csv.enlace') });
    }
    if (puedeGestionarCanales(sesion.rol))
      enlacesNav.push({
        href: '/panel/configuracion/preguntas',
        texto: t('panel.casos.config.enlace'),
      });
  }

  return (
    <div className={sesion ? 'zona-admin panel-acceso panel-marco' : 'zona-admin panel-acceso'}>
      <header>
        <Marca />
        <div className="panel-cabecera-acciones">
          <SelectorIdioma />
          {sesion && (
            <Boton variante={SECUNDARIO} disabled={cerrando} onClick={() => void cerrar()}>
              {t('panel.cerrar')}
            </Boton>
          )}
        </div>
      </header>
      {sesion && (
        <NavPildoras
          etiqueta={t('panel.nav')}
          enlaces={enlacesNav}
          actual={seccionActual(ruta, enlacesNav)}
        />
      )}
      {esDemo && (
        <Aviso tono={TONO_INFO} vivo>
          {t('panel.demoBanner', { horas: numeroVigente('demo.reinicio_horas') })}
        </Aviso>
      )}
      <main>
        {sesion ? (
          contenidoAutenticado(sesion)
        ) : (
          <Entrar ocupadoInicial={cargando} errorInicial={error} onSesion={recibirSesion} />
        )}
        {sesion && error && <p role="alert">{t(`errores.panel.${error}`)}</p>}
      </main>
    </div>
  );
}
