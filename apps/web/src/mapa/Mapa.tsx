import * as maplibregl from 'maplibre-gl';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Enlace } from '../componentes/Enlace.js';
import { Aviso, Vacio } from '../componentes/ui/index.js';
import type { PuntoPublico } from '../punto/punto.js';
import { useSensores } from '../sensores/sensores.js';
import { ControlSinConexion } from './ControlSinConexion.js';
import { estiloDemo, estiloReal } from './estilo.js';
import { centroDelArchivo, protocoloPmtiles } from './protocolo.js';
import { crearAlmacen, type AlmacenMapa, type MetadatosMapa } from './sin-conexion/almacen.js';
import { quitarCopiaLocal, usarCopiaLocal } from './sin-conexion/copia.js';
import { TarjetaPunto } from './TarjetaPunto.js';
import { textoDistancia } from './textos.js';
import { distanciaAlPunto, estadoUbicacion, mismosPuntos } from './ubicacion.js';
import {
  bboxAlrededor,
  bboxDeZona,
  configMapa,
  ZONA_DEMO,
  type CentroMapa,
  type ConfigMapa,
} from './zona.js';
import 'maplibre-gl/dist/maplibre-gl.css';
import './mapa.css';

const TONO_ERROR = 'error';
const ZOOM_INICIAL = 13;

type CargaMapa =
  | { readonly estado: 'cargando' }
  | { readonly estado: 'error' }
  | { readonly estado: 'ok'; readonly puntos: readonly PuntoPublico[] };

const centroDemo: CentroMapa = { lng: ZONA_DEMO.lng, lat: ZONA_DEMO.lat, zoom: ZOOM_INICIAL };

/**
 * `/mapa`: obras y puntos en dos pasos (elegir y luego ir). Con `VITE_MAPA_PMTILES_URL` dibuja un
 * extracto real de OpenStreetMap; sin ella, el mapa de demostración inventado (historia 3, FR-001).
 */
