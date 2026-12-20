// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { crearI18n } from '../../i18n/index.js';
import { en } from '../../i18n/en.js';
import { es } from '../../i18n/es.js';
import type { EnvioFallidoWeb, SuscripcionWebhookWeb } from '../tipos.js';
import { Envios } from './Envios.js';

/**
 * 008 T083 (FR-011, FR-022): la pantalla de suscripciones y envíos fallidos del panel, con
 * Testing Library (sin E2E de interfaz). Todos los textos salen del catálogo es/en.
 */

const ACTIVA: SuscripcionWebhookWeb = {
  id: '00000000-0000-4000-8000-000000000e01',
  url: 'https://receptor.example/hook',
  tipos: ['captura.aprobada', 'punto.sin_fotos'],
  estado: 'activa',
  creadaEn: '2026-12-01T10:00:00.000Z',
  rotacionHasta: '2026-12-20T10:00:00.000Z',
};
const DESACTIVADA: SuscripcionWebhookWeb = {
  ...ACTIVA,
  id: '00000000-0000-4000-8000-000000000e02',
  url: 'https://viejo.example/hook',
  tipos: ['resumen.semanal'],
  estado: 'desactivada',
  rotacionHasta: null,
};
const FALLIDO_HTTP: EnvioFallidoWeb = {
  id: '00000000-0000-4000-8000-000000000f01',
  eventoId: '00000000-0000-4000-8000-000000000a01',
  suscripcionId: ACTIVA.id,
  tipo: 'captura.aprobada',
  intentos: 6,
  ultimoCodigo: 500,
  ultimoMotivo: 'http_500',
  creadoEn: '2026-12-18T15:00:00.000Z',
};
const FALLIDO_TIEMPO: EnvioFallidoWeb = {
  ...FALLIDO_HTTP,
  id: '00000000-0000-4000-8000-000000000f02',
  tipo: 'respuesta.publicada',
  ultimoCodigo: null,
  ultimoMotivo: 'tiempo',
  intentos: 3,
};

let llamadas: { url: string; metodo: string }[] = [];
let suscripciones: SuscripcionWebhookWeb[] = [];
let fallidos: EnvioFallidoWeb[] = [];

