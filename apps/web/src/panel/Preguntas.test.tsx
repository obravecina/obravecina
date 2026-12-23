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
  expect(denuncia.children[0]?.querySelectorAll('.insignia-ui')).toHaveLength(1);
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

function abrirTriage(lang: 'es' | 'en') {
  const fecha = (dias: number) => new Date(Date.now() - dias * 86400000).toISOString();
  const cola = ['listo', 'ficha_disponible', 'sin'].map((borrador, i) => ({
    id: String(i),
    via: 'consulta',
    marca: null,
    idioma: lang,
    pregunta: 'Demo',
    estado: i === 2 ? 'respondido' : 'abierto',
    creadoEn: fecha(9),
    venceEn: i === 2 ? null : fecha(4),
    vencido: i !== 2,
    borrador,
  }));
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) =>
      Response.json(
        url.endsWith('totales')
          ? {
              porEstado: { abierto: 2 },
              derivadosPorBarrera: { boton: 0, lista: 0, indeterminado: 0 },
              vencidos: 2,
            }
          : cola,
      ),
    ),
  );
  render(
    <I18nextProvider i18n={crearI18n(lang)}>
      <Preguntas obraId="demo" rol="administracion" />
    </I18nextProvider>,
  );
}
it.each(['es', 'en'] as const)(
  'FR-013 FR-014 FR-017 FR-018 FR-019 SC-003 seis celdas con fecha accesible en %s',
  async (lang) => {
    abrirTriage(lang);
    const filas = await screen.findAllByRole('listitem');
    const nombre =
      lang === 'es'
        ? /Recibida hace 9 días.*Vencida hace 4 días/
        : /Received 9 days ago.*Overdue by 4 days/;
    expect(screen.getAllByRole('listitem', { name: nombre })).toHaveLength(2);
    expect(filas[0]?.children).toHaveLength(6);
    expect(filas[0]?.children[4]?.textContent).toMatch(nombre);
    expect(filas[0]?.children[4]?.querySelector('svg')).toBeTruthy();
    expect(filas[2]?.children[4]?.querySelector('svg')).toBeNull();
  },
);
it.each(['es', 'en'] as const)(
  'FR-016 FR-018 FR-019 SC-006 T023 distingue disponibilidad y respuesta en %s',
  async (lang) => {
    abrirTriage(lang);
    const filas = await screen.findAllByRole('listitem');
    const etiquetas =
      lang === 'es'
        ? ['Borrador IA listo', 'Ficha disponible', 'Sin borrador']
        : ['AI draft ready', 'Fact sheet available', 'No draft'];
    const ayuda =
      lang === 'es'
        ? 'La obra tiene ficha oficial; aún sin borrador de IA'
        : 'The project has an official fact sheet; no AI draft yet';
    etiquetas.forEach((texto, i) => {
      const chip = filas[i]?.children[2]?.querySelector('.insignia-ui');
      expect(chip?.textContent).toBe(texto);
      expect(chip?.textContent).not.toMatch(
        /Ficha oficial|respondido|official fact sheet|answered/i,
      );
      expect(filas[i]?.getAttribute('aria-label')).toContain(texto);
      if (i === 1) {
        expect(chip?.getAttribute('aria-label')).toBe(ayuda);
        expect(chip?.getAttribute('title')).toBe(ayuda);
      }
    });
  },
);
