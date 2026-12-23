// @vitest-environment happy-dom
import { desplazar } from '@obravecina/domain';
import { act, cleanup, render, screen } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { crearI18n } from '../i18n/index.js';
import { COLOR_BORDE_RADIO_PUNTO } from '../mapa/estilo.js';
import type { PropsMinimapa } from '../mapa/MinimapaPMTiles.js';
import type { PuntoPublico } from './punto.js';

function luminancia(hex: string): number {
  const canal = (i: number) => {
    const c = parseInt(hex.slice(1 + 2 * i, 3 + 2 * i), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * canal(0) + 0.7152 * canal(1) + 0.0722 * canal(2);
}

function razon(a: string, b: string): number {
  const [x, y] = [luminancia(a), luminancia(b)].sort((p, q) => q - p) as [number, number];
  return (x + 0.05) / (y + 0.05);
}

const PUNTO: PuntoPublico = {
  codigo: 'K7MPQ001',
  nombrePublico: 'Esquina del parque',
  lat: -12.1,
  lng: -77.03,
  radioM: 25,
  rumboRef: 90,
  inclinacionRef: 0,
  estado: 'activo',
  siluetaUrl: null,
  obra: { nombre: 'Obra de demostración', estado: 'activa', cui: '1234567' },
  parametros: {
    esperaGpsS: 30,
    disparoManualTrasS: 20,
    toleranciaRumboGrados: 15,
    toleranciaInclinacionGrados: 10,
    envioPendienteMaxHoras: 24,
  },
};

const sensores = vi.hoisted(() => ({
  estado: {
    posicion: undefined as { lat: number; lng: number; precisionM: number } | undefined,
    ubicacionDenegada: false,
  },
}));
vi.mock('../sensores/sensores.js', () => ({ useSensores: () => sensores.estado }));

const cargaPunto = vi.hoisted(() => ({
  valor: { estado: 'cargando' } as { estado: 'cargando' } | { estado: 'ok'; punto: PuntoPublico },
}));
vi.mock('../simulacion/demostracion.js', () => ({ useEsDemostracion: () => false }));
vi.mock('./punto.js', () => ({ usePunto: () => cargaPunto.valor }));

const minimapaMock = vi.hoisted(() => ({
  fallarAlMontar: false,
  ultimasProps: undefined as PropsMinimapa | undefined,
}));
vi.mock('../mapa/MinimapaPMTiles.js', async () => {
  const React = await import('react');
  return {
    MinimapaPMTiles: (props: PropsMinimapa) => {
      minimapaMock.ultimasProps = props;
      React.useEffect(() => {
        if (minimapaMock.fallarAlMontar) props.alFallar?.();
      }, [props]);
      return <div role="img" aria-label={props.etiqueta} data-testid="minimapa-simulado" />;
    },
  };
});

import { PantallaPunto } from './PantallaPunto.js';

function hacia(direccionGrados: number, metros: number, precisionM = 5) {
  const c = desplazar(PUNTO, direccionGrados, metros);
  return { lat: c.lat, lng: c.lng, precisionM };
}

function ver(idioma: 'es' | 'en' = 'es') {
  const i18n = crearI18n(idioma);
  return {
    i18n,
    ...render(
      <I18nextProvider i18n={i18n}>
        <PantallaPunto codigo={PUNTO.codigo} paso="llegada" />
      </I18nextProvider>,
    ),
  };
}

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 500 })));
  cargaPunto.valor = { estado: 'ok', punto: PUNTO };
  minimapaMock.fallarAlMontar = false;
  minimapaMock.ultimasProps = undefined;
  sensores.estado = { posicion: undefined, ubicacionDenegada: false };
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('Llegada con minimapa — US1 (FR-004, FR-005, FR-006, FR-008, FR-013)', () => {
  it('FR-004 FR-005 FR-008: a 140 m muestra minimapa, distancia legible, rumbo cardinal sin grados, «Lejos del punto» y enlace «Ver en el mapa»', () => {
    // Al suroeste (225°) del punto → hay que caminar hacia el noreste.
    sensores.estado = { posicion: hacia(225, 140), ubicacionDenegada: false };
    ver('es');

    expect(screen.getByText('Estás a 140 m. Camina hacia el noreste.')).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/°/);
    expect(screen.getByRole('status').textContent).toContain('Lejos del punto');
    expect(
      (screen.getByRole('button', { name: 'Abrir la cámara' }) as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(screen.getByRole('link', { name: 'Ver en el mapa' }).getAttribute('href')).toBe(
      '/mapa?punto=K7MPQ001',
    );
    expect(minimapaMock.ultimasProps?.punto).toEqual({
      lat: PUNTO.lat,
      lng: PUNTO.lng,
      radioM: PUNTO.radioM,
    });
    expect(minimapaMock.ultimasProps?.posicion).toBeDefined();
  });

  it('FR-004: desde 1000 m muestra kilómetros con un decimal', () => {
    sensores.estado = { posicion: hacia(180, 1500), ubicacionDenegada: false };
    ver('es');
    expect(screen.getByText(/1[.,]5 km\. Camina hacia el norte\./)).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/°/);
  });

  it('FR-005 FR-006: pasa de «Acercándote» a «Listo para capturar» con icono propio por estado y role="status" solo muta al cambiar el estado', async () => {
    sensores.estado = { posicion: hacia(180, 80), ubicacionDenegada: false };
    const { rerender, i18n } = ver('es');

    const estadoEl = screen.getByRole('status');
    expect(estadoEl.textContent).toContain('Acercándote');
    expect(estadoEl.querySelector('[data-icono="acercandose"]')).toBeTruthy();
    expect(
      (screen.getByRole('button', { name: 'Abrir la cámara' }) as HTMLButtonElement).disabled,
    ).toBe(true);

    let mutaciones = 0;
    const obs = new MutationObserver((registros) => {
      mutaciones += registros.length;
    });
    obs.observe(estadoEl, { childList: true, characterData: true, subtree: true });

    // Se mueve de 80 m a 60 m (sigue en «Acercándote»): role="status" no vuelve a anunciarse.
    sensores.estado = { posicion: hacia(180, 60), ubicacionDenegada: false };
    act(() => {
      rerender(
        <I18nextProvider i18n={i18n}>
          <PantallaPunto codigo={PUNTO.codigo} paso="llegada" />
        </I18nextProvider>,
      );
    });
    await Promise.resolve();
    expect(mutaciones).toBe(0);

    // Entra al radio (10 m): cambia a «Listo para capturar» y habilita la cámara.
    sensores.estado = { posicion: hacia(180, 10), ubicacionDenegada: false };
    act(() => {
      rerender(
        <I18nextProvider i18n={i18n}>
          <PantallaPunto codigo={PUNTO.codigo} paso="llegada" />
        </I18nextProvider>,
      );
    });
    await Promise.resolve();
    obs.disconnect();

    expect(mutaciones).toBeGreaterThan(0);
    expect(screen.getByRole('status').textContent).toContain('Listo para capturar');
    expect(screen.getByRole('status').querySelector('[data-icono="listo"]')).toBeTruthy();
    expect(
      (screen.getByRole('button', { name: 'Abrir la cámara' }) as HTMLButtonElement).disabled,
    ).toBe(false);
  });

  it('FR-013: en inglés muestra textos completos del catálogo sin grados', () => {
    sensores.estado = { posicion: hacia(225, 80), ubicacionDenegada: false };
    ver('en');

    expect(screen.getByText('You are 80 m away. Walk north-east.')).toBeTruthy();
    expect(screen.getByRole('status').textContent).toContain('Getting closer');
    expect(screen.getByRole('link', { name: 'Show on the map' }).getAttribute('href')).toBe(
      '/mapa?punto=K7MPQ001',
    );
    expect(screen.getByRole('button', { name: 'Open the camera' })).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/°/);
  });

  it('CHK012: el borde del círculo del radio mantiene contraste ≥ 3:1 sobre el fondo del mapa', () => {
    expect(razon(COLOR_BORDE_RADIO_PUNTO, '#eef0e8')).toBeGreaterThanOrEqual(3);
    expect(razon(COLOR_BORDE_RADIO_PUNTO, '#c5d7c8')).toBeGreaterThanOrEqual(3);
  });
});

