import { dentroDelRadio, distanciaM, type PosicionMedida } from '@obravecina/domain';
import { distanciaAlPunto, estadoUbicacion, type DistanciaPunto } from '../mapa/ubicacion.js';
import { FACTOR_ACERCANDOSE } from '../mapa/zona.js';

/**
 * Estados de `/p/:codigo/llegada` (011 D-161, D-162; FR-005, FR-009, SC-003).
 * Una sola función pura decide tanto el indicador como `habilitado` del botón de la cámara.
 */
export type EstadoLlegada =
  | 'sin_ubicacion'
  | 'buscando'
  | 'lejos_umbral'
  | 'lejos'
  | 'acercandose'
  | 'esperando_gps'
  | 'listo';

export interface PuntoLlegada {
  readonly lat: number;
  readonly lng: number;
  readonly radioM: number;
  readonly parametros: { readonly esperaGpsS: number };
}

export interface EntradaLlegada {
  readonly posicion: PosicionMedida | undefined;
  readonly sinGps: boolean;
  readonly punto: PuntoLlegada;
  readonly desde: number;
  readonly ahora: number;
}

export interface ResultadoLlegada {
  readonly estado: EstadoLlegada;
  readonly habilitado: boolean;
  readonly ubicacionImprecisa: boolean;
  readonly distancia?: DistanciaPunto;
}

export function estadoLlegada({
  posicion,
  sinGps,
  punto,
  desde,
  ahora,
}: EntradaLlegada): ResultadoLlegada {
  if (sinGps) return { estado: 'sin_ubicacion', habilitado: false, ubicacionImprecisa: false };
  const ubicacion = estadoUbicacion(posicion, sinGps, [punto]);
  if (ubicacion === 'sin_ubicacion') {
    return { estado: 'sin_ubicacion', habilitado: false, ubicacionImprecisa: false };
  }
  if (!posicion || ubicacion === 'esperando') {
    return { estado: 'buscando', habilitado: false, ubicacionImprecisa: false };
  }
  if (ubicacion === 'lejos') {
    return { estado: 'lejos_umbral', habilitado: false, ubicacionImprecisa: false };
  }

  const distancia = distanciaAlPunto(posicion, punto);
  const radio = dentroDelRadio(posicion, punto, punto.radioM);

  if (radio === 'dentro') {
    return { estado: 'listo', habilitado: true, ubicacionImprecisa: false, distancia };
  }
  if (radio === 'impreciso') {
    const esperando = ahora - desde < punto.parametros.esperaGpsS * 1000;
    if (esperando) {
      return { estado: 'esperando_gps', habilitado: false, ubicacionImprecisa: false, distancia };
    }
    return { estado: 'listo', habilitado: true, ubicacionImprecisa: true, distancia };
  }

  const cercaDelRadio = distanciaM(posicion, punto) <= FACTOR_ACERCANDOSE * punto.radioM;
  return {
    estado: cercaDelRadio ? 'acercandose' : 'lejos',
    habilitado: false,
    ubicacionImprecisa: false,
    distancia,
  };
}
