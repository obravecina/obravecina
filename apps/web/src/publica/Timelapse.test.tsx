// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { crearI18n, type Idioma } from '../i18n/index.js';
import { Timelapse, type CuadroWeb } from './Timelapse.js';

/** 007 US1: reproductor del time-lapse (FR-003, FR-015, FR-017; D-99). */

const PUNTO = { codigo: 'K7MPQ2RX', nombre: 'Entrada principal' };
const clave = (n: number) => String(n).padStart(22, 'A');
/** Del más reciente (1) al más antiguo (4), como los entrega la API. */
const CUADROS: readonly CuadroWeb[] = [1, 2, 3, 4].map((n) => ({
  clave: clave(n),
  capturadaEn: `2026-12-${String(15 - n).padStart(2, '0')}T15:00:00.000Z`,
}));

function movimientoReducido(reducido: boolean) {
  window.matchMedia = ((consulta: string) => ({
    matches: reducido && consulta.includes('prefers-reduced-motion'),
    media: consulta,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    onchange: null,
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
}

function montar(cuadros: readonly CuadroWeb[] = CUADROS, idioma: Idioma = 'es') {
  return render(
    <I18nextProvider i18n={crearI18n(idioma)}>
      <Timelapse punto={PUNTO} cuadros={cuadros} />
    </I18nextProvider>,
  );
}

const visibles = () =>
  screen.getAllByRole('img', { hidden: true }).filter((img) => !img.hasAttribute('hidden'));

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('FR-003: con prefers-reduced-motion no arranca solo', () => {
  it('muestra el último cuadro y no avanza con el tiempo', () => {
    movimientoReducido(true);
    montar();
    expect(visibles()).toHaveLength(1);
    expect(visibles()[0]?.getAttribute('src')).toContain(clave(1));
    act(() => void vi.advanceTimersByTime(10_000));
    expect(visibles()[0]?.getAttribute('src')).toContain(clave(1));
    expect(screen.getByText(/menos movimiento/)).toBeTruthy();
  });

  it('sin esa preferencia arranca solo y recorre los cuadros', () => {
    movimientoReducido(false);
    montar();
    const antes = visibles()[0]?.getAttribute('src');
    act(() => void vi.advanceTimersByTime(1_500));
    expect(visibles()[0]?.getAttribute('src')).not.toBe(antes);
  });
});

describe('FR-003, FR-015: controles y teclado', () => {
  it('reproducir, pausar, anterior y siguiente están siempre presentes', () => {
    movimientoReducido(true);
    montar();
    for (const nombre of ['Reproducir', 'Pausar', 'Foto anterior', 'Foto siguiente']) {
      expect(screen.getByRole('button', { name: nombre })).toBeTruthy();
    }
  });

  it('reproducir arranca y pausar detiene', () => {
    movimientoReducido(true);
    montar();
    fireEvent.click(screen.getByRole('button', { name: 'Reproducir' }));
    const alReproducir = visibles()[0]?.getAttribute('src');
    act(() => void vi.advanceTimersByTime(1_500));
    expect(visibles()[0]?.getAttribute('src')).not.toBe(alReproducir);
    fireEvent.click(screen.getByRole('button', { name: 'Pausar' }));
    const alPausar = visibles()[0]?.getAttribute('src');
    act(() => void vi.advanceTimersByTime(10_000));
    expect(visibles()[0]?.getAttribute('src')).toBe(alPausar);
  });

  it('← y → mueven un cuadro con el foco en el reproductor', () => {
    movimientoReducido(true);
    montar();
    const reproductor = screen.getByRole('group', { name: 'Time-lapse de Entrada principal' });
    reproductor.focus();
    expect(visibles()[0]?.getAttribute('src')).toContain(clave(1));
    fireEvent.keyDown(reproductor, { key: 'ArrowLeft' });
    expect(visibles()[0]?.getAttribute('src')).toContain(clave(2));
    fireEvent.keyDown(reproductor, { key: 'ArrowRight' });
    expect(visibles()[0]?.getAttribute('src')).toContain(clave(1));
  });

  it('aria-live="polite" anuncia la fecha al moverse a mano', () => {
    movimientoReducido(true);
    const { container } = montar();
    const vivo = container.querySelector('[aria-live="polite"]');
    expect(vivo).not.toBeNull();
    expect(vivo?.textContent).toBe('');
    fireEvent.click(screen.getByRole('button', { name: 'Foto anterior' }));
    expect(vivo?.textContent).toMatch(/Foto 3 de 4/);
    expect(vivo?.textContent).toMatch(/2026/);
  });
});

describe('FR-017: imágenes', () => {
  it('cada img tiene alt con punto y fecha, width y height; solo la visible no es lazy', () => {
    movimientoReducido(true);
    montar();
    const imgs = screen.getAllByRole('img', { hidden: true });
    expect(imgs).toHaveLength(4);
    for (const img of imgs) {
      expect(img.getAttribute('alt')).toMatch(/^Entrada principal, \d{1,2} de \w+ de 2026$/);
      expect(img.getAttribute('width')).toBe('480');
      expect(img.getAttribute('height')).toBe('360');
      expect(img.getAttribute('src')).toMatch(/^\/api\/v1\/publica\/imagenes\/A{21}\d-480\.webp$/);
    }
    const sinLazy = imgs.filter((img) => img.getAttribute('loading') !== 'lazy');
    expect(sinLazy).toHaveLength(1);
    expect(sinLazy[0]?.hasAttribute('hidden')).toBe(false);
  });

  it('la fecha se muestra en la zona de Lima', () => {
    movimientoReducido(true);
    // 2026-12-15 02:00 UTC es el 14 de diciembre a las 21:00 en Lima.
    montar([{ clave: clave(9), capturadaEn: '2026-12-15T02:00:00.000Z' }]);
    expect(screen.getAllByText(/14 de diciembre de 2026/).length).toBeGreaterThan(0);
  });

  it('ampliar pide la versión de 1280', () => {
    movimientoReducido(true);
    montar();
    fireEvent.click(screen.getByRole('button', { name: 'Ver en tamaño completo' }));
    expect(
      screen.getAllByRole('img').some((i) => i.getAttribute('src')?.endsWith('-1280.webp')),
    ).toBe(true);
  });
});

describe('FR-002: punto sin fotos', () => {
  it('muestra «Todavía no hay fotos de este punto» con enlace a /p/{codigo}', () => {
    movimientoReducido(false);
    montar([]);
    expect(screen.getByText('Todavía no hay fotos de este punto')).toBeTruthy();
    const enlace = screen.getByRole('link', { name: 'Toma la primera foto de este punto' });
    expect(enlace.getAttribute('href')).toBe('/p/K7MPQ2RX');
    expect(screen.queryByRole('button', { name: 'Reproducir' })).toBeNull();
  });

  it('en inglés usa el catálogo en inglés', () => {
    movimientoReducido(false);
    montar([], 'en');
    expect(screen.getByText('There are no photos of this point yet')).toBeTruthy();
  });
});