describe('Llegada lejos, sin GPS o sin WebGL — US2 (FR-009, FR-010, FR-013, SC-002)', () => {
  it('FR-009 SC-002: más allá de UMBRAL_LEJOS_M (1000 km) no muestra cifras ni rumbo y centra el minimapa en el punto', () => {
    sensores.estado = { posicion: hacia(0, 1_000_000), ubicacionDenegada: false };
    ver('es');

    expect(
      screen.getByText('Estás lejos de este punto, así que no mostramos la distancia.'),
    ).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/\d+\s*(m|km)\b/);
    expect(document.body.textContent).not.toMatch(/Camina hacia/);
    expect(minimapaMock.ultimasProps?.posicion).toBeUndefined();
    expect(minimapaMock.ultimasProps?.centro).toEqual({ lat: PUNTO.lat, lng: PUNTO.lng });
    expect(minimapaMock.ultimasProps?.etiqueta).toBe('Mapa del punto Esquina del parque');
    expect(
      (screen.getByRole('button', { name: 'Abrir la cámara' }) as HTMLButtonElement).disabled,
    ).toBe(true);
  });

  it('FR-009 FR-013: con permiso denegado muestra el aviso discreto en es y en, sin distancias, y centra en el punto', () => {
    sensores.estado = { posicion: undefined, ubicacionDenegada: true };
    ver('es');
    expect(screen.getByText(/No tenemos tu ubicación/)).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/\d+\s*(m|km)\b/);
    expect(minimapaMock.ultimasProps?.posicion).toBeUndefined();
    expect(
      (screen.getByRole('button', { name: 'Abrir la cámara' }) as HTMLButtonElement).disabled,
    ).toBe(true);

    cleanup();
    ver('en');
    expect(screen.getByText(/We do not have your location/)).toBeTruthy();
    expect(
      (screen.getByRole('button', { name: 'Open the camera' }) as HTMLButtonElement).disabled,
    ).toBe(true);
  });

  it('FR-009: mientras busca la ubicación inicial muestra «Buscando tu ubicación…» y el minimapa centrado en el punto', () => {
    sensores.estado = { posicion: undefined, ubicacionDenegada: false };
    ver('es');
    expect(screen.getByRole('status').textContent).toBe('Buscando tu ubicación…');
    expect(minimapaMock.ultimasProps?.posicion).toBeUndefined();
    expect(
      (screen.getByRole('button', { name: 'Abrir la cámara' }) as HTMLButtonElement).disabled,
    ).toBe(true);
  });

  it('FR-010: si el minimapa falla (sin WebGL), muestra el respaldo en texto y conserva distancia, indicador y botón', () => {
    minimapaMock.fallarAlMontar = true;
    sensores.estado = { posicion: hacia(180, 10), ubicacionDenegada: false };
    ver('es');

    expect(screen.queryByTestId('minimapa-simulado')).toBeNull();
    expect(screen.getByText('Vista de mapa no disponible en este dispositivo.')).toBeTruthy();
    expect(screen.getByText(/Estás a 10 m/)).toBeTruthy();
    expect(screen.getByRole('status').textContent).toContain('Listo para capturar');
    expect(
      (screen.getByRole('button', { name: 'Abrir la cámara' }) as HTMLButtonElement).disabled,
    ).toBe(false);
  });

  it('CHK003: si el punto está inactivo no monta el minimapa', () => {
    cargaPunto.valor = { estado: 'ok', punto: { ...PUNTO, estado: 'inactivo' } };
    ver('es');
    expect(screen.getByText('Este punto ya no recibe fotos.')).toBeTruthy();
    expect(screen.queryByTestId('minimapa-simulado')).toBeNull();
  });
});

it.each(['polígono', 'sin CUI', 'sin área', 'error'])(
  'FR-010 SC-002 llegada con %s',
  async (caso) => {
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
    if (caso === 'sin CUI')
      cargaPunto.valor = {
        estado: 'ok',
        punto: { ...PUNTO, obra: { nombre: PUNTO.obra.nombre, estado: 'activa' } },
      };
    const pedir = vi
      .fn()
      .mockResolvedValue(
        caso === 'error'
          ? new Response(null, { status: 500 })
          : Response.json({ cui: '1234567', area: caso === 'sin área' ? null : area }),
      );
    vi.stubGlobal('fetch', pedir);
    await act(async () => {
      ver();
    });
    expect(screen.getByTestId('minimapa-simulado')).toBeTruthy();
    expect(pedir).toHaveBeenCalledTimes(caso === 'sin CUI' ? 0 : 1);
    expect(minimapaMock.ultimasProps?.area).toEqual(caso === 'polígono' ? area : undefined);
  },
);
