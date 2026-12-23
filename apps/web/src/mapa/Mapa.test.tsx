// @vitest-environment happy-dom
/** FR-001 (011): `/mapa` en dos pasos, avisos de ubicación y mapa real con copia sin conexión. */
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { crearI18n } from '../i18n/index.js';
import type { PuntoPublico } from '../punto/punto.js';
import type { AlmacenMapa, MetadatosMapa } from './sin-conexion/almacen.js';
import type { ConfigMapa } from './zona.js';

const actualizar = vi.fn();
const area = {
  type: 'Polygon',
  coordinates: [
    [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 0],
    ],
  ],
};
const historial: string[] = [];
const estilos: unknown[] = [];
const opcionesMapa: Record<string, unknown>[] = [];
const marcadores: HTMLButtonElement[] = [];
const fitBoundsMock = vi.fn();
const zoomInMock = vi.fn();
const zoomOutMock = vi.fn();

vi.mock('maplibre-gl', () => {
  class Map {
    constructor(opciones: Record<string, unknown>) {
      historial.push('mapa:crear');
      estilos.push(opciones.style);
      opcionesMapa.push(opciones);
    }
    on(evento: string, accion: () => void) {
      historial.push(evento);
      if (evento === 'load') accion();
    }
    addSource(id: string) {
      historial.push(id);
    }
    addLayer(capa: { id: string }) {
      historial.push(capa.id);
    }
    getSource() {
      return { setData: actualizar };
    }

    remove() {
      historial.push('mapa:quitar');
    }
    getBounds() {
      return { getWest: () => 0, getSouth: () => 0, getEast: () => 1, getNorth: () => 1 };
    }
    getCenter() {
      return { lng: 0, lat: 0 };
    }
    getZoom() {
      return 13;
    }
    fitBounds = fitBoundsMock;
    zoomIn = zoomInMock;
    zoomOut = zoomOutMock;
    easeTo = vi.fn();
  }
  class Marker {
    constructor(private readonly o: { element: HTMLButtonElement }) {}
    setLngLat() {
      return this;
    }
    addTo() {
      historial.push('marcador');
      document.body.append(this.o.element);
      marcadores.push(this.o.element);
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
  return { Map, Marker, LngLatBounds };
});

const protocoloFalso = {};
vi.mock('./protocolo.js', () => ({
  protocoloPmtiles: () => protocoloFalso,
  centroDelArchivo: () => Promise.resolve(undefined),
}));

vi.mock('./sin-conexion/copia.js', () => ({
  usarCopiaLocal: (_p: unknown, url: string) => historial.push(`copia:usar:${url}`),
  quitarCopiaLocal: (_p: unknown, url: string) => historial.push(`copia:quitar:${url}`),
}));

let guardadoInicial: { blob: Blob; meta: MetadatosMapa } | undefined;
const almacenFalso = (): AlmacenMapa => ({
  tipo: 'indexeddb',
  listar: async () => [],
  leer: () => Promise.resolve(guardadoInicial),
  abrirEscritor: () => Promise.reject(new Error('no se usa')),
  borrar: () => {
    historial.push('almacen:borrar');
    guardadoInicial = undefined;
    return Promise.resolve();
  },
});
vi.mock('./sin-conexion/almacen.js', () => ({
  crearAlmacen: () => Promise.resolve(almacenFalso()),
}));

const sensores = vi.hoisted(() => ({
  estado: { posicion: undefined, ubicacionDenegada: false } as {
    posicion: { lat: number; lng: number; precisionM: number } | undefined;
    ubicacionDenegada: boolean;
  },
}));
vi.mock('../sensores/sensores.js', () => ({ useSensores: () => sensores.estado }));

import { Mapa } from './Mapa.js';

const punto = (extra: Partial<PuntoPublico> & { cui?: string } = {}): PuntoPublico => {
  const { cui, ...resto } = extra;
  return {
    codigo: 'K7MPQ001',
    nombrePublico: 'Esquina del parque',
    lat: -12.1,
    lng: -77.03,
    radioM: 25,
    rumboRef: 90,
    inclinacionRef: 0,
    estado: 'activo',
    siluetaUrl: null,
    obra: { nombre: 'Obra de demostración', estado: 'activa', ...(cui ? { cui } : {}) },
    parametros: {
      esperaGpsS: 30,
      disparoManualTrasS: 20,
      toleranciaRumboGrados: 15,
      toleranciaInclinacionGrados: 10,
      envioPendienteMaxHoras: 24,
    },
    ...resto,
  };
};

let puntos: PuntoPublico[] = [];
const DEMO: ConfigMapa = { modo: 'demo' };
const REAL: ConfigMapa = {
  modo: 'real',
  pmtilesUrl: '/mapas/zona.pmtiles',
  glyphsUrl: '/mapas/fuentes/{fontstack}/{range}.pbf',
};

function ver(config: ConfigMapa = DEMO) {
  return render(
    <I18nextProvider i18n={crearI18n('es')}>
      <Mapa config={config} />
    </I18nextProvider>,
  );
}

beforeEach(() => {
  puntos = [punto({ cui: '1234567' })];
  guardadoInicial = undefined;
  sensores.estado = { posicion: undefined, ubicacionDenegada: false };
  actualizar.mockClear();
  historial.length = 0;
  estilos.length = 0;
  opcionesMapa.length = 0;
  marcadores.length = 0;
  fitBoundsMock.mockClear();
  zoomInMock.mockClear();
  zoomOutMock.mockClear();
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) =>
      Promise.resolve(
        String(url).includes('/api/v1/mapa/puntos')
          ? new Response(JSON.stringify(puntos), {
              headers: { 'content-type': 'application/json' },
            })
          : Response.json({ area, cui: '1234567' }),
      ),
    ),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});

