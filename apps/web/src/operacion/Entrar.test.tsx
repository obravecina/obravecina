// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { crearI18n } from '../i18n/index.js';
import { Entrar } from './Entrar.js';

/** FR-001, FR-021; US1-2: el primer ingreso pide contraseña, TOTP y que se guarden los códigos. */

type Respuesta = { status: number; cuerpo: unknown };
let respuestas: Respuesta[] = [];
let pedidos: { url: string; cuerpo: Record<string, unknown> }[] = [];

beforeEach(() => {
  respuestas = [];
  pedidos = [];
  window.history.replaceState(null, '', '/operacion/entrar');
  vi.stubGlobal('fetch', async (entrada: RequestInfo | URL, init?: RequestInit) => {
    pedidos.push({ url: String(entrada), cuerpo: JSON.parse(String(init?.body ?? '{}')) });
    const r = respuestas.shift() ?? { status: 500, cuerpo: {} };
    return new Response(JSON.stringify(r.cuerpo), { status: r.status });
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const SESION = {
  operadorId: 'op-1',
  nombre: 'Operación demo',
  venceEn: '2026-12-16T00:00:00Z',
  avisos: [],
};

function montar(onSesion = vi.fn()) {
  render(
    <I18nextProvider i18n={crearI18n('es')}>
      <Entrar onSesion={onSesion} />
    </I18nextProvider>,
  );
  return onSesion;
}

function escribir(etiqueta: RegExp | string, valor: string) {
  fireEvent.change(screen.getByLabelText(etiqueta), { target: { value: valor } });
}

describe('primer ingreso del operador (T057)', () => {
  it('pide correo y contraseña, con etiquetas, y todavía no el código', () => {
    montar();
    expect(screen.getByLabelText('Correo')).toBeTruthy();
    expect(screen.getByLabelText('Contraseña')).toBeTruthy();
    expect(screen.queryByLabelText('Código de 6 dígitos')).toBeNull();
  });

  it('contraseña → secreto TOTP → código → guardar los códigos → recién entonces el inicio', async () => {
    const onSesion = montar();
    respuestas.push({ status: 202, cuerpo: { paso: 'configurar', secreto: 'JBSWY3DPEHPK3PXP' } });
    escribir('Correo', 'operador@demo.example');
    escribir('Contraseña', 'temporal');
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }));

    expect(await screen.findByText('JBSW Y3DP EHPK 3PXP')).toBeTruthy();
    expect(await screen.findByRole('img', { name: /QR/ })).toBeTruthy();
    expect(pedidos[0]?.url).toBe('/api/v1/operacion/sesion');
    expect(onSesion).not.toHaveBeenCalled();

    respuestas.push({ status: 200, cuerpo: { ...SESION, codigos: ['aaaa-1111', 'bbbb-2222'] } });
    escribir('Código de 6 dígitos', '123456');
    fireEvent.click(screen.getByRole('button', { name: 'Entrar' }));

    expect(await screen.findByText('aaaa-1111')).toBeTruthy();
    expect(pedidos[1]?.cuerpo).toMatchObject({
      correo: 'operador@demo.example',
      contrasena: 'temporal',
      codigo: '123456',
    });
    // Con los códigos a la vista todavía no hay sesión en la pantalla.
    expect(onSesion).not.toHaveBeenCalled();
    const seguir = screen.getByRole('button', { name: 'Continuar al panel' }) as HTMLButtonElement;
    expect(seguir.disabled).toBe(true);
    fireEvent.click(screen.getByLabelText('Ya guardé mis códigos de recuperación'));
    expect(seguir.disabled).toBe(false);
    fireEvent.click(seguir);
    expect(onSesion).toHaveBeenCalledOnce();
    expect(onSesion.mock.calls[0]?.[0]).toMatchObject({ operadorId: 'op-1' });
  });

  it('FR-010: tras la 202 de configurar aparecen la clave manual y el campo del código', async () => {
    montar();
    respuestas.push({ status: 202, cuerpo: { paso: 'configurar', secreto: 'JBSWY3DPEHPK3PXP' } });
    escribir('Correo', 'operador@demo.example');
    escribir('Contraseña', 'temporal');
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }));
    expect(await screen.findByText('¿No puedes escanear?')).toBeTruthy();
    expect(screen.getByLabelText('Código de 6 dígitos')).toBeTruthy();
  });

  it('una persona que ya configuró su factor pasa directo al inicio', async () => {
    const onSesion = montar();
    respuestas.push({ status: 202, cuerpo: { paso: 'codigo' } });
    escribir('Correo', 'operador@demo.example');
    escribir('Contraseña', 'secreto');
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }));
    await screen.findByLabelText('Código de 6 dígitos');
    respuestas.push({ status: 200, cuerpo: SESION });
    escribir('Código de 6 dígitos', '654321');
    fireEvent.click(screen.getByRole('button', { name: 'Entrar' }));
    await waitFor(() => expect(onSesion).toHaveBeenCalledOnce());
  });

  it('el enlace de primer ingreso llena el correo y la clave y los quita de la barra de direcciones', () => {
    window.history.replaceState(
      null,
      '',
      '/operacion/entrar#correo=op%40demo.example&clave=abc123',
    );
    montar();
    expect((screen.getByLabelText('Correo') as HTMLInputElement).value).toBe('op@demo.example');
    expect((screen.getByLabelText('Contraseña') as HTMLInputElement).value).toBe('abc123');
    expect(window.location.hash).toBe('');
  });

  it('credenciales inválidas muestran un aviso en el idioma del catálogo', async () => {
    montar();
    respuestas.push({ status: 401, cuerpo: {} });
    escribir('Correo', 'operador@demo.example');
    escribir('Contraseña', 'mal');
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }));
    expect((await screen.findByRole('alert')).textContent).toBe(
      'Revisa el correo, la contraseña y el código.',
    );
  });
});
