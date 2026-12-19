// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { crearI18n, type Idioma } from '../i18n/index.js';
import { CLAVE_CASO_ANTERIOR, DetalleCaso } from './DetalleCaso.js';
import type { CasoConsultado, RespuestaVista } from './mis-casos.js';

/** T073: reaccionar, caso cerrado de solo lectura y pregunta nueva (006 FR-010, FR-012). */

const CODIGO = 'ABCD-EFGH-JKMN';
const respondido: CasoConsultado = {
  estado: 'respondido',
  pregunta: '¿Hasta cuándo?',
  obraCui: '1234567',
  respuesta: {
    id: '00000000-0000-4000-8000-0000000000b1',
    texto: 'Hasta fin de mes.',
    idioma: 'es',
    aprobadaEn: '2026-12-15T15:00:00Z',
    puedeReaccionar: true,
  },
};

function montar(idioma: Idioma, caso: CasoConsultado, ejecutar: typeof fetch) {
  return render(
    <I18nextProvider i18n={crearI18n(idioma)}>
      <DetalleCaso caso={caso} codigo={CODIGO} ejecutar={ejecutar} />
    </I18nextProvider>,
  );
}

const responder = (cuerpo: unknown, status = 200) =>
  vi.fn(async () => new Response(JSON.stringify(cuerpo), { status })) as unknown as typeof fetch;

afterEach(cleanup);

describe('DetalleCaso', () => {
  it('FR-012: "No me sirvió" manda el código en el cuerpo y muestra "Una persona revisará tu caso"', async () => {
    const ejecutar = responder({ estado: 'atencion_personal', obraCui: '1234567' });
    montar('es', respondido, ejecutar);
    fireEvent.click(screen.getByRole('button', { name: 'No me sirvió' }));
    expect(await screen.findByText('Una persona revisará tu caso')).toBeTruthy();
    const [url, init] = (ejecutar as unknown as ReturnType<typeof vi.fn>).mock.calls[0] as [
      string,
      RequestInit,
    ];
    expect(url).toBe('/api/v1/casos/reaccion');
    expect(url).not.toContain(CODIGO);
    expect(JSON.parse(String(init.body))).toEqual({ codigo: CODIGO, reaccion: 'no_me_sirvio' });
    expect(screen.queryByRole('button', { name: 'Me sirvió' })).toBeNull();
  });

  it('FR-010: "Me sirvió" cierra el caso, queda de solo lectura y ofrece una pregunta nueva', async () => {
    montar('es', respondido, responder({ estado: 'cerrado', obraCui: '1234567' }));
    fireEvent.click(screen.getByRole('button', { name: 'Me sirvió' }));
    expect(await screen.findByText('Caso cerrado')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'No me sirvió' })).toBeNull();
    expect(screen.getByText('Este caso está cerrado. Ya no se puede cambiar.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Hacer una pregunta nueva' }));
    expect(sessionStorage.getItem(CLAVE_CASO_ANTERIOR)).toBe(CODIGO);
    expect(window.location.pathname).toBe('/obras/1234567/preguntar');
    expect(window.location.href).not.toContain(CODIGO);
  });

  it('FR-012: sin puedeReaccionar no hay botones', () => {
    const sin = {
      ...respondido,
      respuesta: { ...(respondido.respuesta as RespuestaVista), puedeReaccionar: false },
    };
    montar('es', sin, responder({}));
    expect(screen.queryByRole('button', { name: 'Me sirvió' })).toBeNull();
  });

  it('FR-012: si el caso ya no admite la reacción (409) lo dice', async () => {
    montar('es', respondido, responder({ codigo: 'no_disponible' }, 409));
    fireEvent.click(screen.getByRole('button', { name: 'Me sirvió' }));
    await waitFor(() =>
      expect(screen.getByRole('alert').textContent).toBe('Este caso ya no admite esa respuesta.'),
    );
  });

  it('FR-010: en inglés los botones usan el catálogo en.ts', () => {
    montar('en', respondido, responder({}));
    expect(screen.getByRole('button', { name: 'It helped' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'It did not help' })).toBeTruthy();
  });
});
