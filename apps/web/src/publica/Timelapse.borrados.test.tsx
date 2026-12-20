// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { afterEach, describe, expect, it } from 'vitest';
import { crearI18n, type Idioma } from '../i18n/index.js';
import { Timelapse, type BorradosWeb, type CuadroWeb } from './Timelapse.js';

/** 009 US7-2 (FR-019): el time-lapse avisa cuántas fotos se borraron por plazo y cuándo. */

const PUNTO = { codigo: 'K7MPQ2RX', nombre: 'Entrada principal' };
const CUADROS: readonly CuadroWeb[] = [
  { clave: 'A'.repeat(22), capturadaEn: '2026-12-14T15:00:00.000Z' },
];

function montar(borrados: BorradosWeb | undefined, idioma: Idioma = 'es') {
  return render(
    <I18nextProvider i18n={crearI18n(idioma)}>
      <Timelapse punto={PUNTO} cuadros={CUADROS} borrados={borrados} />
    </I18nextProvider>,
  );
}

afterEach(cleanup);

describe('Timelapse: aviso de fotos borradas por plazo', () => {
  it('muestra la cantidad y la fecha cuando la obra tiene borrados', () => {
    montar({ cantidad: 12, ultimoEn: '2026-12-10T15:00:00.000Z' });
    const aviso = screen.getByText(/Se borraron 12 fotos de esta obra/);
    expect(aviso.textContent).toMatch(/10 de diciembre de 2026/);
  });

  it('usa el singular con una sola foto y sale en inglés con la interfaz en inglés', () => {
    montar({ cantidad: 1, ultimoEn: '2026-12-10T15:00:00.000Z' }, 'en');
    expect(screen.getByText(/1 photo of this work was deleted/).textContent).toMatch(
      /December 10, 2026/,
    );
  });

  it('no muestra nada si no hubo borrados', () => {
    montar(undefined);
    expect(screen.queryByText(/por cumplir su plazo de conservación/)).toBeNull();
  });
});
