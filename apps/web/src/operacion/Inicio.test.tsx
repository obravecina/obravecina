// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { afterEach, describe, expect, it } from 'vitest';
import { crearI18n } from '../i18n/index.js';
import { Inicio } from './Inicio.js';

afterEach(cleanup);

describe('Inicio de /operacion: accesos', () => {
  it('apunta a operadores, municipalidades, configuración y auditoría', () => {
    render(
      <I18nextProvider i18n={crearI18n('es')}>
        <Inicio
          sesion={{
            operadorId: 'op-1',
            nombre: 'Uno',
            venceEn: '2026-12-15T16:00:00Z',
            avisos: [],
          }}
        />
      </I18nextProvider>,
    );
    const enlaces = Object.fromEntries(
      screen.getAllByRole('link').map((a) => [a.textContent, a.getAttribute('href')]),
    );
    expect(enlaces).toEqual({
      Operadores: '/operacion/operadores',
      Municipalidades: '/operacion/municipalidades',
      'Configuración de la instalación': '/operacion/configuracion',
      Auditoría: '/operacion/auditoria',
    });
  });
});
