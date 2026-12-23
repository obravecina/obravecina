import { useZonaMapa } from './useZonaMapa.js';
import * as maplibregl from 'maplibre-gl';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Enlace } from '../componentes/Enlace.js';
import { Aviso, Vacio } from '../componentes/ui/index.js';
import type { PuntoPublico } from '../punto/punto.js';
import { useSensores } from '../sensores/sensores.js';
import { AtribucionMapa } from './AtribucionMapa.js';
import { ControlSinConexion } from './ControlSinConexion.js';
import { useAreasObra } from './areas.js';
import { capasAreaObra, estiloDemo, estiloReal } from './estilo.js';
import { protocoloPmtiles } from './protocolo.js';
import { TarjetaPunto } from './TarjetaPunto.js';
import { agruparPorObra, cercanos, filtrarPuntos } from './lista.js';
import { useVistaLista } from './useVistaLista.js';
import { SelectorVista } from './SelectorVista.js';
import { distanciaAlPunto, estadoUbicacion, mismosPuntos } from './ubicacion.js';
import { useFuenteMapa } from './useFuenteMapa.js';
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

  const [sinMapa, setSinMapa] = useState(false);
  const lienzo = useRef<HTMLDivElement>(null);
  const [mapa, setMapa] = useState<maplibregl.Map>();
  const vista = useRef<CentroMapa | undefined>(undefined);
  const ajustado = useRef(false);
  const marcadores = useRef(new Map<string, HTMLButtonElement>());
  const vigente = useRef(true);

  const [carga, setCarga] = useState<CargaMapa>({ estado: 'cargando' });
  const [seleccion, setSeleccion] = useState<string>();
  const [puntoEnlace, setPuntoEnlace] = useState<PuntoPublico>();
  const sensores = useSensores(false, false);
  const [gps, setGps] = useState<'esperando' | 'error' | { lat: number; lng: number }>();
  const posicion = sensores.posicion ?? (typeof gps === 'object' ? gps : undefined);
  const [consulta, buscar] = useState('');
  const [municipio, elegirMunicipio] = useState<string>();
  const solicitud = useRef(0);

  // Mapa real: almacén de la copia sin conexión, copia restaurada y centro inicial (D-164).
  const base = configMapa();
  const codigo = new URLSearchParams(window.location.search).get('punto')?.trim();
  const [resuelto, setResuelto] = useState(!codigo);
  const zona = useZonaMapa({
    config,
    municipalidadId: municipio ?? puntoEnlace?.municipalidadId,
    centro: puntoEnlace ?? (base.modo === 'real' ? base.centro : undefined) ?? centroDemo,
  });
  const fuente = useFuenteMapa(resuelto ? zona : { modo: 'demo' });
  const cfg = fuente.config;
  const real = cfg.modo === 'real';
  const inicioListo = resuelto && !zona.pendiente && fuente.listo;
  const { almacen, guardado, centro: centroReal, version: versionMapa } = fuente;

  const pedir = useCallback((bbox: string) => {
    const turno = ++solicitud.current;
    // Con puntos ya cargados no se vuelve a «cargando»: la lista y la tarjeta no parpadean.
    setCarga((previa) => (previa.estado === 'ok' ? previa : { estado: 'cargando' }));
    fetch(`/api/v1/mapa/puntos?bbox=${encodeURIComponent(bbox)}`)
      .then(async (r) => {
        if (!r.ok) return { estado: 'error' } as const;
        return { estado: 'ok', puntos: (await r.json()) as PuntoPublico[] } as const;
      })
      .catch(() => ({ estado: 'error' }) as const)
      .then((siguiente) => {
        if (!vigente.current || turno !== solicitud.current) return;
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

  // Primera consulta: `?punto=<codigo>` (D-166), la zona de demostración o el centro del mapa real.
  useEffect(() => {
    if (!codigo) return;
    let activo = true;
    fetch(`/api/v1/puntos/${encodeURIComponent(codigo)}`)
      .then(async (r) => (r.ok ? ((await r.json()) as PuntoPublico) : undefined))
      .catch(() => undefined)
      .then((objetivo) => {
        if (!activo || !vigente.current) return;
        setResuelto(true);
        if (!objetivo) return;
        vista.current = { lng: objetivo.lng, lat: objetivo.lat, zoom: 16 };
        ajustado.current = true;
        setPuntoEnlace(objetivo);
        setSeleccion(objetivo.codigo);
      });
    return () => {
      activo = false;
    };
  }, [codigo]);
  useEffect(() => {
    if (!inicioListo) return;
    const centro = puntoEnlace ?? centroReal;
    const limites = municipio && zona.zonas?.find((z) => z.municipalidadId === municipio)?.bbox;
    pedir(limites ? limites.join(',') : centro ? bboxAlrededor(centro) : bboxDeZona());
  }, [inicioListo, puntoEnlace, centroReal, pedir, municipio, zona.zonas]);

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
        attributionControl: false,
      });
      const alMover = () => {
        const b = creado?.getBounds();
        if (!b || !creado) return;
        const c = creado.getCenter();
        vista.current = { lng: c.lng, lat: c.lat, zoom: creado.getZoom() };
        pedir(`${b.getWest()},${b.getSouth()},${b.getEast()},${b.getNorth()}`);
      };
      creado.on('moveend', alMover);
      setSinMapa(false);
      const instancia = creado;
      instancia.on('load', () => {
        instancia.addSource('obras-areas', {
          type: 'geojson',
          data: { type: 'FeatureCollection', features: [] },
        });
        for (const capa of capasAreaObra('obras-areas', 'obras-area')) instancia.addLayer(capa);
        setMapa(instancia);
      });
    } catch {
      setSinMapa(true); // Sin WebGL la lista sigue sirviendo para elegir el punto.
    }
    return () => {
      setMapa(undefined);
      creado?.remove();
    };
    // `t` cambia con el idioma: la atribución se lee al crear el mapa, no lo recrea.
  }, [cfg, inicioListo, versionMapa, centroReal, real, pedir]);

  const nombres = useMemo(
    () => new Map(zona.zonas?.map((z) => [z.municipalidadId, z.nombre])),
    [zona.zonas],
  );
  const cargados = carga.estado === 'ok' ? carga.puntos : undefined;
  const puntos = useMemo(() => {
    if (!cargados) return undefined;
    const locales = municipio
      ? cargados.filter((p) => !p.municipalidadId || p.municipalidadId === municipio)
      : cargados;
    return filtrarPuntos(locales, consulta, nombres);
  }, [cargados, municipio, consulta, nombres]);

  function cambiarZona(id: string) {
    solicitud.current++;
    vista.current = undefined;
    ajustado.current = false;
    setCarga({ estado: 'cargando' });
    setPuntoEnlace(undefined);
    setSeleccion(undefined);
    buscar('');
    elegirMunicipio(id);
    if (codigo) {
      const url = new URL(window.location.href);
      url.searchParams.delete('punto');
      window.history.replaceState(window.history.state, '', url);
    }
  }

  const cuis = useMemo(
    () => Array.from(new Set(puntos?.flatMap((p) => (p.obra.cui ? [p.obra.cui] : [])))),
    [puntos],
  );
  const areas = useAreasObra(cuis);
  useEffect(() => {
    if (!mapa) return;
    type Datos = Exclude<maplibregl.GeoJSONSourceSpecification['data'], string>;
    const features: Extract<Datos, { type: 'FeatureCollection' }>['features'] = [];
    for (const cui of cuis) {
      const area = areas.get(cui);
      if (area)
        features.push({
          type: 'Feature',
          properties: { cui },
          geometry: area as unknown as Extract<Datos, { type: 'Feature' }>['geometry'],
        });
    }
    mapa
      .getSource<maplibregl.GeoJSONSource>('obras-areas')
      ?.setData({ type: 'FeatureCollection', features });
  }, [mapa, cuis, areas]);

  // Un marcador accesible (botón enfocable) por punto, y encuadre inicial alrededor de todos.
  useEffect(() => {
    if (!mapa || !puntos) return;
    const botones = marcadores.current;
    const creados = puntos.map((punto) => {
      const boton = document.createElement('button');
      boton.type = 'button';
      boton.className = punto.siluetaUrl ? 'mapa-marcador mapa-referencia' : 'mapa-marcador';
      boton.setAttribute(
        'aria-description',
        t(punto.siluetaUrl ? 'mapa.conSilueta' : 'mapa.primera'),
      );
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
      mapa.fitBounds(limites, {
        padding: { top: 80, right: 84, bottom: 76, left: 64 },
        maxZoom: 16,
        duration: 0,
      });
    }
    return () => {
      for (const m of creados) m.remove();
      botones.clear();
    };
  }, [mapa, puntos, t]);

  const seleccionado =
    puntos?.find((p) => p.codigo === seleccion) ??
    (puntoEnlace?.codigo === seleccion ? puntoEnlace : undefined);

  // El marcador elegido se resalta y el mapa lo centra (venga el clic del mapa o de la lista).
  useEffect(() => {
    for (const [codigo, boton] of marcadores.current) {
      const activo = codigo === seleccionado?.codigo;
      boton.classList.toggle('mapa-marcador-activo', activo);
      boton.setAttribute('aria-pressed', String(activo));
      if (activo) boton.setAttribute('aria-current', 'true');
      else boton.removeAttribute('aria-current');
    }
  }, [mapa, seleccionado?.codigo, puntos, t]);

  useEffect(() => {
    if (mapa && seleccionado) {
      const sinMovimiento = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      mapa.easeTo({
        center: [seleccionado.lng, seleccionado.lat],
        ...(puntoEnlace?.codigo === seleccionado.codigo ? { zoom: 16 } : {}),
        duration: sinMovimiento ? 0 : 300,
      });
    }
    // El centrado solo depende de qué punto se eligió, no de cada refresco de la lista.
  }, [mapa, seleccionado?.codigo, puntoEnlace?.codigo]);

  const cerrarTarjeta = () => {
    const codigo = seleccion;
    setSeleccion(undefined);
    if (codigo) marcadores.current.get(codigo)?.focus();
  };

  const sinGps = gps === 'error' || sensores.ubicacionDenegada || !('geolocation' in navigator);
  const ubicacion = estadoUbicacion(posicion, sinGps, puntos ?? []);
  const distanciaDe = (punto: PuntoPublico) =>
    posicion && ubicacion === 'ok' ? distanciaAlPunto(posicion, punto) : undefined;

  const lista = useVistaLista(ubicacion);
  // Solo centramos el mapa en un punto público, nunca en las coordenadas del teléfono.
  function usarUbicacion() {
    const mostrar = (ubicacion: { lat: number; lng: number }) => {
      setGps(ubicacion);
      lista.elegir('cercanos');
      setSeleccion(cercanos(puntos ?? [], ubicacion)[0]?.punto.codigo);
    };
    if (posicion) return mostrar(posicion);
    if (!navigator.geolocation) return setGps('error');
    setGps('esperando');
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => mostrar({ lat: coords.latitude, lng: coords.longitude }),
      () => setGps('error'),
    );
  }
  const fila = (punto: PuntoPublico, distancia = distanciaDe(punto)) => (
    <li
      key={punto.codigo}
      aria-current={punto.codigo === seleccion ? 'true' : undefined}
      className={punto.codigo === seleccion ? 'mapa-lista-activa' : undefined}
      onClick={(e) => {
        if ((e.target as HTMLElement).closest('a, button')) return;
        setSeleccion(punto.codigo);
      }}
    >
      <Enlace href={`/p/${encodeURIComponent(punto.codigo)}/llegada`}>{punto.nombrePublico}</Enlace>
      {distancia && (
        <small>
          {distancia.metros < 1000
            ? t('mapa.vista.metros', { valor: distancia.metros })
            : t('mapa.vista.km', {
                valor: (distancia.metros / 1000).toLocaleString(i18n.language, {
                  maximumFractionDigits: 1,
                }),
              })}
        </small>
      )}
      <button
        type="button"
        className="boton boton-secundario"
        aria-label={t('mapa.ver')}
        aria-pressed={punto.codigo === seleccion}
        onClick={() => setSeleccion(punto.codigo)}
      >
        {t('mapa.vista.ver')}
      </button>
    </li>
  );
  return (
    <main className="vista-mapa">
      <h1>{t('mapa.titulo')}</h1>
      <p>{t('mapa.indicacion')}</p>
      <div className="mapa-herramientas">
        <input
          type="search"
          aria-label={t('mapa.buscar')}
          placeholder={t('mapa.consulta')}
          value={consulta}
          onChange={(e) => {
            buscar(e.target.value);
            setSeleccion(undefined);
          }}
        />
        <button
          type="button"
          className="boton boton-primario"
          disabled={gps === 'esperando'}
          onClick={usarUbicacion}
        >
          {t(gps === 'esperando' ? 'mapa.localizando' : 'mapa.gps')}
        </button>
      </div>
      {resuelto && nombres.size > 1 && (
        <label className="mapa-zonas">
          {t('mapa.elegirZona')}
          <select
            value={
              municipio ?? (zona.modo === 'real' ? zona.copia?.municipalidadId : undefined) ?? ''
            }
            onChange={(e) => cambiarZona(e.target.value)}
          >
            <option disabled value="">
              {t('mapa.elegirZona')}
            </option>
            {Array.from(nombres, ([id, nombre]) => (
              <option key={id} value={id}>
                {t('mapa.opcionZona', {
                  nombre,
                  count: cargados?.filter((p) => p.municipalidadId === id).length ?? 0,
                })}
              </option>
            ))}
          </select>
        </label>
      )}
      <div className="mapa-base">
        <div className="mapa-marco" hidden={sinMapa}>
          <div
            ref={lienzo}
            className="mapa-lienzo"
            role="group"
            aria-label={t(real ? 'mapa.lienzoReal' : 'mapa.lienzo')}
          />
          <AtribucionMapa real={real} />
          {mapa && (
            <div className="mapa-zoom">
              <button
                type="button"
                className="boton boton-secundario"
                aria-label={t('captura.guia.mas')}
                onClick={() => mapa.zoomIn({ duration: 0 })}
              >
                {t('mapa.mas')}
              </button>
              <button
                type="button"
                className="boton boton-secundario"
                aria-label={t('captura.guia.menos')}
                onClick={() => mapa.zoomOut({ duration: 0 })}
              >
                {t('mapa.menos')}
              </button>
            </div>
          )}
        </div>
        {!sinMapa && (
          <div className="mapa-leyenda">
            <span>
              <i aria-hidden={true} />
              {t('mapa.primera')}
            </span>
            <span>
              <i aria-hidden={true} className="mapa-referencia" />
              {t('mapa.conSilueta')}
            </span>
            <span>
              <i aria-hidden={true} className="mapa-elegido" />
              {t('mapa.seleccionado')}
            </span>
          </div>
        )}
        {cfg.modo === 'real' && almacen && (
          <ControlSinConexion
            key={cfg.copia?.clave ?? cfg.pmtilesUrl}
            copia={cfg.copia}
            versionNueva={
              !!cfg.copia && guardado?.version !== undefined && cfg.copia.version > guardado.version
            }
            url={cfg.pmtilesUrl}
            almacen={almacen}
            guardado={guardado}
            alGuardar={fuente.guardarCopia}
            alBorrar={fuente.borrarCopia}
          />
        )}
      </div>
      <div className="mapa-listado">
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
        {puntos?.length === 0 && (
          <Vacio titulo={t(consulta.trim() ? 'mapa.sinResultados' : 'mapa.vacio')} />
        )}
        {puntos && puntos.length > 0 && (
          <>
            <SelectorVista {...lista} disponible={ubicacion === 'ok'} />
            {lista.vista === 'cercanos' && posicion ? (
              <ul className="mapa-lista">
                {cercanos(puntos, posicion).map(({ punto, distancia }) => fila(punto, distancia))}
              </ul>
            ) : (
              agruparPorObra(puntos).map(({ obra, clave, puntos: grupo }) => (
                <section key={clave} className="mapa-obra">
                  <h2>{obra.nombre}</h2>
                  {obra.cui && (
                    <div className="mapa-acciones">
                      <Enlace href={`/obras/${encodeURIComponent(obra.cui)}`}>
                        {t('mapa.obraCabecera.ver')}
                      </Enlace>
                      <Enlace href={`/obras/${encodeURIComponent(obra.cui)}/proponer`}>
                        {t('mapa.obraCabecera.proponer')}
                      </Enlace>
                    </div>
                  )}
                  <ul className="mapa-lista">{grupo.map((p) => fila(p))}</ul>
                </section>
              ))
            )}
          </>
        )}
      </div>
    </main>
  );
}
