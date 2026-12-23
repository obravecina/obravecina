// @vitest-environment happy-dom
import { render, screen, cleanup, waitFor, act } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { afterEach, expect, it, vi } from 'vitest';
import { crearI18n } from '../i18n/index.js';
import { es } from '../i18n/es.js';
import { PantallaPunto } from './PantallaPunto.js';
vi.mock('../mapa/MinimapaPMTiles.js', () => ({ MinimapaPMTiles: () => null }));
vi.mock('../sensores/sensores.js', () => ({
  useSensores: () => ({ posicion: { lat: 1, lng: 1, precisionM: 5 } }),
}));
vi.mock('./punto.js', () => ({
  usePunto: () => ({
    estado: 'ok',
    punto: {
      codigo: 'demo',
      nombrePublico: 'Demo',
      estado: 'activo',
      lat: 0,
      lng: 0,
      radioM: 25,
      parametros: { esperaGpsS: 30 },
      obra: { cui: '1234567', nombre: 'Demo' },
    },
  }),
}));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
function montar(paso: string | undefined, demostracion: boolean) {
  const pedir = vi.fn(async () => Response.json({ obra: { demostracion } }));
  vi.stubGlobal('fetch', pedir);
  render(
    <I18nextProvider i18n={crearI18n('es')}>
      <PantallaPunto codigo="demo" paso={paso} />
    </I18nextProvider>,
  );
  return pedir;
}
it.each([true, false])(
  'FR-001 FR-002 FR-010 SC-002 ficha y llegada lejos del radio con marca %s',
  async (marca) => {
    for (const paso of [undefined, 'llegada']) {
      const pedir = montar(paso, marca);
      await waitFor(() => expect(pedir).toHaveBeenCalled());
      await act(async () => {});
      expect(Boolean(screen.queryByText(es.simulacion.boton))).toBe(marca);
      if (paso)
        expect(
          screen.getByRole('button', { name: es.llegada.abrirCamara }).hasAttribute('disabled'),
        ).toBe(true);
      cleanup();
    }
  },
);
it('FR-003 SC-002 la ruta directa sin marca nunca abre la cámara', async () => {
  const abrir = vi.fn();
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: abrir } });
  montar('simulacion', false);
  await screen.findByText(es.simulacion.noDisponible);
  expect(screen.getByText(es.simulacion.volver).getAttribute('href')).toBe('/p/demo');
  expect(abrir).not.toHaveBeenCalled();
});
