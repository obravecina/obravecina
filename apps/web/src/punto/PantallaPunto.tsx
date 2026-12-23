import { lazy, Suspense, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Captura } from '../captura/Captura.js';
import { Enlace, navegar } from '../componentes/Enlace.js';
import { ExplicacionPermisos } from '../componentes/ExplicacionPermisos.js';
import { useAreasObra } from '../mapa/areas.js';
import { MinimapaPMTiles } from '../mapa/MinimapaPMTiles.js';
import { textoDistancia } from '../mapa/textos.js';
import { useSensores } from '../sensores/sensores.js';
import { useEsDemostracion } from '../simulacion/demostracion.js';
import { estadoLlegada, type EstadoLlegada } from './llegada.js';
import { usePunto, type PuntoPublico } from './punto.js';

const Simulacion = lazy(() => import('../simulacion/Simulacion.js'));

function EnlaceSimulacion({ punto }: { punto: PuntoPublico }) {
  const { t } = useTranslation();
  if (!useEsDemostracion(punto.obra.cui)) return null;
  return (
    <p>
      <Enlace
        className="boton boton-secundario enlace-simulacion"
        href={'/p/' + encodeURIComponent(punto.codigo) + '/simulacion'}
      >
        {t('simulacion.boton')}
      </Enlace>
    </p>
  );
}

/** `/p/:codigo`, `/p/:codigo/llegada` y `/p/:codigo/captura` (contracts/pantallas.md). */
export function PantallaPunto({ codigo, paso }: { codigo: string; paso: string | undefined }) {
  const { t } = useTranslation();
  const carga = usePunto(codigo);
  if (carga.estado !== 'ok') {
    const clave =
      carga.estado === 'cargando'
        ? 'punto.cargando'
        : carga.estado === 'no_encontrado'
          ? 'errores.captura.punto_no_encontrado'
          : 'punto.error';
    return <p role="status">{t(clave)}</p>;
  }
  const { punto } = carga;
  return (
    <main>
      <h1>{punto.nombrePublico}</h1>
      <p>{t('punto.obra', { nombre: punto.obra.nombre })}</p>
      {punto.estado === 'inactivo' ? (
        <p>{t('punto.inactivo')}</p>
      ) : paso === 'simulacion' ? (
        <Suspense fallback={<p role="status">{t('punto.cargando')}</p>}>
          <Simulacion punto={punto} />
        </Suspense>
      ) : paso === 'llegada' ? (
        <Llegada punto={punto} />
      ) : paso === 'captura' ? (
        <Captura punto={punto} acciones={<EnlaceSimulacion punto={punto} />} />
      ) : (
        <Ficha punto={punto} />
      )}
      {punto.estado === 'activo' && (!paso || paso === 'llegada') && (
        <EnlaceSimulacion punto={punto} />
      )}
    </main>
  );
}

function Ficha({ punto }: { punto: PuntoPublico }) {
  const { t } = useTranslation();
  return (
    <>
      {punto.siluetaUrl && (
        <img src={punto.siluetaUrl} alt={t('captura.silueta')} className="silueta" />
      )}
      <ExplicacionPermisos />
      <p>
        <Enlace href={`/p/${encodeURIComponent(punto.codigo)}/llegada`}>
          {t('punto.irAlPunto')}
        </Enlace>
      </p>
      {punto.obra.cui && (
        <p>
          <Enlace href={`/obras/${encodeURIComponent(punto.obra.cui)}/proponer`}>
            {t('propuesta.enlace')}
          </Enlace>
        </p>
      )}
    </>
  );
}

type EstadoIndicador = Extract<EstadoLlegada, 'lejos' | 'acercandose' | 'esperando_gps' | 'listo'>;

function esEstadoIndicador(estado: EstadoLlegada): estado is EstadoIndicador {
  return (
    estado === 'lejos' ||
    estado === 'acercandose' ||
    estado === 'esperando_gps' ||
    estado === 'listo'
  );
}

const TRAZO_ESPERA = 'M8 4.5v3.5l2.2 1.4';
const TRAZO_LISTO = 'M5.2 8.2l2 2 3.8-4';

