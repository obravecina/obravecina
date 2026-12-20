// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { crearI18n, type Idioma } from '../i18n/index.js';
import { Inicio } from './Inicio.js';

/** 010 US3 (FR-019, SC-005): la portada lista obras reales y busca por CUI en un toque. */

const obra = (n: number, extra: Record<string, unknown> = {}) => ({
  cui: String(1000000 + n),
  nombre: `Obra ${n}`,
  estado: 'activa',
  municipalidad: 'Municipalidad de Demostración',
  demostracion: false,
  puntos: 4,
  ultimaFotoEn: '2026-12-12T15:00:00.000Z',
  generadaEn: '2026-12-19T15:00:00.000Z',
  ...extra,
});

function api(respuestas: { cuerpo?: unknown; status?: number }[]) {
  const pedidos: string[] = [];
  let i = 0;
  const ejecutar = (async (entrada: RequestInfo | URL) => {
    pedidos.push(String(entrada));
    const r = respuestas[Math.min(i++, respuestas.length - 1)];
    if (r?.status === 0) throw new TypeError('sin red');
    return new Response(JSON.stringify(r?.cuerpo ?? {}), { status: r?.status ?? 200 });
  }) as typeof fetch;
  return { ejecutar, pedidos };
}

function montar(ejecutar: typeof fetch, idioma: Idioma = 'es') {
  return render(
    <I18nextProvider i18n={crearI18n(idioma)}>
      <Inicio ejecutar={ejecutar} />
    </I18nextProvider>,
  );
}

beforeEach(() => window.history.replaceState(null, '', '/'));
afterEach(cleanup);

describe('FR-019: tarjetas de obras', () => {
  it('muestra CUI, estado, municipalidad e insignia de demostración, y pide la lista pública', async () => {
    const { ejecutar, pedidos } = api([
      {
        cuerpo: {
          obras: [obra(1, { demostracion: true }), obra(2, { estado: 'terminada' })],
          siguiente: null,
        },
      },
    ]);
    montar(ejecutar);
    expect(await screen.findByRole('heading', { name: 'Obra 1' })).toBeTruthy();
    expect(pedidos).toEqual(['/api/v1/publica/obras']);
    expect(screen.getByRole('link', { name: 'Obra 1' }).getAttribute('href')).toBe(
      '/obras/1000001',
    );
    expect(screen.getByLabelText('Código de obra 1000001')).toBeTruthy();
    expect(screen.getAllByText('Municipalidad de Demostración')).toHaveLength(2);
    expect(screen.getByText('Activa')).toBeTruthy();
    expect(screen.getByText('Terminada')).toBeTruthy();
    expect(screen.getAllByText('De demostración')).toHaveLength(1);
    expect(
      screen.getByRole('heading', { level: 1, name: 'Sigue las obras de tu barrio' }),
    ).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Ver más obras' })).toBeNull();
  });

  it('«Ver más» pide ?desde=<siguiente> y agrega las obras', async () => {
    const { ejecutar, pedidos } = api([
      { cuerpo: { obras: [obra(1)], siguiente: '1000001' } },
      { cuerpo: { obras: [obra(2)], siguiente: null } },
    ]);
    montar(ejecutar);
    fireEvent.click(await screen.findByRole('button', { name: 'Ver más obras' }));
    expect(await screen.findByRole('heading', { name: 'Obra 2' })).toBeTruthy();
    expect(pedidos[1]).toBe('/api/v1/publica/obras?desde=1000001');
    expect(screen.getByRole('heading', { name: 'Obra 1' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Ver más obras' })).toBeNull();
  });

  it('sin obras muestra el estado vacío y deja el buscador y los enlaces', async () => {
    const { ejecutar } = api([{ cuerpo: { obras: [], siguiente: null } }]);
    const { container } = montar(ejecutar);
    expect(await screen.findByText('Aún no hay obras publicadas')).toBeTruthy();
    expect(container.querySelector('.vacio')).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Buscar' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Ver el mapa' }).getAttribute('href')).toBe('/mapa');
    expect(screen.getByRole('link', { name: 'Cómo funciona' }).getAttribute('href')).toBe(
      '/como-funciona',
    );
  });

  it('sin conexión avisa y deja el buscador y los enlaces', async () => {
    const { ejecutar } = api([{ status: 0 }]);
    montar(ejecutar);
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByText(/No pudimos cargar las obras/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Buscar' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Ver el mapa' })).toBeTruthy();
  });

  it('en inglés usa el catálogo en inglés', async () => {
    const { ejecutar } = api([
      { cuerpo: { obras: [obra(1, { demostracion: true })], siguiente: null } },
    ]);
    montar(ejecutar, 'en');
    expect(await screen.findByText('Demo')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Search' })).toBeTruthy();
  });
});

describe('FR-019, SC-005: buscador por CUI', () => {
  it('un CUI válido navega a /obras/{cui} en un toque', async () => {
    const { ejecutar } = api([{ cuerpo: { obras: [], siguiente: null } }]);
    montar(ejecutar);
    await screen.findByText('Aún no hay obras publicadas');
    fireEvent.change(screen.getByLabelText(/Buscar una obra por CUI/), {
      target: { value: ' 1234567 ' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Buscar' }));
    await waitFor(() => expect(window.location.pathname).toBe('/obras/1234567'));
  });

  it('un CUI que no cumple el patrón del perfil muestra el error y no navega', async () => {
    const { ejecutar } = api([{ cuerpo: { obras: [], siguiente: null } }]);
    montar(ejecutar);
    await screen.findByText('Aún no hay obras publicadas');
    fireEvent.change(screen.getByLabelText(/Buscar una obra por CUI/), {
      target: { value: '12ab' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Buscar' }));
    expect((await screen.findByRole('alert')).textContent).toContain('CUI');
    expect(window.location.pathname).toBe('/');
  });
});