beforeEach(() => {
  llamadas = [];
  suscripciones = [ACTIVA, DESACTIVADA];
  fallidos = [FALLIDO_HTTP, FALLIDO_TIEMPO];
  vi.stubGlobal('fetch', async (entrada: RequestInfo | URL, init?: RequestInit) => {
    const url = String(entrada);
    const metodo = init?.method ?? 'GET';
    llamadas.push({ url, metodo });
    if (metodo === 'GET' && url.endsWith('/suscripciones'))
      return new Response(JSON.stringify(suscripciones), { status: 200 });
    if (metodo === 'GET' && url.endsWith('/envios-fallidos'))
      return new Response(JSON.stringify(fallidos), { status: 200 });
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
      <Envios />
    </I18nextProvider>,
  );

describe('Envios del panel (T083)', () => {
  it('FR-011: lista las suscripciones con su estado y sus tipos, sin ningún secreto', async () => {
    montar();
    const activa = within(
      (await screen.findByRole('heading', { name: 'https://receptor.example/hook' })).closest(
        'li',
      ) as HTMLElement,
    );
    expect(activa.getByText('Foto aprobada')).toBeTruthy();
    expect(activa.getByText('Punto sin fotos')).toBeTruthy();
    expect(activa.getByText('Activa')).toBeTruthy();
    expect(activa.getByText(/Firma también con el secreto anterior hasta/)).toBeTruthy();
    expect(activa.getByRole('button', { name: 'Desactivar' })).toBeTruthy();

    const vieja = within(
      screen
        .getByRole('heading', { name: 'https://viejo.example/hook' })
        .closest('li') as HTMLElement,
    );
    expect(vieja.getByText('Resumen semanal')).toBeTruthy();
    expect(vieja.getByText('Desactivada')).toBeTruthy();
    expect(vieja.queryByRole('button', { name: 'Desactivar' })).toBeNull();
    expect(document.body.textContent).not.toMatch(/whsec_|secret(?!o anterior)/i);
  });

  it('FR-011: lista los fallidos con fecha, tipo, motivo y botón reintentar', async () => {
    montar();
    await screen.findByRole('heading', { name: 'Envíos fallidos' });
    const http = within(
      (await screen.findByRole('heading', { name: 'Foto aprobada', level: 3 })).closest(
        'li',
      ) as HTMLElement,
    );
    expect(http.getByText(/El receptor respondió con el código 500/)).toBeTruthy();
    expect(http.getByText(/Intentos: 6/)).toBeTruthy();
    expect(http.getByText(/Fecha:/)).toBeTruthy();
    expect(http.getByRole('button', { name: 'Reintentar' })).toBeTruthy();
    const tiempo = within(
      screen
        .getByRole('heading', { name: 'Respuesta publicada', level: 3 })
        .closest('li') as HTMLElement,
    );
    expect(tiempo.getByText(/El receptor no respondió a tiempo/)).toBeTruthy();
  });

  it('FR-011: sin suscripciones ni fallidos muestra los avisos de vacío', async () => {
    suscripciones = [];
    fallidos = [];
    montar();
    expect(await screen.findByText('Todavía no hay suscripciones.')).toBeTruthy();
    expect(screen.getByText('No hay envíos fallidos.')).toBeTruthy();
  });

  it('FR-011: reintentar llama al servidor y vuelve a cargar las listas', async () => {
    montar();
    const tarjeta = (
      await screen.findByRole('heading', { name: 'Foto aprobada', level: 3 })
    ).closest('li') as HTMLElement;
    fallidos = [FALLIDO_TIEMPO];
    fireEvent.click(within(tarjeta).getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByText('Envío reintentado.')).toBeTruthy();
    expect(
      llamadas.some(
        (l) => l.url.endsWith(`/envios/${FALLIDO_HTTP.id}/reintentar`) && l.metodo === 'POST',
      ),
    ).toBe(true);
    await waitFor(() =>
      expect(screen.queryByRole('heading', { name: 'Foto aprobada', level: 3 })).toBeNull(),
    );
  });

  it('FR-021: desactivar pide confirmación; cancelar no llama al servidor', async () => {
    montar();
    await screen.findByRole('heading', { name: 'https://receptor.example/hook' });
    fireEvent.click(screen.getByRole('button', { name: 'Desactivar' }));
    const confirmacion = await screen.findByRole('alertdialog');
    expect(confirmacion.textContent).toContain('https://receptor.example/hook');
    fireEvent.click(within(confirmacion).getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(llamadas.some((l) => l.metodo === 'POST')).toBe(false);
  });

  it('FR-021: confirmar desactiva y recarga la lista', async () => {
    montar();
    await screen.findByRole('heading', { name: 'https://receptor.example/hook' });
    fireEvent.click(screen.getByRole('button', { name: 'Desactivar' }));
    const confirmacion = await screen.findByRole('alertdialog');
    suscripciones = [{ ...ACTIVA, estado: 'desactivada' }, DESACTIVADA];
    fireEvent.click(within(confirmacion).getByRole('button', { name: 'Confirmar' }));
    expect(await screen.findByText('Suscripción desactivada.')).toBeTruthy();
    expect(
      llamadas.some(
        (l) => l.url.endsWith(`/suscripciones/${ACTIVA.id}/desactivar`) && l.metodo === 'POST',
      ),
    ).toBe(true);
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Desactivar' })).toBeNull());
  });

  it('un 403 muestra «no disponible» y un fallo de red muestra el error del panel', async () => {
    vi.stubGlobal('fetch', async () => new Response(null, { status: 403 }));
    montar();
    expect(await screen.findByText(es.panel.noDisponible)).toBeTruthy();
    cleanup();
    vi.stubGlobal('fetch', async () => {
      throw new Error('sin red');
    });
    montar();
    expect(await screen.findByRole('alert')).toBeTruthy();
  });

  it('FR-022: todos los textos salen del catálogo, en español y en inglés', async () => {
    montar('en');
    expect(await screen.findByRole('heading', { name: 'Webhooks and deliveries' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Failed deliveries' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Photo approved', level: 3 })).toBeTruthy();
    expect(screen.getByText(/The receiver answered with code 500/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Disable' })).toBeTruthy();
    expect(Object.keys(en.panel.integracion.envios).sort()).toEqual(
      Object.keys(es.panel.integracion.envios).sort(),
    );
    expect(Object.keys(en.panel.integracion.envios.motivos).sort()).toEqual(
      Object.keys(es.panel.integracion.envios.motivos).sort(),
    );
    expect(Object.keys(en.panel.integracion.envios.tipos).sort()).toEqual(
      Object.keys(es.panel.integracion.envios.tipos).sort(),
    );
  });
});
