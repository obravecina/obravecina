// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { crearI18n } from '../i18n/index.js';
import { Entrar } from './Entrar.js';
import { Ficha } from './Ficha.js';
import { ReinicioFactor } from './ReinicioFactor.js';

/** FR-004, FR-021; US4: reinicio del doble factor de la última administradora. */

const MOTIVO = 'Perdió su teléfono; verificada por llamada institucional.';
let llamadas: { url: string; metodo: string; cuerpo?: unknown }[] = [];
let respuesta = 204;

beforeEach(() => {
  llamadas = [];
  respuesta = 204;
  vi.stubGlobal('fetch', async (entrada: RequestInfo | URL, init?: RequestInit) => {
    llamadas.push({
      url: String(entrada),
      metodo: init?.method ?? 'GET',
      ...(init?.body && { cuerpo: JSON.parse(String(init.body)) }),
    });
    return respuesta === 204
      ? new Response(null, { status: 204 })
      : new Response(JSON.stringify({ codigo: 'otra_administradora' }), { status: respuesta });
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const envolver = (nodo: React.ReactNode, idioma: 'es' | 'en' = 'es') =>
  render(<I18nextProvider i18n={crearI18n(idioma)}>{nodo}</I18nextProvider>);

const abrir = (alHacer = vi.fn()) => {
  envolver(
    <ReinicioFactor
      municipalidadId="m-1"
      administradora={{ id: 'a-1', nombre: 'Ana' }}
      alReiniciar={alHacer}
    />,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Reiniciar el doble factor de Ana' }));
  return alHacer;
};

describe('ReinicioFactor', () => {
  it('exige motivo y canal antes de pedir la confirmación', async () => {
    abrir();
    fireEvent.change(screen.getByLabelText('Motivo'), { target: { value: 'corto' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }));
    const motivo = screen.getByLabelText('Motivo');
    await waitFor(() => expect(motivo.getAttribute('aria-invalid')).toBe('true'));
    expect(screen.getByLabelText('Canal de verificación').getAttribute('aria-invalid')).toBe(
      'true',
    );
    expect(
      document.getElementById(motivo.getAttribute('aria-describedby') ?? '')?.textContent,
    ).toBe('Escribe el motivo, entre 10 y 280 caracteres.');
    expect(screen.queryByRole('button', { name: 'Sí, reiniciar' })).toBeNull();
    expect(llamadas).toHaveLength(0);
  });

  it('pide confirmación y solo entonces envía motivo y canal', async () => {
    const alReiniciar = abrir();
    fireEvent.change(screen.getByLabelText('Motivo'), { target: { value: ` ${MOTIVO} ` } });
    fireEvent.change(screen.getByLabelText('Canal de verificación'), {
      target: { value: 'telefono_institucional' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }));
    expect(await screen.findByText(/¿Reiniciar el doble factor de Ana\?/)).toBeTruthy();
    expect(llamadas).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: 'Sí, reiniciar' }));
    await waitFor(() => expect(alReiniciar).toHaveBeenCalled());
    expect(llamadas).toEqual([
      {
        url: '/api/v1/operacion/municipalidades/m-1/administradoras/a-1/reinicio-factor',
        metodo: 'POST',
        cuerpo: { motivo: MOTIVO, canal: 'telefono_institucional' },
      },
    ]);
    expect((await screen.findByRole('status')).textContent).toMatch(/no se envió ningún enlace/);
  });

  it('«Cancelar» vuelve sin enviar nada', async () => {
    abrir();
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(screen.getByRole('button', { name: 'Reiniciar el doble factor de Ana' })).toBeTruthy();
    expect(llamadas).toHaveLength(0);
  });

  it('muestra el 409 otra_administradora con su texto', async () => {
    respuesta = 409;
    const alReiniciar = abrir();
    fireEvent.change(screen.getByLabelText('Motivo'), { target: { value: MOTIVO } });
    fireEvent.change(screen.getByLabelText('Canal de verificación'), {
      target: { value: 'oficio' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Sí, reiniciar' }));
    expect((await screen.findByRole('alert')).textContent).toBe(
      'Hay otra administradora activa: ella puede reiniciarlo desde su panel.',
    );
    expect(alReiniciar).not.toHaveBeenCalled();
  });

  it('en inglés usa el catálogo en inglés', async () => {
    envolver(
      <ReinicioFactor
        municipalidadId="m-1"
        administradora={{ id: 'a-1', nombre: 'Ana' }}
        alReiniciar={vi.fn()}
      />,
      'en',
    );
    expect(screen.getByRole('button', { name: 'Reset the two-factor of Ana' })).toBeTruthy();
  });
});

describe('Ficha con el botón de reinicio', () => {
  const ficha = (adm: { id: string; estado: string }[]) =>
    vi.stubGlobal('fetch', async (entrada: RequestInfo | URL) =>
      String(entrada).endsWith('/auditoria')
        ? new Response('{"entradas":[],"siguiente":null}')
        : new Response(
            JSON.stringify({
              id: 'm-1',
              nombre: 'Municipalidad Demo Norte',
              pais: 'pe',
              demostracion: false,
              administradoras: adm.map((a) => ({
                ...a,
                nombre: a.id,
                correo: `${a.id}@demo.example`,
              })),
            }),
          ),
    );
  const mostrar = async () => {
    envolver(<Ficha id="m-1" />);
    await screen.findByRole('heading', { name: 'Municipalidad Demo Norte' });
  };

  it('el botón aparece solo con una administradora activa', async () => {
    ficha([{ id: 'a-1', estado: 'activo' }]);
    await mostrar();
    expect(screen.getAllByRole('button', { name: /Reiniciar el doble factor de/ })).toHaveLength(1);
  });

  it.each([
    ['sin administradoras', []],
    ['solo invitada', [{ id: 'a-1', estado: 'invitado' }]],
    [
      'dos activas',
      [
        { id: 'a-1', estado: 'activo' },
        { id: 'a-2', estado: 'activo' },
      ],
    ],
    ['una de baja', [{ id: 'a-1', estado: 'de_baja' }]],
  ])('no aparece %s', async (_caso, adm) => {
    ficha(adm);
    await mostrar();
    expect(screen.queryByRole('button', { name: /Reiniciar el doble factor de/ })).toBeNull();
  });
});

describe('alta tras el reinicio del factor (FR-010, 010)', () => {
  it('FR-010: en su siguiente ingreso la administradora ve el QR y la clave, como en un primer ingreso', async () => {
    vi.stubGlobal(
      'fetch',
      async () =>
        new Response(JSON.stringify({ paso: 'configurar', secreto: 'JBSWY3DPEHPK3PXP' }), {
          status: 202,
        }),
    );
    envolver(<Entrar onSesion={vi.fn()} />);
    fireEvent.change(screen.getByLabelText('Correo'), { target: { value: 'ana@demo.example' } });
    fireEvent.change(screen.getByLabelText('Contraseña'), { target: { value: 'temporal' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }));
    expect(await screen.findByRole('img', { name: /QR/ })).toBeTruthy();
    expect(screen.getByText('JBSW Y3DP EHPK 3PXP')).toBeTruthy();
  });
});
