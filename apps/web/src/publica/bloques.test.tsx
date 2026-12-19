// @vitest-environment happy-dom
import { cleanup, render, screen, within } from '@testing-library/react';
import type { ReactElement } from 'react';
import { I18nextProvider } from 'react-i18next';
import { afterEach, describe, expect, it } from 'vitest';
import { crearI18n, type Idioma } from '../i18n/index.js';
import { Animo } from './Animo.js';
import { PreguntasFrecuentes } from './PreguntasFrecuentes.js';
import { Respuestas } from './Respuestas.js';
import type { ResultadoWeb } from './tipos.js';

/**
 * 007 US2: ánimo, temas, respuestas y preguntas frecuentes (FR-004, FR-005, FR-014, SC-005).
 * La revisión axe de la página se hace en el recorrido de navegador; aquí se comprueba la
 * estructura accesible (títulos, listas con nombre, idioma del texto y nada de cifras con pocas
 * opiniones).
 */
afterEach(cleanup);

const CON_CIFRAS: ResultadoWeb = {
  ventana: 'ultimas_4_semanas',
  base: 25,
  pocasOpiniones: false,
  promedio: 4.2,
  distribucion: [1, 2, 3, 9, 10],
  temasTop: [
    { tema: 'Ruido', cantidad: 9 },
    { tema: 'Polvo', cantidad: 5 },
  ],
};

const POCAS: ResultadoWeb = {
  ventana: 'ultimas_4_semanas',
  base: 6,
  pocasOpiniones: true,
  promedio: null,
  distribucion: null,
  temasTop: null,
};

function ver(elemento: ReactElement, idioma: Idioma = 'es') {
  return render(<I18nextProvider i18n={crearI18n(idioma)}>{elemento}</I18nextProvider>);
}

describe('FR-004, SC-006: ánimo del barrio', () => {
  it('con 25 opiniones muestra promedio, distribución, temas y la base', () => {
    ver(<Animo resultado={CON_CIFRAS} nivel={2} />);
    expect(
      screen.getByRole('heading', { level: 2, name: 'Cómo se siente el barrio' }),
    ).toBeTruthy();
    expect(screen.getByText('25 opiniones en las últimas 4 semanas')).toBeTruthy();
    expect(screen.getByText('Promedio: 4.2 de 5')).toBeTruthy();
    const distribucion = screen.getByRole('list', { name: 'Calificaciones' });
    expect(within(distribucion).getAllByRole('listitem')).toHaveLength(5);
    expect(screen.getByText('5 estrellas: 10')).toBeTruthy();
    expect(screen.getByText('Ruido: 9')).toBeTruthy();
    expect(screen.queryByText('Todavía hay pocas opiniones')).toBeNull();
  });

  it('con 6 opiniones dice «Todavía hay pocas opiniones» y no muestra ninguna cifra', () => {
    const { container } = ver(<Animo resultado={POCAS} nivel={2} />);
    expect(screen.getByText('Todavía hay pocas opiniones')).toBeTruthy();
    expect(container.textContent).not.toMatch(/\d/);
    expect(screen.queryByRole('list')).toBeNull();
  });

  it('un punto usa un título de nivel 4 y su propio nombre de región', () => {
    ver(<Animo resultado={CON_CIFRAS} nivel={4} />, 'en');
    expect(
      screen.getByRole('heading', { level: 4, name: 'How the neighborhood feels' }),
    ).toBeTruthy();
    expect(screen.getByText('25 opinions in the last 4 weeks')).toBeTruthy();
    expect(screen.getByRole('region', { name: 'At this point' })).toBeTruthy();
  });
});

describe('FR-005, FR-014: respuestas', () => {
  const respuestas = [
    {
      id: 'a',
      publicadaEn: '2026-12-10T15:00:00.000Z',
      texto: { texto: 'Ya se riega la calle.', idioma: 'es' as const, etiqueta: null },
    },
    {
      id: 'b',
      publicadaEn: '2026-12-01T15:00:00.000Z',
      texto: { texto: 'Se puso un cerco.', idioma: 'es' as const, etiqueta: null },
    },
  ];

  it('las muestra en el orden recibido, firmadas por la municipalidad, sin comentarios', () => {
    ver(<Respuestas respuestas={respuestas} municipalidad="Municipalidad de Demostración" />);
    expect(screen.getByRole('heading', { level: 2, name: 'Nos dijeron, hicimos' })).toBeTruthy();
    const items = screen.getAllByRole('listitem');
    expect(items).toHaveLength(2);
    expect(items[0]?.textContent).toContain('Ya se riega la calle.');
    expect(items[1]?.textContent).toContain('Se puso un cerco.');
    expect(screen.getAllByText('Firmado por Municipalidad de Demostración')).toHaveLength(2);
    expect(screen.getByText('Publicada el 10 de diciembre de 2026')).toBeTruthy();
  });

  it('en inglés sin traducción aprobada muestra «Published in Spanish» y marca el texto como español', () => {
    ver(
      <Respuestas
        respuestas={[
          {
            id: 'a',
            publicadaEn: '2026-12-10T15:00:00.000Z',
            texto: {
              texto: 'Ya se riega la calle.',
              idioma: 'es',
              etiqueta: 'publicado_en_espanol',
            },
          },
        ]}
        municipalidad="Demo"
      />,
      'en',
    );
    expect(screen.getByText('Published in Spanish')).toBeTruthy();
    expect(screen.getByText('Ya se riega la calle.').getAttribute('lang')).toBe('es');
    expect(screen.getByText('Signed by Demo')).toBeTruthy();
  });

  it('una traducción aprobada lo dice y no marca español', () => {
    ver(
      <Respuestas
        respuestas={[
          {
            id: 'a',
            publicadaEn: '2026-12-10T15:00:00.000Z',
            texto: {
              texto: 'The street is watered.',
              idioma: 'en',
              etiqueta: 'traduccion_aprobada',
            },
          },
        ]}
        municipalidad="Demo"
      />,
      'en',
    );
    expect(screen.getByText('Translation approved by the municipality')).toBeTruthy();
    expect(screen.queryByText('Published in Spanish')).toBeNull();
  });

  it('sin respuestas no pinta la sección', () => {
    const { container } = ver(<Respuestas respuestas={[]} municipalidad="Demo" />);
    expect(container.innerHTML).toBe('');
  });
});

describe('FR-015: preguntas frecuentes', () => {
  it('muestra cada pregunta con su respuesta y la nota de idioma', () => {
    ver(
      <PreguntasFrecuentes
        preguntas={[
          {
            id: 'q1',
            pregunta: {
              texto: '¿Hasta cuándo dura?',
              idioma: 'es',
              etiqueta: 'publicado_en_espanol',
            },
            respuesta: { texto: 'Hasta marzo.', idioma: 'es', etiqueta: 'publicado_en_espanol' },
          },
        ]}
      />,
      'en',
    );
    expect(
      screen.getByRole('heading', { level: 2, name: 'Frequently asked questions' }),
    ).toBeTruthy();
    expect(screen.getByText('¿Hasta cuándo dura?').getAttribute('lang')).toBe('es');
    expect(screen.getByText('Hasta marzo.')).toBeTruthy();
    expect(screen.getByText('Published in Spanish')).toBeTruthy();
  });

  it('sin preguntas no pinta la sección', () => {
    const { container } = ver(<PreguntasFrecuentes preguntas={[]} />);
    expect(container.innerHTML).toBe('');
  });
});