export function Mapa({ config }: { config?: ConfigMapa } = {}) {
  const { t, i18n } = useTranslation();
  const cfg = useMemo(() => config ?? configMapa(), [config]);
  const real = cfg.modo === 'real';
  const lienzo = useRef<HTMLDivElement>(null);
  const [mapa, setMapa] = useState<maplibregl.Map>();
  const vista = useRef<CentroMapa | undefined>(undefined);
  const ajustado = useRef(false);
  const marcadores = useRef(new Map<string, HTMLButtonElement>());
  const vigente = useRef(true);

  const [carga, setCarga] = useState<CargaMapa>({ estado: 'cargando' });
  const [seleccion, setSeleccion] = useState<string>();
  const { posicion, ubicacionDenegada } = useSensores(false, false);

  // Mapa real: almacén de la copia sin conexión, copia restaurada y centro inicial.
  const [inicioListo, setInicioListo] = useState(!real);
  const [almacen, setAlmacen] = useState<AlmacenMapa>();
  const [guardado, setGuardado] = useState<MetadatosMapa>();
  const [versionMapa, setVersionMapa] = useState(0);
  const [centroReal, setCentroReal] = useState<CentroMapa>();

  useEffect(() => {
    if (cfg.modo !== 'real') return;
    let activo = true;
    void (async () => {
      const a = await crearAlmacen().catch(() => undefined);
      const copia = await a?.leer();
      // La copia local entra al `Protocol` antes de crear el mapa.
      if (copia) usarCopiaLocal(protocoloPmtiles(), cfg.pmtilesUrl, copia.blob);
      const centro = cfg.centro ?? (await centroDelArchivo(cfg.pmtilesUrl));
      if (!activo) return;
      setAlmacen(a);
      setGuardado(copia?.meta);
      if (centro) setCentroReal(centro);
      setInicioListo(true);
    })();
    return () => {
      activo = false;
    };
  }, [cfg]);

  const pedir = useCallback((bbox: string) => {
    // Con puntos ya cargados no se vuelve a «cargando»: la lista y la tarjeta no parpadean.
    setCarga((previa) => (previa.estado === 'ok' ? previa : { estado: 'cargando' }));
    fetch(`/api/v1/mapa/puntos?bbox=${encodeURIComponent(bbox)}`)
      .then(async (r) => {
        if (!r.ok) return { estado: 'error' } as const;
        return { estado: 'ok', puntos: (await r.json()) as PuntoPublico[] } as const;
      })
      .catch(() => ({ estado: 'error' }) as const)
      .then((siguiente) => {
        if (!vigente.current) return;
        setCarga((previa) =>
          previa.estado === 'ok' &&
          siguiente.estado === 'ok' &&
          mismosPuntos(previa.puntos, siguiente.puntos)
            ? previa
            : siguiente,
        );
      });
  }, []);

  useEffect(() => {
    vigente.current = true;
    return () => {
      vigente.current = false;
    };
  }, []);

  // Primera consulta: la zona de demostración, o el entorno del centro del mapa real.
  useEffect(() => {
    if (!inicioListo) return;
    const centro = real ? (centroReal ?? undefined) : undefined;
    pedir(centro ? bboxAlrededor(centro) : bboxDeZona());
  }, [inicioListo, real, centroReal, pedir]);

  // El mapa de MapLibre. Se vuelve a crear al guardar o borrar la copia sin conexión.
  useEffect(() => {
    const nodo = lienzo.current;
    if (!nodo || !inicioListo) return;
    let creado: maplibregl.Map | undefined;
    try {
      protocoloPmtiles();
      const centro = vista.current ?? (real ? centroReal : undefined) ?? centroDemo;
      const atribucion = t('mapa.atribucion');
      creado = new maplibregl.Map({
        container: nodo,
        style:
          cfg.modo === 'real'
            ? estiloReal({
                pmtilesUrl: cfg.pmtilesUrl,
                glyphsUrl: cfg.glyphsUrl,
                atribucion,
              })
            : estiloDemo(),
        center: [centro.lng, centro.lat],
        zoom: centro.zoom,
        attributionControl: real ? { compact: true, customAttribution: atribucion } : false,
      });
      const alMover = () => {
        const b = creado?.getBounds();
        if (!b || !creado) return;
        const c = creado.getCenter();
        vista.current = { lng: c.lng, lat: c.lat, zoom: creado.getZoom() };
        pedir(`${b.getWest()},${b.getSouth()},${b.getEast()},${b.getNorth()}`);
      };
      creado.on('moveend', alMover);
      setMapa(creado);
    } catch {
      // Sin WebGL la lista sigue sirviendo para elegir el punto.
    }
    return () => {
      setMapa(undefined);
      creado?.remove();
    };
    // `t` cambia con el idioma: la atribución se lee al crear el mapa, no lo recrea.
  }, [cfg, inicioListo, versionMapa, centroReal, real, pedir]);

  const puntos = carga.estado === 'ok' ? carga.puntos : undefined;

  // Un marcador accesible (botón enfocable) por punto, y encuadre inicial alrededor de todos.
  useEffect(() => {
    if (!mapa || !puntos) return;
    const botones = marcadores.current;
    const creados = puntos.map((punto) => {
      const boton = document.createElement('button');
      boton.type = 'button';
      boton.className = 'mapa-marcador';
      boton.setAttribute('aria-label', t('mapa.marcador', { nombre: punto.nombrePublico }));
      boton.setAttribute('aria-pressed', 'false');
      boton.addEventListener('click', () => setSeleccion(punto.codigo));
      botones.set(punto.codigo, boton);
      return new maplibregl.Marker({ element: boton })
        .setLngLat([punto.lng, punto.lat])
        .addTo(mapa);
    });
    if (!ajustado.current && puntos.length > 0) {
      ajustado.current = true;
      const limites = new maplibregl.LngLatBounds();
      for (const punto of puntos) limites.extend([punto.lng, punto.lat]);
      mapa.fitBounds(limites, { padding: 56, maxZoom: 16, duration: 0 });
    }
    return () => {
      for (const m of creados) m.remove();
      botones.clear();
    };
  }, [mapa, puntos, t]);

  const seleccionado = puntos?.find((p) => p.codigo === seleccion);

  // El marcador elegido se resalta y el mapa lo centra (venga el clic del mapa o de la lista).
  useEffect(() => {
    for (const [codigo, boton] of marcadores.current) {
      const activo = codigo === seleccionado?.codigo;
      boton.classList.toggle('mapa-marcador-activo', activo);
      boton.setAttribute('aria-pressed', String(activo));
      if (activo) boton.setAttribute('aria-current', 'true');
      else boton.removeAttribute('aria-current');
    }
    if (mapa && seleccionado) {
      const sinMovimiento = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      mapa.easeTo({
        center: [seleccionado.lng, seleccionado.lat],
        duration: sinMovimiento ? 0 : 300,
      });
    }
    // El centrado solo depende de qué punto se eligió, no de cada refresco de la lista.
  }, [mapa, seleccionado?.codigo, puntos]);

  const cerrarTarjeta = () => {
    const codigo = seleccion;
    setSeleccion(undefined);
    if (codigo) marcadores.current.get(codigo)?.focus();
  };

  const sinGps = ubicacionDenegada || !('geolocation' in navigator);
  const ubicacion = estadoUbicacion(posicion, sinGps, puntos ?? []);
  const distanciaDe = (punto: PuntoPublico) =>
    posicion && ubicacion === 'ok' ? distanciaAlPunto(posicion, punto) : undefined;

  const alGuardarCopia = (blob: Blob, meta: MetadatosMapa) => {
    if (cfg.modo !== 'real') return;
    usarCopiaLocal(protocoloPmtiles(), cfg.pmtilesUrl, blob);
    setGuardado(meta);
    setVersionMapa((v) => v + 1);
  };
  const alBorrarCopia = () => {
    if (cfg.modo !== 'real') return;
    // Primero la lectura remota de vuelta en el `Protocol`; después se recarga el mapa.
    quitarCopiaLocal(protocoloPmtiles(), cfg.pmtilesUrl);
    setGuardado(undefined);
    setVersionMapa((v) => v + 1);
  };

  return (
    <main className="vista-mapa">
      <h1>{t('mapa.titulo')}</h1>
      <p>{t('mapa.indicacion')}</p>
      <div
        ref={lienzo}
        className="mapa-lienzo"
        role="img"
        aria-label={t(real ? 'mapa.lienzoReal' : 'mapa.lienzo')}
      />
      <p className="mapa-pie">{t(real ? 'mapa.pieReal' : 'mapa.pie')}</p>
      {cfg.modo === 'real' && almacen && (
        <ControlSinConexion
          url={cfg.pmtilesUrl}
          almacen={almacen}
          guardado={guardado}
          alGuardar={alGuardarCopia}
          alBorrar={alBorrarCopia}
        />
      )}
      {carga.estado === 'cargando' && <Aviso vivo>{t('mapa.cargando')}</Aviso>}
      {carga.estado === 'error' && (
        <Aviso tono={TONO_ERROR} vivo>
          {t('mapa.error')}
        </Aviso>
      )}
      {ubicacion === 'sin_ubicacion' && (
        <p className="mapa-aviso-discreto">{t('mapa.avisoSinUbicacion')}</p>
      )}
      {ubicacion === 'lejos' && <p className="mapa-aviso-discreto">{t('mapa.avisoLejos')}</p>}
      {seleccionado && (
        <TarjetaPunto
          key={seleccionado.codigo}
          punto={seleccionado}
          distancia={distanciaDe(seleccionado)}
          alCerrar={cerrarTarjeta}
        />
      )}
      {carga.estado === 'ok' && carga.puntos.length === 0 && <Vacio titulo={t('mapa.vacio')} />}
      {carga.estado === 'ok' && carga.puntos.length > 0 && (
        <ul className="mapa-lista">
          {carga.puntos.map((punto) => {
            const distancia = distanciaDe(punto);
            return (
              // Clic en el área de la tarjeta: elige el punto; el enlace y los botones siguen su camino.
              <li
                key={punto.codigo}
                aria-current={punto.codigo === seleccion ? 'true' : undefined}
                className={punto.codigo === seleccion ? 'mapa-lista-activa' : undefined}
                onClick={(e) => {
                  if ((e.target as HTMLElement).closest('a, button')) return;
                  setSeleccion(punto.codigo);
                }}
              >
                <p>
                  <Enlace href={`/p/${encodeURIComponent(punto.codigo)}/llegada`}>
                    {punto.nombrePublico}
                  </Enlace>
                </p>
                <p>{t('mapa.obra', { nombre: punto.obra.nombre })}</p>
                {punto.obra.cui && (
                  <p>
                    <Enlace href={`/obras/${encodeURIComponent(punto.obra.cui)}/proponer`}>
                      {t('propuesta.enlace')}
                    </Enlace>
                  </p>
                )}
                {distancia && <p>{textoDistancia(t, i18n.language, distancia)}</p>}
                <button
                  type="button"
                  className="boton boton-secundario"
                  aria-pressed={punto.codigo === seleccion}
                  onClick={() => setSeleccion(punto.codigo)}
                >
                  {t('mapa.ver')}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </main>
  );
}