function IconoIndicador({ estado }: { estado: EstadoIndicador }) {
  return (
    <svg viewBox="0 0 16 16" aria-hidden data-icono={estado}>
      <circle
        cx="8"
        cy="8"
        r="6"
        strokeDasharray={estado === 'esperando_gps' ? '3 2' : undefined}
      />
      {estado === 'acercandose' && (
        <circle cx="8" cy="8" r="2.5" className="llegada-indicador-punto" />
      )}
      {estado === 'esperando_gps' && <path d={TRAZO_ESPERA} />}
      {estado === 'listo' && <path d={TRAZO_LISTO} />}
    </svg>
  );
}

/** 011 US1/US2 (FR-004 a FR-013): llegada con minimapa, indicador de tres estados y avisos. */
function Llegada({ punto }: { punto: PuntoPublico }) {
  const { cui } = punto.obra;
  const areas = useAreasObra(cui ? [cui] : []);
  const { t, i18n } = useTranslation();
  const { posicion, ubicacionDenegada, rumbo } = useSensores(false);
  const [sinMapa, setSinMapa] = useState(false);
  const [desde] = useState(() => Date.now());
  const [ahora, setAhora] = useState(desde);

  useEffect(() => {
    const id = window.setInterval(() => setAhora(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const sinGps = ubicacionDenegada || !('geolocation' in navigator);
  const resultado = estadoLlegada({ posicion, sinGps, punto, desde, ahora });
  const fraseDistancia = resultado.distancia
    ? textoDistancia(t, i18n.language, resultado.distancia)
    : undefined;
  const etiquetaMinimapa = fraseDistancia
    ? t('llegada.minimapa.conDistancia', {
        nombre: punto.nombrePublico,
        distancia: fraseDistancia,
      })
    : t('llegada.minimapa.soloPunto', { nombre: punto.nombrePublico });

  const claveIndicador =
    resultado.estado === 'lejos'
      ? 'llegada.estado.lejos'
      : resultado.estado === 'acercandose'
        ? 'llegada.estado.acercandose'
        : resultado.estado === 'esperando_gps'
          ? 'llegada.estado.esperandoGps'
          : 'llegada.estado.listo';

  return (
    <>
      {!sinMapa ? (
        <MinimapaPMTiles
          controles
          orientacion={rumbo}
          municipalidadId={punto.municipalidadId}
          area={cui ? (areas.get(cui) ?? undefined) : undefined}
          centro={{ lng: punto.lng, lat: punto.lat }}
          zoom={resultado.distancia ? undefined : 15}
          punto={{ lng: punto.lng, lat: punto.lat, radioM: punto.radioM }}
          posicion={
            resultado.distancia && posicion ? { lng: posicion.lng, lat: posicion.lat } : undefined
          }
          etiqueta={etiquetaMinimapa}
          alFallar={() => setSinMapa(true)}
        />
      ) : (
        <p className="mapa-aviso-discreto">{t('llegada.respaldoSinMapa')}</p>
      )}
      {fraseDistancia && <p>{fraseDistancia}</p>}
      {esEstadoIndicador(resultado.estado) ? (
        <p role="status" className={`llegada-indicador llegada-indicador-${resultado.estado}`}>
          <IconoIndicador estado={resultado.estado} />
          <span>{t(claveIndicador)}</span>
        </p>
      ) : (
        <p role="status" className="mapa-aviso-discreto">
          {resultado.estado === 'buscando'
            ? t('llegada.buscando')
            : resultado.estado === 'sin_ubicacion'
              ? t('llegada.avisoSinUbicacion')
              : t('llegada.avisoLejos')}
        </p>
      )}
      {resultado.ubicacionImprecisa && (
        <p className="mapa-aviso-discreto">{t('llegada.imprecisa')}</p>
      )}
      <div className="llegada-acciones">
        <button
          type="button"
          className="boton boton-primario"
          disabled={!resultado.habilitado}
          onClick={() => navegar(`/p/${encodeURIComponent(punto.codigo)}/captura`)}
        >
          {t('llegada.abrirCamara')}
        </button>
        <Enlace
          href={`/mapa?punto=${encodeURIComponent(punto.codigo)}`}
          className="boton boton-secundario"
        >
          {t('llegada.verEnMapa')}
        </Enlace>
      </div>
    </>
  );
}