const marcador = () => screen.findByRole('button', { name: 'Ver el punto Esquina del parque' });

describe('FR-001: elegir y luego ir', () => {
  it('tocar el marcador abre la tarjeta y no navega', async () => {
    ver();
    fireEvent.click(await marcador());
    const tarjeta = await screen.findByRole('region', { name: 'Esquina del parque' });
    expect(window.location.pathname).toBe('/');
    expect(within(tarjeta).getByText('Obra: Obra de demostración')).toBeTruthy();
    expect(within(tarjeta).getByRole('link', { name: 'Ir al punto' }).getAttribute('href')).toBe(
      '/p/K7MPQ001/llegada',
    );
    expect(within(tarjeta).getByRole('link', { name: 'Ver la obra' }).getAttribute('href')).toBe(
      '/obras/1234567',
    );
    expect(
      within(tarjeta)
        .getByRole('link', { name: 'Proponer un punto en esta obra' })
        .getAttribute('href'),
    ).toBe('/obras/1234567/proponer');
    expect((await marcador()).getAttribute('aria-pressed')).toBe('true');
    expect((await marcador()).getAttribute('aria-current')).toBe('true');
  });

  it('sin CUI la tarjeta solo ofrece ir al punto', async () => {
    puntos = [punto()];
    ver();
    fireEvent.click(await marcador());
    const tarjeta = await screen.findByRole('region', { name: 'Esquina del parque' });
    expect(
      within(tarjeta)
        .getAllByRole('link')
        .map((a) => a.textContent),
    ).toEqual(['Ir al punto']);
  });

  it('Escape cierra la tarjeta y devuelve el foco al marcador', async () => {
    ver();
    const boton = await marcador();
    fireEvent.click(boton);
    const tarjeta = await screen.findByRole('region', { name: 'Esquina del parque' });
    fireEvent.keyDown(tarjeta, { key: 'Escape' });
    expect(screen.queryByRole('region', { name: 'Esquina del parque' })).toBeNull();
    expect(document.activeElement).toBe(boton);
    expect(boton.getAttribute('aria-pressed')).toBe('false');
  });

  it('FR-001 FR-002 SC-001 mantiene Por obra al llegar el GPS', async () => {
    const v = ver();
    const por = await screen.findByRole('button', { name: 'Por obra', pressed: true });
    expect(screen.getByRole('button', { name: 'Cercanos' }).getAttribute('aria-disabled')).toBe(
      'true',
    );
    fireEvent.click(por);
    sensores.estado = {
      posicion: { lat: -12.1, lng: -77.03, precisionM: 5 },
      ubicacionDenegada: false,
    };
    v.rerender(
      <I18nextProvider i18n={crearI18n('es')}>
        <Mapa config={DEMO} />
      </I18nextProvider>,
    );
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Cercanos' }).getAttribute('aria-disabled')).toBe(
        'false',
      ),
    );
    expect(por.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getAllByRole('link', { name: 'Proponer un punto' })).toHaveLength(1);
  });
  it('FR-005 el botón «Ver en el mapa» de la lista selecciona y marca la fila con aria-current', async () => {
    ver();
    fireEvent.click(await screen.findByRole('button', { name: 'Ver en el mapa' }));
    const fila = screen.getByRole('link', { name: 'Esquina del parque' }).closest('li');
    expect(fila?.getAttribute('aria-current')).toBe('true');
    expect((await marcador()).getAttribute('aria-pressed')).toBe('true');
  });

  it('un clic en el área de la fila selecciona, pero el enlace conserva su navegación', async () => {
    ver();
    const enlace = await screen.findByRole('link', { name: 'Esquina del parque' });
    const fila = enlace.closest('li') as HTMLElement;
    fireEvent.click(fila);
    expect(screen.getAllByRole('region', { name: 'Esquina del parque' })).toHaveLength(1);
    expect(fila.getAttribute('aria-current')).toBe('true');

    cleanup();
    ver();
    const otro = await screen.findByRole('link', { name: 'Esquina del parque' });
    fireEvent.click(otro);
    expect(window.location.pathname).toBe('/p/K7MPQ001/llegada');
    expect(otro.closest('li')?.getAttribute('aria-current')).toBeNull();
  });

  it('la silueta es discreta (alt vacío, lazy) y se oculta si falla', async () => {
    puntos = [punto({ siluetaUrl: '/s/K7MPQ001-silueta.webp' })];
    ver();
    fireEvent.click(await marcador());
    const tarjeta = await screen.findByRole('region', { name: 'Esquina del parque' });
    const img = tarjeta.querySelector('img') as HTMLImageElement;
    expect(img.getAttribute('alt')).toBe('');
    expect(img.getAttribute('loading')).toBe('lazy');
    fireEvent.error(img);
    expect(tarjeta.querySelector('img')).toBeNull();
  });

  it('sin siluetaUrl no hay imagen', async () => {
    ver();
    fireEvent.click(await marcador());
    const tarjeta = await screen.findByRole('region', { name: 'Esquina del parque' });
    expect(tarjeta.querySelector('img')).toBeNull();
  });
});

