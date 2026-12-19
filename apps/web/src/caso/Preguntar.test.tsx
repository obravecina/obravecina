// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { crearI18n } from '../i18n/index.js';
import { CLAVE_CASO_ANTERIOR } from './DetalleCaso.js';
import { Preguntar } from './Preguntar.js';

/** T076: el formulario no pide contacto y el caso se sigue con el código (006 FR-011). */

afterEach(() => {
  cleanup();
  sessionStorage.clear();
});

function abrirFormulario(ejecutar: typeof fetch) {
  render(
    <I18nextProvider i18n={crearI18n('es')}>
      <Preguntar cui="1234567" ejecutar={ejecutar} />
    </I18nextProvider>,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Consulta' }));
}

describe('Preguntar sin contacto', () => {
  it('FR-011: el formulario solo tiene el cuadro de la pregunta y explica el código', () => {
    abrirFormulario(vi.fn() as unknown as typeof fetch);
    expect(screen.getAllByRole('textbox')).toHaveLength(1);
    for (const tipo of ['email', 'tel']) {
      expect(document.querySelector(`input[type="${tipo}"]`)).toBeNull();
    }
    expect(document.querySelector('input[name*="correo" i], input[name*="celular" i]')).toBeNull();
    expect(screen.getByText(/No te pedimos ningún dato de contacto/)).toBeTruthy();
    expect(screen.getByText(/código/)).toBeTruthy();
  });

  it('FR-011 FR-012: el envío lleva solo la obra, la vía, la pregunta y el token, y el enlace anterior si lo hay', async () => {
    sessionStorage.setItem(CLAVE_CASO_ANTERIOR, 'ABCD-EFGH-JKMN');
    const ejecutar = vi.fn(
      async () => new Response('{}', { status: 400 }),
    ) as unknown as typeof fetch;
    abrirFormulario(ejecutar);
    expect(screen.getByText('Esta pregunta continúa el caso ABCD-EFGH-JKMN.')).toBeTruthy();
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Otra duda' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enviar pregunta' }));
    await screen.findByRole('alert');
    const [, init] = (ejecutar as unknown as ReturnType<typeof vi.fn>).mock.calls.find(
      (c) => (c as [string])[0] === '/api/v1/casos',
    ) as [string, RequestInit];
    expect(Object.keys(JSON.parse(String(init.body))).sort()).toEqual([
      'casoAnteriorCodigo',
      'obraCui',
      'pregunta',
      'tokenDispositivo',
      'via',
    ]);
  });
});
