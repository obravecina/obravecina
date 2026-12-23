// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { afterEach, describe, expect, it } from 'vitest';
import { App } from './App.js';
import {
  CLAVE_IDIOMA_GUARDADO,
  crearI18n,
  sincronizarDocumento,
  type Idioma,
} from './i18n/index.js';

function montar(idioma: Idioma) {
  const guardado = new Map<string, string>();
  const cambios: Idioma[] = [];
  const i18n = crearI18n(idioma);
  sincronizarDocumento(i18n, {
    almacen: { setItem: (k, v) => void guardado.set(k, v) },
    alCambiarIdioma: (nuevo) => cambios.push(nuevo),
  });
  render(
    <I18nextProvider i18n={i18n}>
      <App />
    </I18nextProvider>,
  );
  return { guardado, cambios };
}

afterEach(cleanup);

describe('App bilingüe (principio IX)', () => {
  it('en español usa <html lang="es-PE"> y marca ES en el selector', () => {
    montar('es');
    expect(screen.getByText('No necesitas crear una cuenta.')).toBeTruthy();
    expect(document.documentElement.lang).toBe('es-PE');
    expect(screen.getByRole('button', { name: 'ES · Español' }).getAttribute('aria-pressed')).toBe(
      'true',
    );
  });

  it('el selector visible cambia todo a inglés, lo recuerda y actualiza ?lang=', async () => {
    const { guardado, cambios } = montar('es');
    fireEvent.click(screen.getByRole('button', { name: 'EN · English' }));
    expect(await screen.findByText('You don’t need to create an account.')).toBeTruthy();
    expect(screen.queryByText('No necesitas crear una cuenta.')).toBeNull();
    expect(document.documentElement.lang).toBe('en');
    expect(document.title).toContain('public works');
    expect(screen.getByRole('button', { name: 'EN · English' }).getAttribute('aria-pressed')).toBe(
      'true',
    );
    expect(screen.getByRole('group', { name: 'Language' })).toBeTruthy();
    expect(guardado.get(CLAVE_IDIOMA_GUARDADO)).toBe('en');
    expect(cambios).toEqual(['en']);
  });

  it('el selector muestra ES y EN', () => {
    montar('en');
    expect(screen.getByText('ES')).toBeTruthy();
    expect(screen.getByText('EN')).toBeTruthy();
  });
});
