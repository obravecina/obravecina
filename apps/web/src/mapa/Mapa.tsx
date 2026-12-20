import { distanciaM, rumbo } from '@obravecina/domain';
import * as maplibregl from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import { Protocol } from 'pmtiles';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Enlace, navegar } from '../componentes/Enlace.js';
import { Aviso, Vacio } from '../componentes/ui/index.js';
import type { PuntoPublico } from '../punto/punto.js';
import { useSensores } from '../sensores/sensores.js';
import { estiloDemo } from './estilo.js';
import { bboxDeZona, ZONA_DEMO } from './zona.js';
import 'maplibre-gl/dist/maplibre-gl.css';
import './mapa.css';

const TONO_ERROR = 'error';

let protocoloListo = false;

function prepararProtocolo(): void {
  if (protocoloListo) return;
  // Vite no resuelve el worker de MapLibre solo; sin esta URL el mapa no dibuja.
  maplibregl.setWorkerUrl(workerUrl);
  const protocolo = new Protocol();
  maplibregl.addProtocol('pmtiles', protocolo.tile);
  protocoloListo = true;
}

type CargaMapa =
  | { readonly estado: 'cargando' }
  | { readonly estado: 'error' }
  | { readonly estado: 'ok'; readonly puntos: readonly PuntoPublico[] };

/** `/mapa`: obras y puntos de la zona de demostración (historia 3, FR-001). */
export function Mapa() {
  const { t } = useTranslation();
  const lienzo = useRef<HTMLDivElement>(null);
  const [carga, setCarga] = useState<CargaMapa>({ estado: 'cargando' });
  const { posicion } = useSensores(false, false);

  useEffect(() => {
    let vigente = true;
    const pedir = (bbox: string) => {
      setCarga({ estado: 'cargando' });
      fetch(`/api/v1/mapa/puntos?bbox=${encodeURIComponent(bbox)}`)
        .then(async (r) => {
          if (!r.ok) return { estado: 'error' } as const;
          return { estado: 'ok', puntos: (await r.json()) as PuntoPublico[] } as const;
        })
        .catch(() => ({ estado: 'error' }) as const)
        .then((siguiente) => vigente && setCarga(siguiente));
    };
    pedir(bboxDeZona());

    const nodo = lienzo.current;
    if (!nodo)
      return () => {
        vigente = false;
      };
    let mapa: maplibregl.Map | undefined;
    try {
      prepararProtocolo();
      mapa = new maplibregl.Map({
        container: nodo,
        style: estiloDemo(),
        center: [ZONA_DEMO.lng, ZONA_DEMO.lat],
        zoom: 13,
        attributionControl: false,
      });
      mapa.on('moveend', () => {
        const b = mapa?.getBounds();
        if (!b) return;
        pedir(`${b.getWest()},${b.getSouth()},${b.getEast()},${b.getNorth()}`);
      });
    } catch {
      // Sin WebGL la lista sigue sirviendo para elegir el punto.
    }
    return () => {
      vigente = false;
      mapa?.remove();
    };
  }, []);

  return (
    <main className="vista-mapa">
      <h1>{t('mapa.titulo')}</h1>
      <p>{t('mapa.indicacion')}</p>
      <div ref={lienzo} className="mapa-lienzo" role="img" aria-label={t('mapa.lienzo')} />
      {carga.estado === 'cargando' && <Aviso vivo>{t('mapa.cargando')}</Aviso>}
      {carga.estado === 'error' && (
        <Aviso tono={TONO_ERROR} vivo>
          {t('mapa.error')}
        </Aviso>
      )}
      {carga.estado === 'ok' && carga.puntos.length === 0 && <Vacio titulo={t('mapa.vacio')} />}
      {carga.estado === 'ok' && carga.puntos.length > 0 && (
        <ul className="mapa-lista">
          {carga.puntos.map((punto) => (
            <li key={punto.codigo}>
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
              {posicion && (
                <p>
                  {t('mapa.distancia', {
                    metros: Math.round(distanciaM(posicion, punto)),
                    grados: Math.round(rumbo(posicion, punto)),
                  })}
                </p>
              )}
              <button
                type="button"
                onClick={() => navegar(`/p/${encodeURIComponent(punto.codigo)}/llegada`)}
              >
                {t('mapa.ir')}
              </button>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
