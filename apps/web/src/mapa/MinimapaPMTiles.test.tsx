// @vitest-environment happy-dom
import type { AreaGeoJson } from '@obravecina/domain';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { crearI18n } from '../i18n/index.js';
import type { ConfigMapa } from './zona.js';

const estadoMock = vi.hoisted(() => ({
  lanzarAlCrear: false,
  opciones: [] as Record<string, unknown>[],
  addProtocolLlamadas: 0,
  clicks: [] as ((e: { lngLat: { lng: number; lat: number } }) => void)[],
  marcadores: [] as { el: HTMLElement; lngLat: [number, number] }[],
}));

vi.mock('maplibre-gl', () => {
  class Map {
    private readonly contenedor: HTMLElement;
    private readonly canvas: HTMLCanvasElement;
    constructor(opciones: Record<string, unknown>) {
      if (estadoMock.lanzarAlCrear) throw new Error('WebGL no disponible');
      estadoMock.opciones.push(opciones);
      this.contenedor = opciones.container as HTMLElement;
      this.canvas = document.createElement('canvas');
      this.canvas.className = 'maplibregl-canvas';
      this.canvas.setAttribute('tabindex', opciones.interactive === false ? '-1' : '0');
      this.canvas.setAttribute('role', 'region');
      this.canvas.setAttribute('aria-label', 'Map');
      this.contenedor.append(this.canvas);
      if (opciones.attributionControl) {
        const details = document.createElement('details');
        const summary = document.createElement('summary');
        summary.className = 'maplibregl-ctrl-attrib-button';
        details.append(summary);
        this.contenedor.append(details);
      }
    }
    getCanvas() {
      return this.canvas;
    }
    on(evento: string, cb: (e: { lngLat: { lng: number; lat: number } }) => void) {
      if (evento === 'click') estadoMock.clicks.push(cb);
    }
    getSource() {
      return { setData: vi.fn() };
    }
    fitBounds = vi.fn();
    easeTo = vi.fn();
    remove() {
      this.canvas.remove();
    }
  }
  class Marker {
    private coords: [number, number] = [0, 0];
    constructor(private readonly o: { element: HTMLElement }) {}
    setLngLat(c: [number, number]) {
      this.coords = c;
      return this;
    }
    addTo() {
      estadoMock.marcadores.push({ el: this.o.element, lngLat: this.coords });
      return this;
    }
    remove() {
      this.o.element.remove();
    }
  }
  class LngLatBounds {
    extend() {
      return this;
    }
  }
  return {
    Map,
    Marker,
    LngLatBounds,
    setWorkerUrl: vi.fn(),
    addProtocol: vi.fn(() => {
      estadoMock.addProtocolLlamadas += 1;
    }),
  };
});

vi.mock('./sin-conexion/almacen.js', () => ({
  crearAlmacen: () =>
    Promise.resolve({
      tipo: 'indexeddb',
      listar: async () => [],
      leer: () => Promise.resolve(undefined),
      abrirEscritor: () => Promise.reject(new Error('no se usa')),
      borrar: () => Promise.resolve(),
    }),
}));

import { MinimapaPMTiles, trayecto } from './MinimapaPMTiles.js';

const CENTRO = { lng: -77.03, lat: -12.1 };
const REAL: ConfigMapa = {
  modo: 'real',
  pmtilesUrl: '/mapas/zona.pmtiles',
  glyphsUrl: '/mapas/fuentes/{fontstack}/{range}.pbf',
};

beforeEach(() => {
  estadoMock.lanzarAlCrear = false;
  estadoMock.opciones.length = 0;
  estadoMock.clicks.length = 0;
  estadoMock.marcadores.length = 0;
});

afterEach(() => {
  cleanup();
});