describe('avisos de ubicación y distancia', () => {
  const abrir = async () => {
    fireEvent.click(await marcador());
    return screen.findByRole('region', { name: 'Esquina del parque' });
  };

  it('FR-002 con la persona cerca: metros y punto cardinal, nunca grados crudos', async () => {
    sensores.estado = {
      posicion: { lat: -12.1, lng: -77.0305, precisionM: 5 },
      ubicacionDenegada: false,
    };
    ver();
    const tarjeta = await abrir();
    expect(screen.getByRole('button', { name: 'Cercanos', pressed: true })).toBeTruthy();
    expect(tarjeta.textContent).toMatch(/Estás a \d+ m\. Camina hacia el este\./);
    expect(tarjeta.textContent).not.toMatch(/°/);
  });

  it('permiso de ubicación denegado: aviso discreto y ninguna distancia', async () => {
    sensores.estado = { posicion: undefined, ubicacionDenegada: true };
    ver();
    const tarjeta = await abrir();
    expect(screen.getByText(/No usamos tu ubicación/)).toBeTruthy();
    expect(tarjeta.textContent).not.toMatch(/Estás a/);
  });

  it('lejos de la zona (Madrid): aviso y nada de «6194 km» ni de otra distancia', async () => {
    sensores.estado = {
      posicion: { lat: 40.4, lng: -3.7, precisionM: 5 },
      ubicacionDenegada: false,
    };
    ver();
    const tarjeta = await abrir();
    expect(screen.getByText(/Estás lejos de esta zona/)).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/Estás a \d/);
    expect(tarjeta.textContent).not.toMatch(/km/);
  });
});

