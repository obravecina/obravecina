import {
  desplazar,
  distanciaM,
  type AreaGeoJson,
  type Coordenada,
  type PoligonoGeoJson,
} from '@obravecina/domain';
import * as maplibregl from 'maplibre-gl';
import type { GeoJSONSourceSpecification, StyleSpecification } from 'maplibre-gl';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  capaRumboMinimapa,
  COLOR_RUMBO_MINIMAPA,
  capasAreaObra,
  capasRadioPunto,
  estiloDemo,
  estiloReal,
} from './estilo.js';
import { protocoloPmtiles } from './protocolo.js';
import { useFuenteMapa } from './useFuenteMapa.js';
import { useZonaMapa } from './useZonaMapa.js';
import { UMBRAL_LEJOS_M, type ConfigMapa } from './zona.js';
import 'maplibre-gl/dist/maplibre-gl.css';
import './mapa.css';

const LADOS_CIRCULO = 64;
const LARGO_RUMBO_M = 80;
const ZOOM_CERCA = 16;
const ZOOM_LEJOS = 13;

type DatosGeoJson = Exclude<GeoJSONSourceSpecification['data'], string>;
const VACIO: DatosGeoJson = { type: 'FeatureCollection', features: [] };

/** Polígono de 64 lados alrededor del punto fijo, armado con `desplazar()` del dominio (D-165). */
export function circuloGeoJson(centro: Coordenada, radioM: number): PoligonoGeoJson {
  const anillo: [number, number][] = [];
  for (let i = 0; i < LADOS_CIRCULO; i++) {
    const vertice = desplazar(centro, (i * 360) / LADOS_CIRCULO, radioM);
    anillo.push([vertice.lng, vertice.lat]);
  }
  anillo.push(anillo[0] as [number, number]);
  return { type: 'Polygon', coordinates: [anillo] };
}

export function trayecto(
  pos: Coordenada | undefined,
  destino: Coordenada | undefined,
): DatosGeoJson {
  if (!pos || !destino || distanciaM(pos, destino) > UMBRAL_LEJOS_M) return VACIO;
  return {
    type: 'LineString',
    coordinates: [
      [pos.lng, pos.lat],
      [destino.lng, destino.lat],
    ],
  };
}
function datosRadio(punto: PropsMinimapa['punto']): DatosGeoJson {
  if (!punto || !punto.radioM || punto.radioM <= 0) return VACIO;
  return {
    type: 'Feature',
    properties: {},
    geometry: circuloGeoJson(punto, punto.radioM),
  };
}

function datosArea(area: AreaGeoJson | undefined): DatosGeoJson {
  if (!area) return VACIO;
  return {
    type: 'Feature',
    properties: {},
    geometry: area as unknown as Extract<DatosGeoJson, { type: 'Feature' }>['geometry'],
  };
}

function datosRumbo(
  posicion: { readonly lng: number; readonly lat: number } | undefined,
  rumbo: number | undefined,
): DatosGeoJson {
  if (!posicion || rumbo === undefined || !Number.isFinite(rumbo)) return VACIO;
  const fin = desplazar(posicion, rumbo, LARGO_RUMBO_M);
  return {
    type: 'Feature',
    properties: {},
    geometry: {
      type: 'LineString',
      coordinates: [
        [posicion.lng, posicion.lat],
        [fin.lng, fin.lat],
      ],
    },
  };
}

function puntosDeArea(area: AreaGeoJson): readonly (readonly [number, number])[] {
  if (area.type === 'Polygon') return area.coordinates.flat();
  return area.coordinates.flat(2);
}

