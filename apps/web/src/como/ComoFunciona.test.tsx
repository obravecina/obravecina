// @vitest-environment happy-dom
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { afterEach, describe, expect, it } from 'vitest';
import { crearI18n, type Idioma } from '../i18n/index.js';
import { ComoFunciona } from './ComoFunciona.js';

/** 010 US4 (FR-021 a FR-023): la guía estática con valores vivos del catálogo. */

const obra = (n: number, demostracion: boolean) => ({
  cui: String(1000000 + n),
  nombre: `Obra ${n}`,
  estado: 'activa',
  municipalidad: 'Muni',
  demostracion,
  puntos: 1,
  ultimaFotoEn: null,
  generadaEn: '2026-12-19T15:00:00.000Z',
});

function ejecutarCon(obras: ReturnType<typeof obra>[] | 'falla') {
  return (async () => {
    if (obras === 'falla') throw new TypeError('sin red');
    return new Response(JSON.stringify({ obras, siguiente: null }), { status: 200 });
  }) as unknown as typeof fetch;
}

function montar(
  obras: ReturnType<typeof obra>[] | 'falla' = [],
  idioma: Idioma = 'es',
  valores?: Record<string, Record<string, number>>,
) {
  return render(
    <I18nextProvider i18n={crearI18n(idioma)}>
      <ComoFunciona ejecutar={ejecutarCon(obras)} {...(valores && { valores })} />
    </I18nextProvider>,
  );
}

afterEach(cleanup);

describe('FR-021: cinco pasos', () => {
  it('son 5 en una lista ordenada, con el nombre de la app como texto vivo', () => {
    const { container } = montar();
    expect(
      screen.getByRole('heading', { level: 1, name: 'Cómo funciona ObraVecina' }),
    ).toBeTruthy();
    const pasos = container.querySelectorAll('ol > li');
    expect(pasos).toHaveLength(5);
    expect(pasos[0]?.textContent).toMatch(/punto de foto/i);
  });
});

describe('FR-022: salvaguardas con valores del catálogo', () => {
  it('muestra los valores vigentes y cambian con el catálogo', () => {
    const base = montar();
    const lista = within(screen.getByRole('list', { name: 'Salvaguardas' }));
    expect(lista.getByText(/1 opinión por teléfono, punto y semana/)).toBeTruthy();
    expect(lista.getByText(/desde 10 opiniones/)).toBeTruthy();
    expect(lista.getByText(/tope mensual de 10 USD/)).toBeTruthy();
    base.unmount();
    montar([], 'es', {
      'opinion.minimo_publicar': { instalacion: 25 },
      'ia.tope_mensual_usd': { municipalidad: 40 },
    });
    expect(screen.getByText(/desde 25 opiniones/)).toBeTruthy();
    expect(screen.getByText(/tope mensual de 40 USD/)).toBeTruthy();
  });

  it('la privacidad enlaza a /privacidad', () => {
    montar();
    const lista = within(screen.getByRole('list', { name: 'Salvaguardas' }));
    expect(lista.getByRole('link').getAttribute('href')).toBe('/privacidad');
  });
});

describe('FR-021: glosario en lenguaje claro', () => {
  it('es una lista de definiciones con los nueve términos', () => {
    const { container } = montar();
    const terminos = [...container.querySelectorAll('dl dt')].map((d) => d.textContent);
    expect(terminos).toEqual([
      'CUI',
      'Expediente técnico',
      'Residente de obra',
      'Supervisor de obra',
      'Valorización',
      'Adicional de obra',
      'Ampliación de plazo',
      'Recepción de obra',
      'Liquidación de obra',
    ]);
    expect(container.querySelectorAll('dl dd')).toHaveLength(9);
  });
});

describe('FR-023: «Pruébalo»', () => {
  it('muestra hasta 3 obras de demostración y el enlace al panel', async () => {
    montar([obra(1, true), obra(2, false), obra(3, true), obra(4, true), obra(5, true)]);
    expect(await screen.findByRole('heading', { name: 'Pruébalo' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Obra 1' }).getAttribute('href')).toBe(
      '/obras/1000001',
    );
    expect(screen.getByRole('link', { name: 'Obra 3' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Obra 4' })).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Obra 2' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Obra 5' })).toBeNull();
    expect(
      screen
        .getByRole('link', { name: 'Entrar como funcionario de demostración' })
        .getAttribute('href'),
    ).toBe('/panel');
  });

  it('se oculta sin obras de demostración o sin conexión', async () => {
    montar([obra(1, false)]);
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Pruébalo' })).toBeNull());
    cleanup();
    montar('falla');
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Pruébalo' })).toBeNull());
  });

  it('no hay reproductor de guion ni modo demostración global', () => {
    const { container } = montar();
    expect(container.querySelector('video, audio, [role="slider"]')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
  });
});
