// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { afterEach, describe, expect, it } from 'vitest';
import { crearI18n, type Idioma } from '../i18n/index.js';
import { PreguntasFrecuentes } from './PreguntasFrecuentes.js';

/** T069: la página pública de preguntas frecuentes (006 FR-023, FR-025). */

const respuesta = (datos: unknown, status = 200) =>
  (async () => new Response(JSON.stringify(datos), { status })) as typeof fetch;

function montar(idioma: Idioma, ejecutar: typeof fetch) {
  return render(
    <I18nextProvider i18n={crearI18n(idioma)}>
      <PreguntasFrecuentes cui="1234567" ejecutar={ejecutar} />
    </I18nextProvider>,
  );
}

afterEach(cleanup);

describe('PreguntasFrecuentes', () => {
  it('FR-025: en inglés, la traducción aprobada lleva su nota', async () => {
    montar(
      'en',
      respuesta([
        {
          pregunta: 'When does it end?',
          respuesta: 'In March.',
          idioma: 'en',
          traduccionAprobada: true,
        },
      ]),
    );
    expect(await screen.findByText('When does it end?')).toBeTruthy();
    expect(screen.getByText('Machine translation approved by the municipality')).toBeTruthy();
  });

  it('FR-025: en inglés, sin traducción aprobada se muestra el español y "Published in Spanish"', async () => {
    montar(
      'en',
      respuesta([
        {
          pregunta: '¿Cuándo termina?',
          respuesta: 'En marzo.',
          idioma: 'es',
          publicadaEnEspanol: true,
        },
      ]),
    );
    expect(await screen.findByText('¿Cuándo termina?')).toBeTruthy();
    expect(screen.getByText('Published in Spanish')).toBeTruthy();
  });

  it('FR-023: en español no hay notas, y una lista vacía lo dice', async () => {
    montar('es', respuesta([]));
    expect(await screen.findByText(/Todavía no hay preguntas frecuentes/)).toBeTruthy();
    expect(screen.queryByText('Published in Spanish')).toBeNull();
  });

  it('FR-016: si falla la carga, avisa con un mensaje del catálogo', async () => {
    montar('es', (async () => {
      throw new TypeError('sin red');
    }) as typeof fetch);
    expect(await screen.findByRole('alert')).toBeTruthy();
  });
});
