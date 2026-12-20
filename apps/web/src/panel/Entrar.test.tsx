// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { crearI18n } from '../i18n/index.js';
import { Entrar } from './Entrar.js';

/** FR-010, FR-011 (010): el alta del segundo factor del panel usa AltaTotp con el correo escrito. */

let respuestas: { status: number; cuerpo: unknown }[] = [];

beforeEach(() => {
  respuestas = [];
  vi.stubGlobal('fetch', async () => {
    const r = respuestas.shift() ?? { status: 500, cuerpo: {} };
    return new Response(JSON.stringify(r.cuerpo), { status: r.status });
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('/panel/entrar: alta del doble factor (FR-010, FR-011)', () => {
  it('FR-011: tras la 202 de configurar muestra el QR, la clave agrupada y el campo de 6 dígitos', async () => {
    render(
      <I18nextProvider i18n={crearI18n('es')}>
        <Entrar onSesion={vi.fn()} />
      </I18nextProvider>,
    );
    respuestas.push({ status: 202, cuerpo: { paso: 'configurar', secreto: 'JBSWY3DPEHPK3PXP' } });
    fireEvent.change(screen.getByLabelText('Correo electrónico'), {
      target: { value: 'ana+obra@demo.example' },
    });
    fireEvent.change(screen.getByLabelText('Contraseña'), { target: { value: 'temporal' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }));

    expect(await screen.findByRole('img', { name: /QR/ })).toBeTruthy();
    expect(screen.getByText('JBSW Y3DP EHPK 3PXP')).toBeTruthy();
    await waitFor(() => expect(screen.getByLabelText('Código de 6 dígitos')).toBeTruthy());
    expect(screen.getByRole('button', { name: 'Copiar clave' })).toBeTruthy();
  });
});
