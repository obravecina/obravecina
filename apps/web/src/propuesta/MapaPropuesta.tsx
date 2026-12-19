import { rumbo as rumboHacia } from '@obravecina/domain';
import type { MouseEvent } from 'react';
import { useTranslation } from 'react-i18next';

/**
 * Mapa liviano de la propuesta (005 D-67): el área de la obra, la posición de la vecina y hacia
 * dónde mira la cámara. Es un SVG sin teselas; tocar el mapa fija el rumbo (FR-001, sin brújula).
 */

type Par = readonly [number, number];
export interface AreaMapa {
  readonly type: string;
  readonly coordinates: unknown;
}

function anillos(area: AreaMapa): Par[][] {
  const c = area.coordinates as Par[][] | Par[][][];
  return area.type === 'MultiPolygon'
    ? (c as Par[][][]).map((p) => p[0] ?? [])
    : [(c as Par[][])[0] ?? []];
}

const LADO = 300;
const TRAZO = 'currentColor';

export function MapaPropuesta({
  area,
  posicion,
  rumbo,
  onRumbo,
}: {
  area: AreaMapa;
  posicion: { lat: number; lng: number };
  rumbo: number | undefined;
  onRumbo: (grados: number) => void;
}) {
  const { t } = useTranslation();
  const lista = anillos(area);
  const todos: Par[] = [...lista.flat(), [posicion.lng, posicion.lat]];
  const lngs = todos.map((p) => p[0]);
  const lats = todos.map((p) => p[1]);
  const [minLng, maxLng] = [Math.min(...lngs), Math.max(...lngs)];
  const [minLat, maxLat] = [Math.min(...lats), Math.max(...lats)];
  const cos = Math.cos((((minLat + maxLat) / 2) * Math.PI) / 180);
  const ancho = Math.max((maxLng - minLng) * cos, 1e-6);
  const alto = Math.max(maxLat - minLat, 1e-6);
  const escala = (LADO * 0.8) / Math.max(ancho, alto);
  const x = (lng: number) => LADO / 2 + (lng - (minLng + maxLng) / 2) * cos * escala;
  const y = (lat: number) => LADO / 2 - (lat - (minLat + maxLat) / 2) * escala;
  const px = x(posicion.lng);
  const py = y(posicion.lat);

  function tocar(e: MouseEvent<SVGSVGElement>) {
    const caja = e.currentTarget.getBoundingClientRect();
    const dx = ((e.clientX - caja.left) / caja.width) * LADO - px;
    const dy = ((e.clientY - caja.top) / caja.height) * LADO - py;
    if (dx === 0 && dy === 0) return;
    const lng = posicion.lng + dx / (escala * cos);
    const lat = posicion.lat - dy / escala;
    onRumbo(Math.round(rumboHacia(posicion, { lat, lng })) % 360);
  }

  return (
    <svg
      role="img"
      aria-label={t('propuesta.mapa')}
      viewBox={`0 0 ${LADO} ${LADO}`}
      style={{ width: '100%', maxWidth: 360, border: `1px solid ${TRAZO}` }}
      onClick={tocar}
      data-testid="mapa-propuesta"
    >
      {lista.map((anillo, i) => (
        <polygon
          key={i}
          points={anillo.map((p) => `${x(p[0])},${y(p[1])}`).join(' ')}
          fill={TRAZO}
          fillOpacity={0.2}
          stroke={TRAZO}
        />
      ))}
      <circle cx={px} cy={py} r={6} fill={TRAZO} />
      {rumbo !== undefined && (
        <line
          x1={px}
          y1={py}
          x2={px + 60 * Math.sin((rumbo * Math.PI) / 180)}
          y2={py - 60 * Math.cos((rumbo * Math.PI) / 180)}
          stroke={TRAZO}
          strokeWidth={3}
        />
      )}
    </svg>
  );
}
