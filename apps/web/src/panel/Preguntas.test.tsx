// @vitest-environment happy-dom
import { cleanup, render, screen, fireEvent, within } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { vi, expect, it, afterEach } from 'vitest';
import { crearI18n } from '../i18n/index.js';
import { Preguntas } from './Preguntas.js';
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
function abrir(rol: 'lectura' | 'administracion') {
  const totales = {
    porEstado: { abierto: 3 },
    derivadosPorBarrera: { boton: 2, lista: 1, indeterminado: 1 },
    vencidos: 1,
  };
  const base = {
    id: 'a',
    via: 'denuncia',
    marca: 'sensible',
    pregunta: 'Pregunta A',
    idioma: 'es',
    estado: 'respondido',
    creadoEn: '2026-12-22T10:00:00Z',
  };
  const cola = [
    base,
    {
      ...base,
      id: 'b',
      via: 'emergencia',
      pregunta: 'Pregunta B',
      idioma: 'en',
      estado: 'abierto',
      requierePersona: true,
    },
  ];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => Response.json(url.endsWith('totales') ? totales : cola)),
  );
  render(
    <I18nextProvider i18n={crearI18n('es')}>
      <Preguntas obraId="demo" rol={rol} />
    </I18nextProvider>,
  );
}
it('FR-013 FR-014 FR-015 FR-016 FR-017 FR-018 SC-004 filtra y destaca urgentes en seis celdas', async () => {
  abrir('administracion');
  const filas = await screen.findAllByRole('listitem');
  expect(filas[0]?.children).toHaveLength(6);
  expect(filas[0]?.textContent).toContain('Emergencia');
  expect(screen.getByLabelText('Pregunta en inglés').textContent).toBe('EN');
  const denuncia = screen.getByRole('listitem', { name: /Denuncia.*Sensible/ });
  expect(within(denuncia).getByText('Denuncia')).toBeTruthy();
  expect(denuncia.querySelectorAll('.insignia-ui')).toHaveLength(1);
  for (const name of [/Atención personal.*1/, /Por atender.*1/, /Todos.*2/]) {
    fireEvent.click(screen.getByRole('button', { name }));
    expect(screen.getAllByRole('listitem')).toHaveLength(name.source.startsWith('Todos') ? 2 : 1);
  }
});
it('FR-013 FR-014 lectura solo consulta los tres totales', async () => {
  abrir('lectura');
  await screen.findByText('Derivados');
  expect(screen.getAllByRole('definition').map((x) => x.textContent)).toEqual(['3', '4', '1']);
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole('button')).toBeNull();
});
