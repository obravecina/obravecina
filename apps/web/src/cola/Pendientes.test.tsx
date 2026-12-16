// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { IDBFactory } from 'fake-indexeddb';
import { I18nextProvider } from 'react-i18next';
import { afterEach, describe, expect, it } from 'vitest';
import { crearI18n } from '../i18n/index.js';
import { encolar, listar } from './cola.js';
import { Pendientes } from './Pendientes.js';

/** T053: la pantalla `/pendientes` (FR-018). */

const UBICACION = { lat: -12.100012345, lng: -77.030098765, precisionM: 4.321 };

async function conFotos(...codigos: string[]) {
  const fabrica = new IDBFactory();
  for (const puntoCodigo of codigos) {
    await encolar(
      {
        puntoCodigo,
        capturadaEn: new Date('2026-12-15T15:00:00Z'),
        modoGuia: 'completa',
        capturaManual: false,
        foto: new Blob([new Uint8Array([1])], { type: 'image/webp' }),
        difuminada: true,
        ubicacion: UBICACION,
      },
      24,
      fabrica,
    );
  }
  render(
    <I18nextProvider i18n={crearI18n('es')}>
      <Pendientes fabrica={fabrica} />
    </I18nextProvider>,
  );
  return fabrica;
}

afterEach(cleanup);

describe('Pendientes', () => {
  it('FR-018: el vecino ve sus fotos pendientes, sin la ubicación', async () => {
    await conFotos('K7MPQ2RX', 'P4TW9ZQM');
    expect(await screen.findByText(/Punto K7MPQ2RX/)).toBeTruthy();
    expect(screen.getByText(/Punto P4TW9ZQM/)).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/12\.1000|77\.0300/);
  });

  it('FR-018: el vecino puede borrar una foto pendiente', async () => {
    const fabrica = await conFotos('K7MPQ2RX', 'P4TW9ZQM');
    fireEvent.click(
      await screen.findByRole('button', { name: 'Borrar la foto del punto K7MPQ2RX' }),
    );
    await screen.findByText(/Punto P4TW9ZQM/);
    await expect.poll(() => screen.queryByText(/Punto K7MPQ2RX/)).toBeNull();
    expect((await listar(fabrica)).map((f) => f.puntoCodigo)).toEqual(['P4TW9ZQM']);
  });

  it('FR-018: sin fotos lo dice', async () => {
    await conFotos();
    expect(await screen.findByText(/No tienes fotos pendientes/)).toBeTruthy();
  });
});