describe('modo de demostración y mapa real', () => {
  it('sin configuración: estilo de demostración, atribución apagada y sin control sin conexión', async () => {
    ver(DEMO);
    await marcador();
    await waitFor(() => expect(estilos).toHaveLength(1));
    expect(Object.keys((estilos[0] as { sources: object }).sources)).toEqual(['demo', 'contexto']);
    expect(opcionesMapa[0]?.attributionControl).toBe(false);
    expect(screen.queryByText('Guardar mapa para usar sin conexión')).toBeNull();
  });

  it('FR-008 mapa real: solo la fuente OSM, glyphs locales, atribución © OpenStreetMap contributors', async () => {
    ver(REAL);
    await screen.findByRole('button', { name: 'Guardar mapa para usar sin conexión' });
    await waitFor(() => expect(estilos).toHaveLength(1));
    const estilo = estilos[0] as { sources: Record<string, unknown>; glyphs?: string };
    expect(Object.keys(estilo.sources)).toEqual(['osm']);
    expect(estilo.glyphs).toBe('/mapas/fuentes/{fontstack}/{range}.pbf');
    expect(opcionesMapa[0]?.attributionControl).toBe(false);
    expect(screen.getByText('© OpenStreetMap')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Créditos del mapa', expanded: false }));
    expect(screen.getByRole('link', { name: 'Licencia ODbL' })).toBeTruthy();
  });

  it('con copia guardada: se usa antes de crear el mapa y se ofrece borrarla', async () => {
    guardadoInicial = {
      blob: new Blob([new Uint8Array(4)]),
      meta: { url: '/mapas/zona.pmtiles', tam: 4, guardadoEn: 1 },
    };
    ver(REAL);
    await screen.findByText('Disponible sin conexión');
    expect(historial.indexOf('copia:usar:/mapas/zona.pmtiles')).toBeGreaterThanOrEqual(0);
    expect(historial.indexOf('copia:usar:/mapas/zona.pmtiles')).toBeLessThan(
      historial.indexOf('mapa:crear'),
    );
  });

  it('FR-005 FR-006 FR-007 SC-001 SC-004 capas no interactivas al borrar la copia restaura la lectura remota en el Protocol antes de recargar el mapa', async () => {
    guardadoInicial = {
      blob: new Blob([new Uint8Array(4)]),
      meta: { url: '/mapas/zona.pmtiles', tam: 4, guardadoEn: 1 },
    };
    ver(REAL);
    await waitFor(() => expect(historial).toContain('marcador'));
    fireEvent.click(await screen.findByRole('button', { name: 'Borrar el mapa guardado' }));
    await waitFor(() => expect(historial.filter((h) => h === 'mapa:crear')).toHaveLength(2));

    await waitFor(() =>
      expect(actualizar).toHaveBeenLastCalledWith(
        expect.objectContaining({ features: [expect.objectContaining({ geometry: area })] }),
      ),
    );
    const orden = ['load', 'obras-areas', 'obras-area', 'obras-area-borde', 'marcador'];
    for (const inicio of [historial.indexOf('mapa:crear'), historial.lastIndexOf('mapa:crear')]) {
      expect(
        historial
          .slice(inicio)
          .filter((h) => orden.includes(h))
          .slice(0, 5),
      ).toEqual(orden);
    }
    expect(historial).not.toContain('click');
    const quitar = historial.indexOf('copia:quitar:/mapas/zona.pmtiles');
    const segundoMapa = historial.lastIndexOf('mapa:crear');
    expect(historial.indexOf('almacen:borrar')).toBeGreaterThanOrEqual(0);
    expect(quitar).toBeGreaterThan(historial.indexOf('almacen:borrar'));
    expect(quitar).toBeLessThan(segundoMapa);
    expect(
      await screen.findByRole('button', { name: 'Guardar mapa para usar sin conexión' }),
    ).toBeTruthy();
  });
});

describe('FR-008: enlace /mapa?punto=<codigo>', () => {
  it('FR-008: lee ?punto=, pide el punto, centra el mapa en él y abre su tarjeta', async () => {
    const objetivo = punto({
      codigo: 'DESTINO1',
      nombrePublico: 'Puente peatonal',
      lat: -12.05,
      lng: -77.04,
      cui: '7654321',
    });
    puntos = [punto({ cui: '1234567' }), objetivo];
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        const ruta = String(url);
        if (ruta.includes('/api/v1/puntos/DESTINO1')) {
          return Promise.resolve(
            new Response(JSON.stringify(objetivo), {
              headers: { 'content-type': 'application/json' },
            }),
          );
        }
        if (ruta.includes('/api/v1/mapa/puntos')) {
          return Promise.resolve(
            new Response(JSON.stringify(puntos), {
              headers: { 'content-type': 'application/json' },
            }),
          );
        }
        return Promise.resolve(new Response(null, { status: 404 }));
      }),
    );
    window.history.replaceState(null, '', '/mapa?punto=DESTINO1');

    ver(DEMO);
    const tarjeta = await screen.findByRole('region', { name: 'Puente peatonal' });
    expect(within(tarjeta).getByRole('link', { name: 'Ir al punto' }).getAttribute('href')).toBe(
      '/p/DESTINO1/llegada',
    );
    const botonMarcador = await screen.findByRole('button', {
      name: 'Ver el punto Puente peatonal',
    });
    expect(botonMarcador.getAttribute('aria-pressed')).toBe('true');
    expect(botonMarcador.getAttribute('aria-current')).toBe('true');
  });

  it('FR-008: ignora un código ?punto= inexistente y carga la zona normal', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        const ruta = String(url);
        if (ruta.includes('/api/v1/puntos/INVALIDO')) {
          return Promise.resolve(new Response(null, { status: 404 }));
        }
        if (ruta.includes('/api/v1/mapa/puntos')) {
          return Promise.resolve(
            new Response(JSON.stringify(puntos), {
              headers: { 'content-type': 'application/json' },
            }),
          );
        }
        return Promise.resolve(new Response(null, { status: 404 }));
      }),
    );
    window.history.replaceState(null, '', '/mapa?punto=INVALIDO');

    ver(DEMO);
    expect(await marcador()).toBeTruthy();
    expect(screen.queryByRole('region')).toBeNull();
  });
});

