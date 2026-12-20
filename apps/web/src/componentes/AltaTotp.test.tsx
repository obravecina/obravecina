// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { crearI18n } from '../i18n/index.js';
import { AltaTotp, claveAgrupada, uriTotp } from './AltaTotp.js';

/** FR-011 a FR-013, principio I (010): alta del segundo factor con QR y clave manual. */

const biblioteca = vi.hoisted(() => ({ encode: vi.fn(), real: undefined as unknown }));
const encode = biblioteca.encode;
vi.mock('uqr', async (original) => {
  const real = await original<typeof import('uqr')>();
  biblioteca.real = real.encode;
  return { ...real, encode };
});

// Clave ficticia de prueba (no corresponde a ninguna cuenta).
const SECRETO = 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP';
const CORREO = 'Ana.Pérez+obra@Demo.example';

const montar = (correo = CORREO, secreto = SECRETO, idioma: 'es' | 'en' = 'es') =>
  render(
    <I18nextProvider i18n={crearI18n(idioma)}>
      <AltaTotp correo={correo} secreto={secreto} />
    </I18nextProvider>,
  );

beforeEach(async () => {
  await import('uqr');
  encode.mockReset();
  encode.mockImplementation(biblioteca.real as (...args: unknown[]) => unknown);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  encode.mockReset();
});

describe('AltaTotp: URI y QR (FR-011)', () => {
  it('FR-011: la URI es otpauth con el correo codificado (+, mayúsculas y tildes)', () => {
    expect(uriTotp(CORREO, SECRETO)).toBe(
      `otpauth://totp/ObraVecina:Ana.P%C3%A9rez%2Bobra%40Demo.example?secret=${SECRETO}&issuer=ObraVecina`,
    );
    expect(uriTotp('  uno@demo.example ', 'ABCD')).toBe(
      'otpauth://totp/ObraVecina:uno%40demo.example?secret=ABCD&issuer=ObraVecina',
    );
  });

  it('FR-011: el QR codifica esa URI (ecc M, margen de 4) y es un SVG de 200 × 200 con rol img', async () => {
    montar();
    const qr = await screen.findByRole('img', { name: 'Código QR para tu app autenticadora' });
    expect(qr.tagName.toLowerCase()).toBe('svg');
    expect(qr.getAttribute('width')).toBe('200');
    expect(qr.getAttribute('height')).toBe('200');
    expect(encode).toHaveBeenCalledWith(uriTotp(CORREO, SECRETO), { ecc: 'M', border: 4 });
    // Margen blanco: fondo que cubre todo el lienzo y módulos en un solo trazo.
    const lienzo = qr.getAttribute('viewBox')?.split(' ').map(Number) ?? [];
    const fondo = qr.querySelector('rect.qr-fondo');
    expect(fondo?.getAttribute('width')).toBe(String(lienzo[2]));
    expect(qr.querySelectorAll('path.qr-modulos')).toHaveLength(1);
    // Los 4 módulos de margen quedan vacíos: ningún trazo empieza en la banda exterior.
    const d = qr.querySelector('path.qr-modulos')?.getAttribute('d') ?? '';
    const origenes = [...d.matchAll(/M(\d+) (\d+)h/g)].map((m) => [Number(m[1]), Number(m[2])]);
    expect(origenes.length).toBeGreaterThan(0);
    for (const [x, y] of origenes) {
      expect(Math.min(x ?? 0, y ?? 0)).toBeGreaterThanOrEqual(4);
      expect(Math.max(x ?? 0, y ?? 0)).toBeLessThan((lienzo[2] ?? 0) - 4);
    }
  });

  it('FR-011: el aria-label del QR sale del catálogo en inglés', async () => {
    montar(CORREO, SECRETO, 'en');
    expect(
      await screen.findByRole('img', { name: 'QR code for your authenticator app' }),
    ).toBeTruthy();
  });
});

describe('AltaTotp: clave manual (FR-012)', () => {
  it('FR-012: <details> muestra la clave en grupos de 4 y su aria-label la lee por grupos', () => {
    montar();
    expect(claveAgrupada(SECRETO)).toBe('JBSW Y3DP EHPK 3PXP JBSW Y3DP EHPK 3PXP');
    const clave = screen.getByText('JBSW Y3DP EHPK 3PXP JBSW Y3DP EHPK 3PXP');
    expect(clave.closest('details')).toBeTruthy();
    expect(clave.getAttribute('aria-label')).toMatch(/^Clave de configuración: J B S W, Y 3 D P,/);
    expect(screen.getByText('¿No puedes escanear?').tagName.toLowerCase()).toBe('summary');
  });

  it('FR-012: Copiar escribe la clave sin espacios y anuncia el éxito', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    montar();
    fireEvent.click(screen.getByRole('button', { name: 'Copiar clave' }));
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe('Clave copiada'));
    expect(writeText).toHaveBeenCalledWith(SECRETO);
  });

  it('FR-012: si el portapapeles falla, anuncia el error y la clave sigue visible', async () => {
    vi.stubGlobal('navigator', {
      ...navigator,
      clipboard: { writeText: vi.fn().mockRejectedValue(new Error('no')) },
    });
    montar();
    fireEvent.click(screen.getByRole('button', { name: 'Copiar clave' }));
    await waitFor(() =>
      expect(screen.getByRole('status').textContent).toBe('No se pudo copiar. Cópiala a mano.'),
    );
    expect(screen.getByText('JBSW Y3DP EHPK 3PXP JBSW Y3DP EHPK 3PXP')).toBeTruthy();
  });

  it('FR-012: el texto que invita a escribir el código va después, con su espacio propio', () => {
    montar();
    expect(screen.getByText(/Luego escribe el código de 6 dígitos/).className).toContain(
      'alta-totp-despues',
    );
  });
});

describe('AltaTotp: privacidad y fallos (FR-011, principio I)', () => {
  it('no hay ningún fetch ni escritura en el almacenamiento durante el alta', async () => {
    const fetchEspia = vi.fn();
    vi.stubGlobal('fetch', fetchEspia);
    const guardar = vi.spyOn(Storage.prototype, 'setItem');
    const abrirBase = vi.fn();
    vi.stubGlobal('indexedDB', { open: abrirBase });
    montar();
    await screen.findByRole('img', { name: /QR/ });
    expect(fetchEspia).not.toHaveBeenCalled();
    expect(guardar).not.toHaveBeenCalled();
    expect(abrirBase).not.toHaveBeenCalled();
    expect(window.location.href).not.toContain(SECRETO);
  });

  it('si import(uqr) falla no hay QR y <details> aparece abierto', async () => {
    encode.mockImplementation(() => {
      throw new Error('sin biblioteca');
    });
    const { container } = montar();
    await waitFor(() =>
      expect(container.querySelector('details')?.hasAttribute('open')).toBe(true),
    );
    expect(screen.queryByRole('img')).toBeNull();
    const detalle = within(container.querySelector('details') as HTMLElement);
    expect(detalle.getByRole('button', { name: 'Copiar clave' })).toBeTruthy();
  });
});
