// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { crearI18n } from '../../i18n/index.js';
import { en } from '../../i18n/en.js';
import { es } from '../../i18n/es.js';
import type { ClaveApiWeb } from '../tipos.js';
import { Claves } from './Claves.js';

/** 008 T067 (FR-022, FR-025): la pantalla de claves de la API en el panel, con Testing Library. */

const CLAVE_NUEVA = 'ovk_prod_ABCDEFGH_SECRETOQUESEMUESTRAUNAVEZ';

const ACTIVA: ClaveApiWeb = {
  id: '00000000-0000-4000-8000-000000000a01',
  nombre: 'Sistema de obras',
  prefijo: 'ABCDEFGH',
  alcances: ['obras:escribir', 'webhooks:suscribir'],
  estado: 'activa',
  creadaEn: '2026-12-01T10:00:00.000Z',
  revocadaEn: null,
  ultimoUsoEn: null,
};
const REVOCADA: ClaveApiWeb = {
  ...ACTIVA,
  id: '00000000-0000-4000-8000-000000000a02',
  nombre: 'Clave vieja',
  prefijo: 'ZZZZZZZZ',
  alcances: ['obras:escribir'],
  estado: 'revocada',
  revocadaEn: '2026-12-10T10:00:00.000Z',
};

let llamadas: { url: string; metodo: string; cuerpo?: unknown }[] = [];
let claves: ClaveApiWeb[] = [];
let escribirPortapapeles = vi.fn<(texto: string) => Promise<void>>(async () => {});