describe('FR-003 FR-004 FR-006 FR-007 FR-008 FR-009 FR-014: controles flotantes, búsqueda y zonas', () => {
  it('FR-003 FR-004 FR-006 FR-007 FR-008 FR-009: encuadre con margen, zoom, leyenda, pines y búsqueda sin tildes', async () => {
    puntos = [
      punto({
        codigo: 'A1',
        nombrePublico: 'Álamo norte',
        siluetaUrl: '/s/a1.svg',
        cui: '1234567',
      }),
      punto({ codigo: 'B2', nombrePublico: 'Portal sur', cui: '7654321' }),
    ];
    ver(REAL);
    const pinConSilueta = await screen.findByRole('button', { name: 'Ver el punto Álamo norte' });
    const pinPrimera = await screen.findByRole('button', { name: 'Ver el punto Portal sur' });
    expect(pinConSilueta.classList.contains('mapa-referencia')).toBe(true);
    expect(pinConSilueta.getAttribute('aria-description')).toBe('Con silueta');
    expect(pinPrimera.classList.contains('mapa-referencia')).toBe(false);
    expect(pinPrimera.getAttribute('aria-description')).toBe('Primera foto');
    expect(fitBoundsMock).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        padding: { top: 80, right: 84, bottom: 76, left: 64 },
        maxZoom: 16,
        duration: 0,
      }),
    );

    const guardar = await screen.findByRole('button', {
      name: 'Guardar mapa para usar sin conexión',
    });
    expect(guardar.textContent).toContain('↓');
    expect(screen.getByText('· Datos públicos')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Acercar mapa' }));
    expect(zoomInMock).toHaveBeenCalledWith({ duration: 0 });
    fireEvent.click(screen.getByRole('button', { name: 'Alejar mapa' }));
    expect(zoomOutMock).toHaveBeenCalledWith({ duration: 0 });

    const buscador = screen.getByRole('searchbox', {
      name: 'Buscar municipalidad, CUI, obra o punto',
    });
    fireEvent.change(buscador, { target: { value: 'alamo 1234567' } });
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Ver el punto Portal sur' })).toBeNull(),
    );
    expect(screen.getByRole('button', { name: 'Ver el punto Álamo norte' })).toBeTruthy();

    fireEvent.change(buscador, { target: { value: 'inexistente' } });
    expect(
      await screen.findByText('Sin coincidencias. Prueba con otro nombre o código.'),
    ).toBeTruthy();
  });

  it('FR-003 FR-009 FR-014: selector de municipalidad con 2 zonas y botón Usar mi ubicación', async () => {
    const zonas = [
      {
        municipalidadId: 'muni-a',
        nombre: 'Río Alto',
        pmtilesUrl: '/mapas/rio-alto.pmtiles',
        bbox: [-77.1, -12.2, -77.0, -12.0],
        bytes: 2_000_000,
        version: 1,
      },
      {
        municipalidadId: 'muni-b',
        nombre: 'Valle Sur',
        pmtilesUrl: '/mapas/valle-sur.pmtiles',
        bbox: [-76.9, -12.3, -76.8, -12.1],
        bytes: 3_000_000,
        version: 1,
      },
    ];
    puntos = [
      punto({
        codigo: 'PA',
        nombrePublico: 'Mirador norte',
        municipalidadId: 'muni-a',
        lat: -12.1,
        lng: -77.03,
      }),
      punto({
        codigo: 'PB',
        nombrePublico: 'Plaza central',
        municipalidadId: 'muni-b',
        lat: -12.2,
        lng: -76.85,
      }),
    ];
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        const ruta = String(url);
        if (ruta.includes('/api/v1/mapa/zonas')) return Promise.resolve(Response.json(zonas));
        if (ruta.includes('/api/v1/mapa/puntos')) return Promise.resolve(Response.json(puntos));
        return Promise.resolve(new Response(null, { status: 404 }));
      }),
    );
    vi.stubGlobal('navigator', {
      ...window.navigator,
      onLine: true,
      geolocation: {
        getCurrentPosition: (
          ok: (pos: { coords: { latitude: number; longitude: number } }) => void,
        ) => ok({ coords: { latitude: -12.1002, longitude: -77.03 } }),
      },
    });

    render(
      <I18nextProvider i18n={crearI18n('es')}>
        <Mapa />
      </I18nextProvider>,
    );

    const selector = await screen.findByRole('combobox', { name: /Elige tu municipalidad/ });
    expect(within(selector).getAllByRole('option')).toHaveLength(3);
    await screen.findByRole('button', { name: 'Ver el punto Mirador norte' });

    fireEvent.click(screen.getByRole('button', { name: 'Usar mi ubicación' }));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Cercanos', pressed: true })).toBeTruthy(),
    );
    expect(await screen.findByRole('region', { name: 'Mirador norte' })).toBeTruthy();

    fireEvent.change(selector, { target: { value: 'muni-b' } });
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Ver el punto Mirador norte' })).toBeNull(),
    );
    expect(await screen.findByRole('button', { name: 'Ver el punto Plaza central' })).toBeTruthy();
  });
});
