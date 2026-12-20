// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { crearI18n } from '../i18n/index.js';
import { Inicio } from './Inicio.js';
import { Operadores } from './Operadores.js';

/** FR-021, FR-023, FR-024: avisos de altas y gestión de operadores. */

interface Op {
  id: string;
  nombre: string;
  correo: string;
  estado: 'invitado' | 'activo' | 'de_baja';
  factorConfigurado: boolean;
}
const UNO: Op = {
  id: 'op-1',
  nombre: 'Uno',
  correo: 'uno@demo.example',
  estado: 'activo',
  factorConfigurado: true,
};
const DOS: Op = {
  id: 'op-2',
  nombre: 'Dos',
  correo: 'dos@demo.example',
  estado: 'activo',
  factorConfigurado: true,
};

let lista: Op[] = [];
let llamadas: { url: string; metodo: string; cuerpo?: unknown }[] = [];
let siguienteBaja = 204;

beforeEach(() => {
  lista = [UNO];
  llamadas = [];
  siguienteBaja = 204;
  vi.stubGlobal('fetch', async (entrada: RequestInfo | URL, init?: RequestInit) => {
    const url = String(entrada);
    const metodo = init?.method ?? 'GET';
    llamadas.push({ url, metodo, ...(init?.body && { cuerpo: JSON.parse(String(init.body)) }) });
    if (url === '/api/v1/operacion/operadores' && metodo === 'GET')
      return new Response(JSON.stringify(lista), { status: 200 });
    if (url === '/api/v1/operacion/operadores' && metodo === 'POST') {
      const nuevo: Op = {
        id: 'op-3',
        nombre: 'Tres',
        correo: 'tres@demo.example',
        estado: 'invitado',
        factorConfigurado: false,
      };
      lista.push(nuevo);
      return new Response(
        JSON.stringify({
          ...nuevo,
          enlacePrimerIngreso: '/operacion/entrar#correo=tres&clave=xyz',
        }),
        { status: 201 },
      );
    }
    if (metodo === 'DELETE')
      return siguienteBaja === 204
        ? new Response(null, { status: 204 })
        : new Response(JSON.stringify({ codigo: 'ultimo_operador' }), { status: siguienteBaja });
    if (url.endsWith('/visto')) return new Response(null, { status: 204 });
    return new Response('{}', { status: 404 });
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const envolver = (nodo: React.ReactNode, idioma: 'es' | 'en' = 'es') =>
  render(<I18nextProvider i18n={crearI18n(idioma)}>{nodo}</I18nextProvider>);

describe('Operadores (FR-024)', () => {
  it('«Dar de baja» está desactivado, con su explicación, para el último activo', async () => {
    envolver(<Operadores />);
    const boton = (await screen.findByRole('button', {
      name: /Dar de baja a Uno/,
    })) as HTMLButtonElement;
    expect(boton.disabled).toBe(true);
    const idExplicacion = boton.getAttribute('aria-describedby');
    expect(idExplicacion).toBeTruthy();
    expect(document.getElementById(idExplicacion ?? '')?.textContent).toBe(
      'No se puede dar de baja al último operador activo.',
    );
  });

  it('con dos activos se puede dar de baja y se recarga la lista', async () => {
    lista = [UNO, DOS];
    envolver(<Operadores />);
    const boton = (await screen.findByRole('button', {
      name: /Dar de baja a Dos/,
    })) as HTMLButtonElement;
    expect(boton.disabled).toBe(false);
    fireEvent.click(boton);
    await waitFor(() =>
      expect(llamadas.some((l) => l.metodo === 'DELETE' && l.url.endsWith('/op-2'))).toBe(true),
    );
  });

  it('si el servidor responde 409 ultimo_operador lo explica', async () => {
    lista = [UNO, DOS];
    siguienteBaja = 409;
    envolver(<Operadores />);
    fireEvent.click(await screen.findByRole('button', { name: /Dar de baja a Dos/ }));
    expect((await screen.findByRole('alert')).textContent).toBe(
      'No se puede dar de baja al último operador activo.',
    );
  });

  it('invita con correo y nombre etiquetados y muestra el enlace una sola vez', async () => {
    envolver(<Operadores />);
    await screen.findByText('Uno');
    fireEvent.change(screen.getByLabelText('Correo'), { target: { value: 'tres@demo.example' } });
    fireEvent.change(screen.getByLabelText('Nombre'), { target: { value: 'Tres' } });
    fireEvent.click(screen.getByRole('button', { name: 'Invitar' }));
    const enlace = await screen.findByText('/operacion/entrar#correo=tres&clave=xyz');
    expect(enlace).toBeTruthy();
    expect(screen.getByText(/Se muestra una sola vez/)).toBeTruthy();
    expect(llamadas.find((l) => l.metodo === 'POST')?.cuerpo).toEqual({
      correo: 'tres@demo.example',
      nombre: 'Tres',
    });
    // Al cerrar el aviso, el enlace desaparece y no vuelve con la lista.
    fireEvent.click(screen.getByRole('button', { name: 'Ya copié el enlace' }));
    await waitFor(() => expect(screen.queryByText(/clave=xyz/)).toBeNull());
    expect(screen.getByText('Tres')).toBeTruthy();
  });

  it('los estados salen del catálogo, en español y en inglés', async () => {
    lista = [UNO, { ...DOS, estado: 'invitado', factorConfigurado: false }];
    const { unmount } = envolver(<Operadores />);
    expect(await screen.findByText('Invitado')).toBeTruthy();
    unmount();
    envolver(<Operadores />, 'en');
    expect(await screen.findByText('Invited')).toBeTruthy();
  });
});

describe('Inicio: banner de avisos (FR-023)', () => {
  const sesion = {
    operadorId: 'op-1',
    nombre: 'Uno',
    venceEn: '2026-12-16T00:00:00Z',
    avisos: [{ id: 'aviso-1', operadorNuevo: 'Tres', creadoEn: '2026-12-15T15:00:00Z' }],
  };

  it('muestra el aviso y se puede marcar como visto', async () => {
    envolver(<Inicio sesion={sesion} />);
    const banner = screen.getByRole('region', { name: 'Avisos' });
    expect(within(banner).getByText('Tres fue invitado como operador.')).toBeTruthy();
    fireEvent.click(within(banner).getByRole('button', { name: 'Marcar como visto' }));
    await waitFor(() => expect(screen.queryByText('Tres fue invitado como operador.')).toBeNull());
    expect(llamadas[0]).toMatchObject({
      url: '/api/v1/operacion/avisos/aviso-1/visto',
      metodo: 'POST',
    });
  });

  it('sin avisos no hay banner', () => {
    envolver(<Inicio sesion={{ ...sesion, avisos: [] }} />);
    expect(screen.queryByRole('region', { name: 'Avisos' })).toBeNull();
  });
});