beforeEach(() => {
  llamadas = [];
  claves = [ACTIVA, REVOCADA];
  escribirPortapapeles = vi.fn<(texto: string) => Promise<void>>(async () => {});
  vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText: escribirPortapapeles } });
  vi.stubGlobal('fetch', async (entrada: RequestInfo | URL, init?: RequestInit) => {
    const url = String(entrada);
    const metodo = init?.method ?? 'GET';
    llamadas.push({
      url,
      metodo,
      ...(typeof init?.body === 'string' && { cuerpo: JSON.parse(init.body) as unknown }),
    });
    if (metodo === 'GET') return new Response(JSON.stringify(claves), { status: 200 });
    if (url.endsWith('/claves'))
      return new Response(
        JSON.stringify({
          ...ACTIVA,
          id: 'nueva',
          nombre: 'Otra',
          prefijo: 'NNNNNNNN',
          clave: CLAVE_NUEVA,
        }),
        { status: 201 },
      );
    if (url.endsWith('/rotar'))
      return new Response(JSON.stringify({ ...ACTIVA, id: 'rotada', clave: CLAVE_NUEVA }), {
        status: 200,
      });
    return new Response(null, { status: 204 });
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const montar = (idioma: 'es' | 'en' = 'es') =>
  render(
    <I18nextProvider i18n={crearI18n(idioma)}>
      <Claves />
    </I18nextProvider>,
  );

describe('Claves de la API (T067)', () => {
  it('FR-022: la lista muestra nombre, prefijo, alcances y estado, y nunca la clave', async () => {
    montar();
    expect(await screen.findByRole('heading', { name: 'Sistema de obras' })).toBeTruthy();
    const tarjeta = screen.getByRole('heading', { name: 'Sistema de obras' }).closest('li');
    expect(tarjeta).not.toBeNull();
    const dentro = within(tarjeta as HTMLElement);
    expect(dentro.getByText('ABCDEFGH')).toBeTruthy();
    expect(dentro.getByText('Cargar y actualizar obras')).toBeTruthy();
    expect(dentro.getByText('Suscribirse a webhooks')).toBeTruthy();
    expect(dentro.getByText('Activa')).toBeTruthy();
    expect(dentro.getByRole('button', { name: 'Rotar' })).toBeTruthy();
    const vieja = within(
      screen.getByRole('heading', { name: 'Clave vieja' }).closest('li') as HTMLElement,
    );
    expect(vieja.getByText('Revocada')).toBeTruthy();
    expect(vieja.queryByRole('button', { name: 'Rotar' })).toBeNull();
    expect(document.body.textContent).not.toContain('ovk_');
  });

  it('FR-025: crear muestra la clave una sola vez, con aviso y botón de copiar', async () => {
    montar();
    await screen.findByRole('heading', { name: 'Sistema de obras' });
    fireEvent.change(screen.getByLabelText('Nombre de la clave'), { target: { value: ' Otra ' } });
    fireEvent.click(screen.getByLabelText('Suscribirse a webhooks'));
    fireEvent.click(screen.getByRole('button', { name: 'Crear clave' }));

    const dialogo = await screen.findByRole('dialog');
    expect(within(dialogo).getByTestId('clave-nueva').textContent).toBe(CLAVE_NUEVA);
    expect(within(dialogo).getByRole('note').textContent).toContain('No se vuelve a mostrar');
    expect(llamadas.find((l) => l.metodo === 'POST')?.cuerpo).toEqual({
      nombre: 'Otra',
      alcances: ['obras:escribir', 'webhooks:suscribir'],
    });

    fireEvent.click(within(dialogo).getByRole('button', { name: 'Copiar clave' }));
    await waitFor(() => expect(escribirPortapapeles).toHaveBeenCalledWith(CLAVE_NUEVA));
    expect(await within(dialogo).findByText('Clave copiada.')).toBeTruthy();

    fireEvent.click(within(dialogo).getByRole('button', { name: 'Ya la guardé' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    // La lista no guarda la clave: solo el prefijo.
    expect(document.body.textContent).not.toContain(CLAVE_NUEVA);
  });

  it('FR-025: sin alcances no se puede crear', async () => {
    montar();
    await screen.findByRole('heading', { name: 'Sistema de obras' });
    fireEvent.click(screen.getByLabelText('Cargar y actualizar obras'));
    expect(
      (screen.getByRole('button', { name: 'Crear clave' }) as HTMLButtonElement).disabled,
    ).toBe(true);
  });

  it('FR-021: rotar pide confirmación y entrega la clave nueva una vez', async () => {
    montar();
    await screen.findByRole('heading', { name: 'Sistema de obras' });
    fireEvent.click(screen.getByRole('button', { name: 'Rotar' }));
    const confirmacion = await screen.findByRole('alertdialog');
    expect(confirmacion.textContent).toContain('Sistema de obras');
    expect(llamadas.some((l) => l.metodo === 'POST')).toBe(false);

    fireEvent.click(within(confirmacion).getByRole('button', { name: 'Confirmar' }));
    const dialogo = await screen.findByRole('dialog');
    expect(within(dialogo).getByTestId('clave-nueva').textContent).toBe(CLAVE_NUEVA);
    expect(llamadas.some((l) => l.url.endsWith(`/${ACTIVA.id}/rotar`) && l.metodo === 'POST')).toBe(
      true,
    );
  });

  it('FR-021: cancelar la confirmación no llama al servidor', async () => {
    montar();
    await screen.findByRole('heading', { name: 'Sistema de obras' });
    fireEvent.click(screen.getByRole('button', { name: 'Revocar' }));
    const confirmacion = await screen.findByRole('alertdialog');
    fireEvent.click(within(confirmacion).getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(llamadas.some((l) => l.metodo === 'POST')).toBe(false);
  });

  it('FR-021: revocar pide confirmación, llama al servidor y vuelve a cargar la lista', async () => {
    montar();
    await screen.findByRole('heading', { name: 'Sistema de obras' });
    fireEvent.click(screen.getByRole('button', { name: 'Revocar' }));
    const confirmacion = await screen.findByRole('alertdialog');
    expect(confirmacion.textContent).toContain('se desactivarán las suscripciones');
    claves = [{ ...ACTIVA, estado: 'revocada' }, REVOCADA];
    fireEvent.click(within(confirmacion).getByRole('button', { name: 'Confirmar' }));
    expect(await screen.findByText('Clave revocada.')).toBeTruthy();
    expect(
      llamadas.some((l) => l.url.endsWith(`/${ACTIVA.id}/revocar`) && l.metodo === 'POST'),
    ).toBe(true);
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Revocar' })).toBeNull());
  });

  it('FR-022: todos los textos salen del catálogo, en español y en inglés', async () => {
    montar('en');
    expect(await screen.findByRole('heading', { name: 'API keys' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Create key' })).toBeTruthy();
    expect(screen.getAllByText('Load and update works', { selector: '.insignia-ui' })).toHaveLength(
      2,
    );
    expect(screen.getByText('Active')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Rotate' })).toBeTruthy();
    expect(es.panel.integracion.claves.titulo).toBe('Claves de la API');
    expect(Object.keys(en.panel.integracion.claves).sort()).toEqual(
      Object.keys(es.panel.integracion.claves).sort(),
    );
  });
});
