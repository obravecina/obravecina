import { desplazar, type PosicionMedida } from '@obravecina/domain';
import { describe, expect, it } from 'vitest';
import { FACTOR_ACERCANDOSE, UMBRAL_LEJOS_M } from '../mapa/zona.js';
import { estadoLlegada, type EstadoLlegada, type PuntoLlegada } from './llegada.js';

const PUNTO: PuntoLlegada = {
  lat: -12.1,
  lng: -77.03,
  radioM: 25,
  parametros: { esperaGpsS: 30 },
};

function hacia(direccionGrados: number, metros: number, precisionM = 5): PosicionMedida {
  const c = desplazar(PUNTO, direccionGrados, metros);
  return { lat: c.lat, lng: c.lng, precisionM };
}

describe('estadoLlegada (FR-005, FR-009, SC-003)', () => {
  const T0 = 1_000_000;
  // Si estoy al suroeste (225°) del punto, debo caminar hacia el noreste (NE).
  const CASOS: readonly {
    nombre: string;
    posicion: PosicionMedida | undefined;
    sinGps: boolean;
    ahora: number;
    estado: EstadoLlegada;
    habilitado: boolean;
    ubicacionImprecisa: boolean;
    conDistancia: boolean;
  }[] = [
    {
      nombre: 'sin GPS o permiso denegado → sin_ubicacion, sin distancia',
      posicion: undefined,
      sinGps: true,
      ahora: T0,
      estado: 'sin_ubicacion',
      habilitado: false,
      ubicacionImprecisa: false,
      conDistancia: false,
    },
    {
      nombre: 'buscando ubicación inicial → buscando, sin distancia',
      posicion: undefined,
      sinGps: false,
      ahora: T0,
      estado: 'buscando',
      habilitado: false,
      ubicacionImprecisa: false,
      conDistancia: false,
    },
    {
      nombre: 'más allá de UMBRAL_LEJOS_M → lejos_umbral, sin distancia ni rumbo',
      posicion: hacia(180, UMBRAL_LEJOS_M + 500, 10),
      sinGps: false,
      ahora: T0,
      estado: 'lejos_umbral',
      habilitado: false,
      ubicacionImprecisa: false,
      conDistancia: false,
    },
    {
      nombre: 'fuera del radio y más allá de FACTOR_ACERCANDOSE × radioM → lejos',
      posicion: hacia(225, 140, 5),
      sinGps: false,
      ahora: T0,
      estado: 'lejos',
      habilitado: false,
      ubicacionImprecisa: false,
      conDistancia: true,
    },
    {
      nombre: 'fuera del radio pero dentro de FACTOR_ACERCANDOSE × radioM → acercandose',
      posicion: hacia(225, PUNTO.radioM * FACTOR_ACERCANDOSE - 10, 5),
      sinGps: false,
      ahora: T0,
      estado: 'acercandose',
      habilitado: false,
      ubicacionImprecisa: false,
      conDistancia: true,
    },
    {
      nombre: 'GPS impreciso antes de esperaGpsS → esperando_gps, botón deshabilitado',
      posicion: hacia(180, 10, 60),
      sinGps: false,
      ahora: T0 + 15_000,
      estado: 'esperando_gps',
      habilitado: false,
      ubicacionImprecisa: false,
      conDistancia: true,
    },
    {
      nombre: 'GPS impreciso tras vencer esperaGpsS → listo con marca imprecisa',
      posicion: hacia(180, 10, 60),
      sinGps: false,
      ahora: T0 + 30_000,
      estado: 'listo',
      habilitado: true,
      ubicacionImprecisa: true,
      conDistancia: true,
    },
    {
      nombre: 'dentro del radio con buena precisión → listo',
      posicion: hacia(180, 12, 5),
      sinGps: false,
      ahora: T0,
      estado: 'listo',
      habilitado: true,
      ubicacionImprecisa: false,
      conDistancia: true,
    },
  ];

  it.each(CASOS)(
    'FR-005 FR-009 SC-003: $nombre',
    ({ posicion, sinGps, ahora, estado, habilitado, ubicacionImprecisa, conDistancia }) => {
      const r = estadoLlegada({ posicion, sinGps, punto: PUNTO, desde: T0, ahora });
      expect(r.estado).toBe(estado);
      expect(r.habilitado).toBe(habilitado);
      expect(r.habilitado).toBe(r.estado === 'listo');
      expect(r.ubicacionImprecisa).toBe(ubicacionImprecisa);
      if (conDistancia) {
        expect(r.distancia).toBeDefined();
        expect(r.distancia?.metros).toBeLessThanOrEqual(UMBRAL_LEJOS_M);
      } else {
        expect(r.distancia).toBeUndefined();
      }
    },
  );

  it('FR-004: calcula la distancia redondeada y el punto cardinal hacia el punto fijo', () => {
    const r = estadoLlegada({
      posicion: hacia(225, 140, 5),
      sinGps: false,
      punto: PUNTO,
      desde: T0,
      ahora: T0,
    });
    expect(r.distancia).toEqual({ metros: 140, cardinal: 'NE' });
  });

  it('FR-009 SC-003: aunque precisionM sea enorme, más allá de UMBRAL_LEJOS_M nunca habilita ni da distancia', () => {
    const r = estadoLlegada({
      posicion: hacia(0, 1_000_000, 2_000_000),
      sinGps: false,
      punto: PUNTO,
      desde: T0,
      ahora: T0 + 60_000,
    });
    expect(r.estado).toBe('lejos_umbral');
    expect(r.habilitado).toBe(false);
    expect(r.distancia).toBeUndefined();
  });
});
