// @vitest-environment happy-dom
import { cleanup, render, screen, fireEvent, within } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { vi, expect, it, afterEach } from 'vitest';
import { crearI18n } from '../i18n/index.js';
import { ControlSinConexion } from './ControlSinConexion.js';
import { descargarMapa } from './sin-conexion/descarga.js';
vi.mock('./sin-conexion/descarga.js', () => ({
  sondearRemoto: async () => ({ tam: 2000000 }),
  remotoCambio: async () => true,
  descargarMapa: vi.fn(),
}));
afterEach(cleanup);
function barra(copia = false, idioma: 'es' | 'en' = 'es', versionNueva = false) {
  const meta = { url: '/demo', tam: 2000000, guardadoEn: 0 };
  render(
    <I18nextProvider i18n={crearI18n(idioma)}>
      <ControlSinConexion
        url={meta.url}
        versionNueva={versionNueva}
        almacen={{
          tipo: 'indexeddb',
          listar: async () => [],
          leer: vi.fn(),
          abrirEscritor: vi.fn(),
          borrar: vi.fn(),
        }}
        guardado={copia ? meta : undefined}
        alGuardar={vi.fn()}
        alBorrar={vi.fn()}
      />
    </I18nextProvider>,
  );
  const region = screen.getByRole('region');
  expect(region.classList.contains('mapa-sin-conexion-barra')).toBe(true);
  return within(region);
}
it('FR-006 reposo, descarga y error permiten volver a guardar', async () => {
  let fallar: () => void = () => {};
  vi.mocked(descargarMapa).mockImplementationOnce(
    () =>
      new Promise((_, reject) => {
        fallar = () => reject({ motivo: 'red' });
      }),
  );
  const b = barra();
  await b.findByText(/Disponible sin conexión · 2 MB/);
  fireEvent.click(b.getByText('Guardar'));
  expect(b.getByRole('progressbar')).toBeTruthy();
  expect(b.getByText('Cancelar')).toBeTruthy();
  fallar();
  await b.findByRole('alert');
  expect(b.getByText('Guardar')).toBeTruthy();
});
it('FR-006 copia guardada con actualización y borrado', async () => {
  const b = barra(true);
  await b.findByText('Actualizar el mapa guardado');
  expect(b.getByText('Borrar el mapa guardado')).toBeTruthy();
});
it.each(['es', 'en'] as const)(
  'FR-018 FR-020 SC-005 aviso y acción de actualización en %s',
  (idioma) => {
    const b = barra(true, idioma, true);
    expect(
      b.getByText(
        idioma === 'es' ? /versión nueva del mapa de tu zona/ : /new version of your local map/,
      ),
    ).toBeTruthy();
    expect(
      b.getByRole('button', {
        name: idioma === 'es' ? 'Actualizar el mapa guardado' : 'Update the saved map',
      }),
    ).toBeTruthy();
  },
);