function movimientoReducido(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

export interface PropsMinimapa {
  readonly centro: { readonly lng: number; readonly lat: number };
  readonly controles?: boolean;
  readonly orientacion?: number | undefined;
  readonly zoom?: number | undefined;
  readonly punto?:
    | { readonly lng: number; readonly lat: number; readonly radioM?: number | undefined }
    | undefined;
  readonly posicion?: { readonly lng: number; readonly lat: number } | undefined;
  readonly area?: AreaGeoJson | undefined;
  readonly rumbo?: number | undefined;
  readonly alTocar?: ((lngLat: { lng: number; lat: number }) => void) | undefined;
  readonly etiqueta: string;
  readonly alFallar?: (() => void) | undefined;
  readonly municipalidadId?: string | undefined;
  readonly config?: ConfigMapa | undefined;
  readonly 'data-testid'?: string | undefined;
}

/**
 * Minimapa reutilizable sobre PMTiles del propio origen o la copia sin conexión (011 D-165;
 * FR-001 a FR-003, FR-007, FR-011, FR-012, FR-014).
 */
export function MinimapaPMTiles({
  centro,
  zoom,
  controles,
  orientacion,
  punto,
  posicion,
  area,
  rumbo,
  alTocar,
  etiqueta,
  alFallar,
  municipalidadId,
  config,
  'data-testid': testId,
}: PropsMinimapa) {
  const { t } = useTranslation();
  const zona = useZonaMapa({ centro, municipalidadId, config });
  const fuente = useFuenteMapa(zona);
  const cfg = fuente.config;
  const [centrado, centrar] = useState(0);
  const cono = useRef<HTMLDivElement | null>(null);
  const lienzo = useRef<HTMLDivElement>(null);
  const [mapa, setMapa] = useState<maplibregl.Map>();

  const interactivo = alTocar !== undefined;
  const zoomEfectivo = zoom ?? (posicion ? ZOOM_CERCA : ZOOM_LEJOS);

  const inicialRef = useRef({ centro, zoomEfectivo, punto, posicion, area, rumbo });
  inicialRef.current = { centro, zoomEfectivo, punto, posicion, area, rumbo };
  const alTocarRef = useRef(alTocar);
  alTocarRef.current = alTocar;
  const alFallarRef = useRef(alFallar);
  alFallarRef.current = alFallar;

  // Crea una sola instancia de MapLibre cuando la fuente está lista (no al cambiar el idioma).
  useEffect(() => {
    const nodo = lienzo.current;
    if (!nodo || zona.pendiente || !fuente.listo) return;
    let creado: maplibregl.Map | undefined;
    try {
      protocoloPmtiles();
      const atribucion = t('mapa.atribucion');
      const base: StyleSpecification =
        cfg.modo === 'real'
          ? estiloReal({
              pmtilesUrl: cfg.pmtilesUrl,
              glyphsUrl: cfg.glyphsUrl,
              atribucion,
            })
          : estiloDemo();
      const ini = inicialRef.current;
      const estilo: StyleSpecification = {
        ...base,
        sources: {
          ...base.sources,
          trayecto: { type: 'geojson', data: trayecto(ini.posicion, ini.punto) },
          'minimapa-area': { type: 'geojson', data: datosArea(ini.area) },
          'minimapa-radio': { type: 'geojson', data: datosRadio(ini.punto) },
          'minimapa-rumbo': { type: 'geojson', data: datosRumbo(ini.posicion, ini.rumbo) },
        },
        layers: [
          ...base.layers,
          ...capasAreaObra('minimapa-area'),
          ...capasRadioPunto('minimapa-radio'),
          {
            id: 'trayecto',
            source: 'trayecto',
            type: 'line',
            paint: {
              'line-color': COLOR_RUMBO_MINIMAPA,
              'line-dasharray': [3, 3],
              'line-width': 2,
              'line-opacity': 0.75,
            },
          },
          capaRumboMinimapa('minimapa-rumbo'),
        ],
      };
      creado = new maplibregl.Map({
        container: nodo,
        style: estilo,
        center: [ini.centro.lng, ini.centro.lat],
        zoom: ini.zoomEfectivo,
        interactive: interactivo,
        attributionControl:
          cfg.modo === 'real' ? { compact: true, customAttribution: atribucion } : false,
      });

      const canvas = creado.getCanvas?.();
      canvas?.removeAttribute('role');
      canvas?.removeAttribute('aria-label');
      if (!interactivo) {
        for (const el of nodo.querySelectorAll<HTMLElement>('[tabindex], summary, button, a')) {
          el.setAttribute('tabindex', '-1');
        }
      } else {
        creado.on('click', (e) => {
          alTocarRef.current?.({ lng: e.lngLat.lng, lat: e.lngLat.lat });
        });
      }
      setMapa(creado);
    } catch {
      alFallarRef.current?.();
    }
    return () => {
      setMapa(undefined);
      creado?.remove();
    };
    // `t` no va en las dependencias: cambiar de idioma actualiza `aria-label` sin recrear el mapa.
  }, [cfg, zona.pendiente, fuente.listo, fuente.version, interactivo]);

  // Actualiza las fuentes GeoJSON sin recrear el mapa cuando cambian las props.
  useEffect(() => {
    if (!mapa) return;
    const actualizar = () => {
      mapa.getSource<maplibregl.GeoJSONSource>('trayecto')?.setData?.(trayecto(posicion, punto));
      (
        mapa.getSource('minimapa-area') as { setData?: (d: DatosGeoJson) => void } | undefined
      )?.setData?.(datosArea(area));
      (
        mapa.getSource('minimapa-radio') as { setData?: (d: DatosGeoJson) => void } | undefined
      )?.setData?.(datosRadio(punto));
      (
        mapa.getSource('minimapa-rumbo') as { setData?: (d: DatosGeoJson) => void } | undefined
      )?.setData?.(datosRumbo(posicion, rumbo));
    };
    actualizar();
  }, [mapa, area, punto, posicion, rumbo]);

  // Marcadores no interactivos para el punto fijo y la ubicación de la vecina.
  useEffect(() => {
    if (!mapa) return;
    const creados: maplibregl.Marker[] = [];
    if (punto) {
      const elPunto = document.createElement('div');
      elPunto.className = 'minimapa-marcador-punto';
      elPunto.setAttribute('aria-hidden', 'true');
      creados.push(
        new maplibregl.Marker({ element: elPunto }).setLngLat([punto.lng, punto.lat]).addTo(mapa),
      );
    }
    if (posicion) {
      const elPos = document.createElement('div');
      elPos.className = 'minimapa-marcador-ubicacion';
      cono.current = document.createElement('div');
      elPos.append(cono.current);
      elPos.setAttribute('aria-hidden', 'true');
      creados.push(
        new maplibregl.Marker({ element: elPos })
          .setLngLat([posicion.lng, posicion.lat])
          .addTo(mapa),
      );
    }
    return () => {
      for (const m of creados) m.remove();
    };
  }, [mapa, punto?.lng, punto?.lat, posicion?.lng, posicion?.lat]);

  useEffect(() => {
    if (!cono.current) return;
    cono.current.className = orientacion === undefined ? '' : 'minimapa-cono';
    cono.current.style.transform = 'rotate(' + (orientacion ?? 0) + 'deg)';
  }, [mapa, posicion?.lat, posicion?.lng, punto?.lat, punto?.lng, orientacion]);
  // Encuadra el punto/área y la ubicación respetando `prefers-reduced-motion` (FR-011).
  useEffect(() => {
    if (!mapa) return;
    const duracion = movimientoReducido() ? 0 : 250;
    const coords: [number, number][] = [];
    if (punto) coords.push([punto.lng, punto.lat]);
    if (posicion) coords.push([posicion.lng, posicion.lat]);
    if (area) {
      for (const par of puntosDeArea(area)) coords.push([par[0], par[1]]);
    }
    if (coords.length >= 2) {
      const limites = new maplibregl.LngLatBounds();
      for (const c of coords) limites.extend(c);
      mapa.fitBounds(limites, { padding: 36, maxZoom: 17, duration: duracion });
    } else {
      mapa.easeTo({
        center: [centro.lng, centro.lat],
        zoom: zoomEfectivo,
        duration: duracion,
      });
    }
  }, [
    mapa,
    centrado,
    centro.lng,
    centro.lat,
    zoomEfectivo,
    punto?.lng,
    punto?.lat,
    posicion?.lng,
    posicion?.lat,
    area,
  ]);

  return (
    <div className="minimapa-marco">
      <div
        ref={lienzo}
        className="minimapa"
        role="img"
        aria-label={etiqueta}
        data-testid={mapa ? testId : undefined}
      />
      {controles && mapa && (
        <div className="minimapa-controles">
          <button
            type="button"
            aria-label={t('captura.guia.mas')}
            onClick={() => mapa.zoomIn({ duration: 0 })}
          >
            +
          </button>
          <button
            type="button"
            aria-label={t('captura.guia.menos')}
            onClick={() => mapa.zoomOut({ duration: 0 })}
          >
            −
          </button>
          <button
            type="button"
            aria-label={t('captura.guia.centrar')}
            onClick={() => centrar((n) => n + 1)}
          >
            ◎
          </button>
        </div>
      )}
    </div>
  );
}
