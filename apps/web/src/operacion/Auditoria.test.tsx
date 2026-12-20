// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { crearI18n } from '../i18n/index.js';
import { Auditoria } from './Auditoria.js';

/** FR-006, FR-021; US3-3: la auditoría muestra acción, fecha, motivo y canal. */

const REINICIO = {
  id: 'e-1',
  accion: 'administradora.factor_reiniciado',
  personaNombre: 'Uno',
  objetivoTipo: 'funcionario',
  objetivoId: 'a-1',
  motivo: 'Perdió su teléfono; verificada por llamada.',
  canalVerificacion: 'telefono_institucional',
  detalle: {},
  creadaEn: '2026-12-15T15:30:00.000Z',
};
const CREADA = {
  id: 'e-2',
  accion: 'municipalidad.creada',
  personaNombre: 'Uno',
  objetivoTipo: 'municipalidad',
  objetivoId: 'm-1',
  motivo: null,
  canalVerificacion: null,
  detalle: {},
  creadaEn: '2026-12-14T10:00:00.000Z',
};

let urls: string[] = [];
let paginas: { entradas: unknown[]; siguiente: string | null }[] = [];

beforeEach(() => {
  urls = [];
  paginas = [{ entradas: [REINICIO, CREADA], siguiente: null }];
  vi.stubGlobal('fetch', async (entrada: RequestInfo | URL) => {
    urls.push(String(entrada));
    const pagina = paginas.shift() ?? { entradas: [], siguiente: null };
    return new Response(JSON.stringify(pagina));
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const envolver = (nodo: React.ReactNode, idioma: 'es' | 'en' = 'es') =>
  render(<I18nextProvider i18n={crearI18n(idioma)}>{nodo}</I18nextProvider>);

describe('Auditoria', () => {
  it('muestra la acción, la fecha, el motivo y el canal de cada entrada', async () => {
    envolver(<Auditoria />);
    const fila = (
      await screen.findByRole('cell', { name: 'Reinicio del doble factor de una administradora' })
    ).closest('tr');
    expect(fila?.textContent).toContain('Perdió su teléfono; verificada por llamada.');
    expect(fila?.textContent).toContain('Teléfono institucional');
    expect(fila?.textContent).toContain('Uno');
    const hora = fila?.querySelector('time');
    expect(hora?.getAttribute('datetime')).toBe('2026-12-15T15:30:00.000Z');
    expect(hora?.textContent).toMatch(/2026/);
    const otra = screen.getByRole('cell', { name: 'Alta de municipalidad' }).closest('tr');
    expect(otra?.textContent).toContain('—');
  });

  it('pide la auditoría de la instalación y filtra por acción', async () => {
    envolver(<Auditoria />);
    await screen.findByRole('cell', { name: 'Alta de municipalidad' });
    expect(urls[0]).toBe('/api/v1/operacion/auditoria');
    paginas = [{ entradas: [CREADA], siguiente: null }];
    fireEvent.change(screen.getByLabelText('Filtrar por acción'), {
      target: { value: 'municipalidad.creada' },
    });
    await waitFor(() =>
      expect(urls.at(-1)).toBe('/api/v1/operacion/auditoria?accion=municipalidad.creada'),
    );
  });

  it('con una municipalidad pide solo las acciones propias y no ofrece filtro', async () => {
    envolver(<Auditoria municipalidadId="m-1" />);
    await screen.findByRole('cell', { name: 'Alta de municipalidad' });
    expect(urls[0]).toBe('/api/v1/operacion/municipalidades/m-1/auditoria');
    expect(screen.queryByLabelText('Filtrar por acción')).toBeNull();
    expect(
      screen.getByRole('heading', { name: 'Mis acciones en esta municipalidad' }),
    ).toBeTruthy();
  });

  it('«Cargar más» pide la página siguiente con su cursor', async () => {
    paginas = [
      { entradas: [REINICIO], siguiente: '50' },
      { entradas: [CREADA], siguiente: null },
    ];
    envolver(<Auditoria />);
    fireEvent.click(await screen.findByRole('button', { name: 'Cargar más' }));
    await screen.findByRole('cell', { name: 'Alta de municipalidad' });
    expect(urls[1]).toBe('/api/v1/operacion/auditoria?cursor=50');
    expect(screen.queryByRole('button', { name: 'Cargar más' })).toBeNull();
    expect(screen.getAllByRole('row')).toHaveLength(3);
  });

  it('sin entradas lo dice; en inglés usa el catálogo en inglés', async () => {
    paginas = [{ entradas: [], siguiente: null }];
    const { unmount } = envolver(<Auditoria />);
    expect(await screen.findByText('No hay entradas.')).toBeTruthy();
    unmount();
    paginas = [{ entradas: [REINICIO], siguiente: null }];
    envolver(<Auditoria />, 'en');
    expect(
      await screen.findByRole('cell', { name: 'Administrator two-factor reset' }),
    ).toBeTruthy();
    expect(screen.getByRole('cell', { name: 'Institutional phone' })).toBeTruthy();
  });
});