describe('MinimapaPMTiles (FR-001, FR-002, FR-007, FR-011, FR-012, FR-014)', () => {
  it('FR-001 FR-002: usa estiloReal según configMapa sin orígenes externos y registra pmtiles:// una sola vez', async () => {
    const i18n = crearI18n('es');
    const { unmount } = render(
      <I18nextProvider i18n={i18n}>
        <MinimapaPMTiles centro={CENTRO} etiqueta="Mapa del punto" config={REAL} />
      </I18nextProvider>,
    );
    await waitFor(() => expect(estadoMock.opciones).toHaveLength(1));
    unmount();

    render(
      <I18nextProvider i18n={i18n}>
        <MinimapaPMTiles centro={CENTRO} etiqueta="Segundo mapa" config={{ modo: 'demo' }} />
      </I18nextProvider>,
    );
    await waitFor(() => expect(estadoMock.opciones).toHaveLength(2));

    expect(estadoMock.addProtocolLlamadas).toBe(1);
    const estiloReal = estadoMock.opciones[0]?.style as {
      sources: Record<string, unknown>;
      glyphs?: string;
    };
    expect(estiloReal.sources.osm).toMatchObject({ url: 'pmtiles:///mapas/zona.pmtiles' });
    expect(JSON.stringify(estiloReal)).not.toMatch(/https?:\/\//);

    const estiloDemo = estadoMock.opciones[1]?.style as { sources: Record<string, unknown> };
    expect(estiloDemo.sources.demo).toMatchObject({
      url: 'pmtiles:///mapas/demostracion.pmtiles',
    });
  });

  it('FR-007: dibuja el círculo del radio (64 lados) en la capa minimapa-radio', async () => {
    render(
      <I18nextProvider i18n={crearI18n('es')}>
        <MinimapaPMTiles
          centro={CENTRO}
          punto={{ ...CENTRO, radioM: 25 }}
          posicion={{ lng: -77.0305, lat: -12.1 }}
          etiqueta="Minimapa con radio"
          config={{ modo: 'demo' }}
        />
      </I18nextProvider>,
    );
    await waitFor(() => expect(estadoMock.opciones).toHaveLength(1));
    const estilo = estadoMock.opciones[0]?.style as {
      sources: Record<
        string,
        { type: string; data?: { geometry?: { coordinates?: number[][][] } } }
      >;
      layers: { id: string }[];
    };
    expect(estilo.layers.map((l) => l.id)).toContain('minimapa-radio');
    expect(estilo.layers.map((l) => l.id)).toContain('minimapa-radio-borde');
    const anillo = estilo.sources['minimapa-radio']?.data?.geometry?.coordinates?.[0];
    expect(anillo).toHaveLength(65);
    expect(anillo?.[0]).toEqual(anillo?.[64]);
    expect(estadoMock.marcadores).toHaveLength(2);
  });

  it('FR-011 FR-012: sin alTocar no es interactivo, tiene role="img" con etiqueta y no recibe foco', async () => {
    render(
      <I18nextProvider i18n={crearI18n('es')}>
        <MinimapaPMTiles
          centro={CENTRO}
          etiqueta="Mapa del punto Esquina del parque, a 140 m"
          config={REAL}
        />
      </I18nextProvider>,
    );
    await waitFor(() => expect(estadoMock.opciones).toHaveLength(1));
    expect(estadoMock.opciones[0]?.interactive).toBe(false);

    const img = screen.getByRole('img', { name: 'Mapa del punto Esquina del parque, a 140 m' });
    expect(img.classList.contains('minimapa')).toBe(true);
    expect(img.getAttribute('tabindex')).toBeNull();
    for (const el of img.querySelectorAll<HTMLElement>('[tabindex], summary, button, a')) {
      expect(el.getAttribute('tabindex')).toBe('-1');
    }
  });

  it('FR-010: si MapLibre lanza al crear el mapa (sin WebGL), llama a alFallar', async () => {
    estadoMock.lanzarAlCrear = true;
    const alFallar = vi.fn();
    render(
      <I18nextProvider i18n={crearI18n('es')}>
        <MinimapaPMTiles
          centro={CENTRO}
          etiqueta="Mapa del punto"
          alFallar={alFallar}
          config={{ modo: 'demo' }}
        />
      </I18nextProvider>,
    );
    await waitFor(() => expect(alFallar).toHaveBeenCalledTimes(1));
  });

  it('FR-014: con area, rumbo y alTocar es interactivo, dibuja minimapa-area y minimapa-rumbo y propaga el toque', async () => {
    const area: AreaGeoJson = {
      type: 'Polygon',
      coordinates: [
        [
          [-77.031, -12.101],
          [-77.029, -12.101],
          [-77.029, -12.099],
          [-77.031, -12.099],
          [-77.031, -12.101],
        ],
      ],
    };
    const alTocar = vi.fn();
    render(
      <I18nextProvider i18n={crearI18n('es')}>
        <MinimapaPMTiles
          centro={CENTRO}
          posicion={CENTRO}
          area={area}
          rumbo={90}
          alTocar={alTocar}
          etiqueta="Mapa de la propuesta"
          config={{ modo: 'demo' }}
        />
      </I18nextProvider>,
    );
    await waitFor(() => expect(estadoMock.opciones).toHaveLength(1));
    expect(estadoMock.opciones[0]?.interactive).toBe(true);
    const estilo = estadoMock.opciones[0]?.style as { layers: { id: string }[] };
    expect(estilo.layers.map((l) => l.id)).toEqual(
      expect.arrayContaining(['minimapa-area', 'minimapa-area-borde', 'minimapa-rumbo']),
    );
    estadoMock.clicks[0]?.({ lngLat: { lng: -77.028, lat: -12.1 } });
    expect(alTocar).toHaveBeenCalledWith({ lng: -77.028, lat: -12.1 });
  });
});

it('FR-004 FR-009: el trayecto se omite sin GPS o a más de 50 km', () => {
  const p = { lng: 0, lat: 0 };
  expect(trayecto(undefined, p).type).toBe('FeatureCollection');
  expect(trayecto({ lng: 1, lat: 0 }, p).type).toBe('FeatureCollection');
  expect(trayecto({ lng: 0.001, lat: 0 }, p)).toEqual({
    type: 'LineString',
    coordinates: [
      [0.001, 0],
      [0, 0],
    ],
  });
});
