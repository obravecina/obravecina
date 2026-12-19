// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { crearI18n } from '../i18n/index.js';
import { Fotos } from './Fotos.js';

/** 007 D-104: retirar una foto ya publicada desde la pantalla de fotos del panel (T033). */

const OBRA = '00000000-0000-4000-8000-000000000011';
const FOTO = '00000000-0000-4000-8000-000000000a01';

let llamadas: { url: string; init?: RequestInit }[] = [];
let respuestaRetiro = { status: 200, cuerpo: {} as unknown };

beforeEach(() => {
  llamadas = [];
  respuestaRetiro = { status: 200, cuerpo: { estado: 'retirada' } };
  vi.stubGlobal('fetch', async (entrada: RequestInfo | URL, init?: RequestInit) => {
    const url = String(entrada);
    llamadas.push({ url, ...(init && { init }) });
    if (url.endsWith('/fotos')) return new Response('[]', { status: 200 });
    if (url.endsWith('/respuestas/opciones'))
      return new Response(
        JSON.stringify({
          comentarios: [],
          capturas: [{ id: FOTO, puntoNombre: 'Zona de juegos' }],
        }),
        { status: 200 },
      );
    if (url.endsWith('/retirar'))
      return new Response(JSON.stringify(respuestaRetiro.cuerpo), {
        status: respuestaRetiro.status,
      });
    return new Response('{}', { status: 404 });
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const montar = (rol: 'administracion' | 'moderacion' | 'lectura') =>
  render(
    <I18nextProvider i18n={crearI18n('es')}>
      <Fotos obraId={OBRA} rol={rol} />
    </I18nextProvider>,
  );

describe('007 T033: botón «Retirar» en las fotos publicadas', () => {
  it('moderación ve las fotos publicadas con «Retirar»', async () => {
    montar('moderacion');
    expect(await screen.findByText('Foto publicada del punto Zona de juegos')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Retirar' })).toBeTruthy();
  });

  it('administración también', async () => {
    montar('administracion');
    expect(await screen.findByRole('button', { name: 'Retirar' })).toBeTruthy();
  });

  it('lectura no ve el botón ni pide la lista de fotos publicadas', async () => {
    montar('lectura');
    await screen.findByText('Tu rol solo permite revisar la cola sin aprobar ni rechazar.');
    expect(screen.queryByRole('button', { name: 'Retirar' })).toBeNull();
    expect(llamadas.some((l) => l.url.endsWith('/respuestas/opciones'))).toBe(false);
  });

  it('pide el motivo, lo envía y quita la foto de la lista', async () => {
    montar('moderacion');
    fireEvent.click(await screen.findByRole('button', { name: 'Retirar' }));
    const confirmar = screen.getByRole('button', { name: 'Confirmar retiro' }) as HTMLButtonElement;
    expect(confirmar.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText(/Motivo del retiro \(máximo 280 caracteres\)/), {
      target: { value: 'Se ve una cara' },
    });
    expect(confirmar.disabled).toBe(false);
    fireEvent.click(confirmar);
    await waitFor(() =>
      expect(screen.getByRole('status').textContent).toBe(
        'Foto del punto Zona de juegos retirada de la página pública.',
      ),
    );
    const envio = llamadas.find((l) => l.url.endsWith('/retirar'));
    expect(envio?.url).toBe(`/api/v1/panel/fotos/${FOTO}/retirar`);
    expect(envio?.init?.method).toBe('POST');
    expect(JSON.parse(String(envio?.init?.body))).toEqual({ motivo: 'Se ve una cara' });
    expect(screen.queryByText('Foto publicada del punto Zona de juegos')).toBeNull();
  });

  it('el campo de motivo respeta el máximo del catálogo', async () => {
    montar('moderacion');
    fireEvent.click(await screen.findByRole('button', { name: 'Retirar' }));
    const campo = screen.getByLabelText(/Motivo del retiro/) as HTMLTextAreaElement;
    expect(campo.maxLength).toBe(280);
  });

  it('un error del servidor se muestra y la foto sigue en la lista', async () => {
    respuestaRetiro = { status: 400, cuerpo: { codigo: 'motivo_muy_largo' } };
    montar('moderacion');
    fireEvent.click(await screen.findByRole('button', { name: 'Retirar' }));
    fireEvent.change(screen.getByLabelText(/Motivo del retiro/), { target: { value: 'x' } });
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar retiro' }));
    expect((await screen.findByRole('alert')).textContent).toBe(
      'El motivo supera el largo máximo permitido.',
    );
    expect(screen.getByText('Foto publicada del punto Zona de juegos')).toBeTruthy();
  });
});
