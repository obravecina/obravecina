// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { afterEach, describe, expect, it } from 'vitest';
import { crearI18n, type Idioma } from '../i18n/index.js';
import { Metas } from './Metas.js';
import type { MetaWeb } from './tipos.js';

/** 007 US3: metas del barrio (FR-007). Cada meta solo cuando se cumple; ninguna nombra a una persona. */
afterEach(cleanup);

function ver(metas: readonly MetaWeb[], idioma: Idioma = 'es') {
  return render(
    <I18nextProvider i18n={crearI18n(idioma)}>
      <Metas metas={metas} />
    </I18nextProvider>,
  );
}

describe('Metas del barrio', () => {
  it('sin metas no pinta nada', () => {
    expect(ver([]).container.innerHTML).toBe('');
  });

  it('racha y respuestas con plurales', () => {
    ver([
      { tipo: 'racha_semanas', valor: 12 },
      { tipo: 'respuestas_publicadas', valor: 1 },
    ]);
    expect(screen.getByText('El barrio lleva 12 semanas seguidas con fotos')).toBeTruthy();
    expect(screen.getByText('La municipalidad ya publicó 1 respuesta')).toBeTruthy();
  });

  it('puntos con foto: «Los N puntos» cuando son todos y «M de N» cuando no', () => {
    ver([{ tipo: 'puntos_con_foto_semana', valor: 3, total: 3 }]);
    expect(screen.getByText('Los 3 puntos tienen foto esta semana')).toBeTruthy();
    cleanup();
    ver([{ tipo: 'puntos_con_foto_semana', valor: 2, total: 5 }]);
    expect(screen.getByText('2 de 5 puntos tienen foto esta semana')).toBeTruthy();
  });

  it('en inglés usa el catálogo en inglés', () => {
    ver([{ tipo: 'racha_semanas', valor: 3 }], 'en');
    expect(screen.getByText('The neighborhood has 3 weeks in a row with photos')).toBeTruthy();
  });

  it('ningún texto nombra a una persona ni lleva teléfono', () => {
    const { container } = ver([
      { tipo: 'racha_semanas', valor: 4 },
      { tipo: 'puntos_con_foto_semana', valor: 1, total: 2 },
      { tipo: 'respuestas_publicadas', valor: 2 },
    ]);
    expect(container.textContent).not.toMatch(/@|\+?\d{9}|vecino [A-Z]/);
    expect(container.querySelectorAll('li')).toHaveLength(3);
  });
});
