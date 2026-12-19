// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { crearI18n, type Idioma } from '../i18n/index.js';
import { Preguntar } from './Preguntar.js';
import { listarMisCasos } from './mis-casos.js';

/**
 * T063: la pantalla de Emergencia se dibuja sin red y no guarda nada hasta que el vecino sigue
 * (006 FR-009, FR-019, D-81).
 */

function montar(idioma: Idioma, ejecutar: typeof fetch) {
  return render(
    <I18nextProvider i18n={crearI18n(idioma)}>
      <Preguntar cui="1234567" ejecutar={ejecutar} />
    </I18nextProvider>,
  );
}

const sinRed = vi.fn(async () => {
  throw new TypeError('sin red');
}) as unknown as typeof fetch;

afterEach(cleanup);

describe('Emergencia sin red', () => {
  it('FR-008: el paso 1 tiene tres botones y ningún campo de texto', () => {
    montar('es', sinRed);
    for (const nombre of ['Emergencia', 'Denuncia', 'Consulta']) {
      expect(screen.getByRole('button', { name: nombre })).toBeTruthy();
    }
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('FR-009: tocar "Emergencia" muestra los teléfonos de inmediato, con botones tel:, sin red', async () => {
    montar('es', sinRed);
    fireEvent.click(screen.getByRole('button', { name: 'Emergencia' }));
    const enlaces = screen.getAllByRole('link');
    const tel = enlaces.map((a) => a.getAttribute('href'));
    expect(tel).toEqual(expect.arrayContaining(['tel:105', 'tel:116', 'tel:106']));
    expect(screen.getByText('¿Quieres dejar una pregunta?')).toBeTruthy();
    // La red falló y la pantalla sigue en pie.
    await waitFor(() => expect(sinRed).toHaveBeenCalled());
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('FR-009: tocar "Emergencia" y salir no guarda ni envía nada', async () => {
    const llamadas: string[] = [];
    const ejecutar = (async (entrada: RequestInfo | URL, init?: RequestInit) => {
      llamadas.push(`${init?.method ?? 'GET'} ${String(entrada)}`);
      return new Response('[]', { status: 200 });
    }) as typeof fetch;
    montar('es', ejecutar);
    fireEvent.click(screen.getByRole('button', { name: 'Emergencia' }));
    fireEvent.click(screen.getByRole('button', { name: 'Volver' }));
    expect(screen.getByRole('button', { name: 'Consulta' })).toBeTruthy();
    expect(llamadas.filter((l) => l.startsWith('POST'))).toEqual([]);
    expect(await listarMisCasos()).toEqual([]);
  });

  it('FR-009: seguir lleva al formulario con el aviso de que una persona leerá el caso', () => {
    montar('es', sinRed);
    fireEvent.click(screen.getByRole('button', { name: 'Emergencia' }));
    fireEvent.click(screen.getByRole('button', { name: 'Sí, dejar una pregunta' }));
    expect(screen.getByRole('textbox')).toBeTruthy();
    expect(screen.getByText('Una persona leerá tu caso.')).toBeTruthy();
  });

  it('FR-019: "Denuncia" muestra el canal oficial de la municipalidad y el aviso', async () => {
    const ejecutar = (async () =>
      new Response(
        JSON.stringify([
          {
            tipo: 'denuncia',
            nombreEs: 'Oficina de integridad',
            nombreEn: 'Integrity office',
            enlace: 'https://example.test/denuncias',
          },
        ]),
        { status: 200 },
      )) as typeof fetch;
    montar('es', ejecutar);
    fireEvent.click(screen.getByRole('button', { name: 'Denuncia' }));
    expect(await screen.findByText('Abrir Oficina de integridad')).toBeTruthy();
    expect(screen.getByText('Una persona leerá tu caso.')).toBeTruthy();
  });

  it('FR-019: "Denuncia" sin canal configurado lo dice y deja seguir', async () => {
    montar('en', sinRed);
    fireEvent.click(screen.getByRole('button', { name: 'Report' }));
    expect(
      await screen.findByText('The municipality has not set up a reporting channel yet.'),
    ).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Leave my report here' })).toBeTruthy();
  });
});
