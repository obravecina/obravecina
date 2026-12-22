// @vitest-environment happy-dom
import { desplazar } from '@obravecina/domain';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { crearI18n } from '../i18n/index.js';
import type { PropsMinimapa } from '../mapa/MinimapaPMTiles.js';

const POSICION = { lat: -12.0464, lng: -77.0428, precisionM: 5 };
const AREA = {
  type: 'Polygon',
  coordinates: [
    [
      [-77.0432, -12.046],
      [-77.0424, -12.046],
      [-77.0424, -12.045],
      [-77.0432, -12.045],
      [-77.0432, -12.046],
    ],
  ],
};

vi.mock('../privacidad/privacidad.js', () => ({
  avisoAceptado: () => Promise.resolve(true),
  aceptarAviso: () => Promise.resolve(),
}));

vi.mock('../difuminado/detectores.js', () => ({
  placasBajoMetaPublicado: () => Promise.resolve(false),
}));

vi.mock('../sensores/sensores.js', () => ({
  useSensores: () => ({
    posicion: POSICION,
    ubicacionDenegada: false,
    rumbo: undefined,
    inclinacion: undefined,
  }),
  pedirPermisoOrientacion: () => Promise.resolve('denegado' as const),
}));

const minimapaMock = vi.hoisted(() => ({
  fallar: false,
  props: undefined as PropsMinimapa | undefined,
}));

vi.mock('../mapa/MinimapaPMTiles.js', async () => {
  const React = await import('react');
  return {
    MinimapaPMTiles: (props: PropsMinimapa) => {
      minimapaMock.props = props;
      React.useEffect(() => {
        if (minimapaMock.fallar) props.alFallar?.();
      }, [props]);
      return (
        <div
          role="img"
          aria-label={props.etiqueta}
          data-testid={props['data-testid'] ?? 'minimapa-propuesta'}
        />
      );
    },
  };
});

import { Proponer } from './Proponer.js';

beforeEach(() => {
  minimapaMock.fallar = false;
  minimapaMock.props = undefined;
  vi.stubGlobal(
    'fetch',
    vi.fn(() =>
      Promise.resolve(
        new Response(
          JSON.stringify({
            aceptaPropuestas: true,
            enMaximo: false,
            area: AREA,
            parametros: { distanciaMaxM: 80, motivoMaxCaracteres: 140, esperaGpsS: 5 },
          }),
          { headers: { 'content-type': 'application/json' } },
        ),
      ),
    ),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function irAPasoRumbo() {
  render(
    <I18nextProvider i18n={crearI18n('es')}>
      <Proponer cui="1234567" />
    </I18nextProvider>,
  );
  const seguir = await screen.findByRole('button', { name: 'Seguir' });
  fireEvent.click(seguir);
  await screen.findByRole('heading', { name: 'Paso 2: rumbo y foto' });
}

describe('Proponer con MinimapaPMTiles — US3 (FR-014)', () => {
  it('FR-014: pasa el área y la posición al minimapa y alTocar redondea el rumbo en grados enteros igual que MapaPropuesta', async () => {
    await irAPasoRumbo();

    expect(minimapaMock.props?.area).toEqual(AREA);
    expect(minimapaMock.props?.posicion).toEqual({ lat: POSICION.lat, lng: POSICION.lng });
    expect(minimapaMock.props?.rumbo).toBeUndefined();

    // Tocar a 47.4° desde la posición → redondea a 47°.
    const destino = desplazar(POSICION, 47.4, 60);
    act(() => {
      minimapaMock.props?.alTocar?.(destino);
    });

    expect(await screen.findByText('Rumbo elegido: 47°')).toBeTruthy();
    expect(minimapaMock.props?.rumbo).toBe(47);

    // 359.7° redondea a 360 % 360 = 0°, como MapaPropuesta.
    const casiNorte = desplazar(POSICION, 359.7, 60);
    act(() => {
      minimapaMock.props?.alTocar?.(casiNorte);
    });
    expect(await screen.findByText('Rumbo elegido: 0°')).toBeTruthy();
  });

  it('FR-014: si MinimapaPMTiles invoca alFallar (sin WebGL), cae al SVG MapaPropuesta', async () => {
    minimapaMock.fallar = true;
    await irAPasoRumbo();

    const respaldo = await screen.findByTestId('mapa-propuesta');
    expect(respaldo.tagName.toLowerCase()).toBe('svg');
  });
});
