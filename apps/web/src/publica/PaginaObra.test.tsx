// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { crearI18n, type Idioma } from '../i18n/index.js';
import { PaginaObra } from './PaginaObra.js';

/** 007 US1: página pública de la obra (quickstart filas 1 y 15 de UI; FR-001, FR-006, FR-014). */

const clave = (n: number) => String(n).padStart(22, 'A');

const FICHA = {
  queSeConstruye: 'Mejoramiento del parque',
  ejecutor: 'Consorcio Ejemplo',
  monto: 1_250_000,
  moneda: 'PEN',
  plazoInicio: '2026-03-01',
  plazoFin: '2027-02-28',
  avancePct: 42.5,
  fuente: 'Datos de demostración',
  datosAl: '2026-12-01T17:00:00.000Z',
};

const RESULTADO = {
  base: 0,
  pocasOpiniones: true,
  promedio: null,
  distribucion: null,
  temasTop: null,
};

function vista(cambios: Record<string, unknown> = {}) {
  return {
    obra: {
      cui: 'DEMO-0001',
      nombre: 'Parque de demostración',
      estado: 'activa',
      municipalidad: 'Municipalidad de Demostración',
    },
    ficha: FICHA,
    resultado: RESULTADO,
    puntos: [
      {
        codigo: 'K7MPQ2RX',
        nombre: 'Entrada principal',
        estado: 'activo',
        resultado: RESULTADO,
        total: 2,
        ultimo: { clave: clave(2), capturadaEn: '2026-12-14T15:00:00.000Z' },
      },
      {
        codigo: 'Z3VFB6JY',
        nombre: 'Esquina del vivero',
        estado: 'inactivo',
        resultado: RESULTADO,
        total: 0,
        ultimo: null,
      },
    ],
    respuestas: [],
    preguntasFrecuentes: [],
    metas: [],
    generadaEn: '2026-12-19T15:00:00.000Z',
    ...cambios,
  };
}

const CUADROS = {
  codigo: 'K7MPQ2RX',
  total: 2,
  cuadros: [
    { clave: clave(2), capturadaEn: '2026-12-14T15:00:00.000Z' },
    { clave: clave(1), capturadaEn: '2026-12-07T15:00:00.000Z' },
  ],
};

function api(respuestas: Record<string, { status?: number; cuerpo?: unknown }>) {
  const pedidos: string[] = [];
  const ejecutar = (async (entrada: RequestInfo | URL) => {
    const url = String(entrada);
    pedidos.push(url);
    const clave = Object.keys(respuestas).find((k) => url.includes(k));
    const r = clave ? respuestas[clave] : undefined;
    return new Response(JSON.stringify(r?.cuerpo ?? {}), { status: r?.status ?? 404 });
  }) as typeof fetch;
  return { ejecutar, pedidos };
}

function montar(ejecutar: typeof fetch, idioma: Idioma = 'es', cui = 'DEMO-0001') {
  return render(
    <I18nextProvider i18n={crearI18n(idioma)}>
      <PaginaObra cui={cui} ejecutar={ejecutar} />
    </I18nextProvider>,
  );
}

beforeEach(() => {
  window.matchMedia = ((q: string) => ({
    matches: q.includes('prefers-reduced-motion'),
    media: q,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    onchange: null,
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
});
afterEach(cleanup);

describe('010 FR-018: franja de demostración', () => {
  const conDemostracion = (demostracion: boolean) =>
    vista({
      obra: {
        cui: 'DEMO-0001',
        nombre: 'Parque de demostración',
        estado: 'activa',
        municipalidad: 'Municipalidad de Demostración',
        demostracion,
      },
    });

  it('solo con obra.demostracion = true: role="note" con el texto del catálogo', async () => {
    const { ejecutar } = api({ '/publica/obras/': { status: 200, cuerpo: conDemostracion(true) } });
    montar(ejecutar);
    await screen.findByRole('heading', { name: 'Parque de demostración' });
    const franja = screen.getByRole('note');
    expect(franja.textContent).toBe('Municipalidad de demostración · datos ficticios');
    // Va arriba del h1.
    const h1 = screen.getByRole('heading', { level: 1 });
    expect(franja.compareDocumentPosition(h1) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('en inglés usa el texto en inglés', async () => {
    const { ejecutar } = api({ '/publica/obras/': { status: 200, cuerpo: conDemostracion(true) } });
    montar(ejecutar, 'en');
    await screen.findByRole('heading', { name: 'Parque de demostración' });
    expect(screen.getByRole('note').textContent).toBe('Demo municipality · fictional data');
  });

  it('sin el campo o con false no aparece', async () => {
    for (const cuerpo of [conDemostracion(false), vista()]) {
      const { ejecutar } = api({ '/publica/obras/': { status: 200, cuerpo } });
      const { unmount } = montar(ejecutar);
      await screen.findByRole('heading', { name: 'Parque de demostración' });
      expect(screen.queryByRole('note')).toBeNull();
      unmount();
    }
  });
});

describe('FR-001, FR-006: la obra con su ficha y sus puntos', () => {
  it('pide la obra con ?lang= y muestra nombre, ficha con fecha e invitación a participar', async () => {
    const { ejecutar, pedidos } = api({
      '/publica/obras/DEMO-0001?lang=es': { status: 200, cuerpo: vista() },
    });
    montar(ejecutar);
    expect(await screen.findByRole('heading', { name: 'Parque de demostración' })).toBeTruthy();
    expect(pedidos[0]).toBe('/api/v1/publica/obras/DEMO-0001?lang=es');
    expect(screen.getByText('Mejoramiento del parque')).toBeTruthy();
    expect(screen.getByText('Consorcio Ejemplo')).toBeTruthy();
    expect(screen.getByText(/Datos al 1 de diciembre de 2026/)).toBeTruthy();
    expect(screen.getByText(/Participa: toma una foto/)).toBeTruthy();
    expect(screen.queryByText('Obra terminada')).toBeNull();
  });

  it('obra terminada: marca «Obra terminada» y no invita a participar', async () => {
    const { ejecutar } = api({
      '/publica/obras/': {
        status: 200,
        cuerpo: vista({
          obra: { cui: 'DEMO-0001', nombre: 'Parque', estado: 'terminada', municipalidad: 'Muni' },
        }),
      },
    });
    montar(ejecutar);
    expect(await screen.findByText('Obra terminada')).toBeTruthy();
    expect(screen.queryByText(/Participa: toma una foto/)).toBeNull();
  });

  it('sin ficha oficial dice que no está disponible', async () => {
    const { ejecutar } = api({
      '/publica/obras/': { status: 200, cuerpo: vista({ ficha: null }) },
    });
    montar(ejecutar);
    expect(await screen.findByText('La ficha oficial no está disponible.')).toBeTruthy();
  });

  it('obra sin puntos: lo dice sin romper la página', async () => {
    const { ejecutar } = api({ '/publica/obras/': { status: 200, cuerpo: vista({ puntos: [] }) } });
    montar(ejecutar);
    expect(await screen.findByText('Esta obra todavía no tiene puntos de foto.')).toBeTruthy();
  });

  it('en inglés pide lang=en y usa el catálogo en inglés', async () => {
    const { ejecutar, pedidos } = api({ '/publica/obras/': { status: 200, cuerpo: vista() } });
    montar(ejecutar, 'en');
    expect(await screen.findByText('Official sheet of the work')).toBeTruthy();
    expect(pedidos[0]).toContain('?lang=en');
  });

  it('el selector ES/EN está visible y cambia el idioma y la consulta', async () => {
    const { ejecutar, pedidos } = api({ '/publica/obras/': { status: 200, cuerpo: vista() } });
    montar(ejecutar);
    await screen.findByRole('heading', { name: 'Parque de demostración' });
    fireEvent.click(screen.getByRole('button', { name: 'EN · English' }));
    expect(await screen.findByText('Official sheet of the work')).toBeTruthy();
    expect(pedidos.at(-1)).toContain('?lang=en');
  });
});

describe('FR-001: obra inexistente o con error', () => {
  it('404 muestra «No encontramos esta obra»', async () => {
    const { ejecutar } = api({
      '/publica/obras/': { status: 404, cuerpo: { codigo: 'obra_no_encontrada' } },
    });
    montar(ejecutar, 'es', 'NO-EXISTE');
    expect(await screen.findByRole('heading', { name: 'No encontramos esta obra' })).toBeTruthy();
  });

  it('otro error muestra un aviso y no la pantalla de «no encontrada»', async () => {
    const { ejecutar } = api({ '/publica/obras/': { status: 500 } });
    montar(ejecutar);
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.queryByText('No encontramos esta obra')).toBeNull();
  });
});

describe('FR-002: time-lapse por punto', () => {
  it('los cuadros se piden solo al abrir el punto', async () => {
    const { ejecutar, pedidos } = api({
      '/puntos/K7MPQ2RX/cuadros': { status: 200, cuerpo: CUADROS },
      '/publica/obras/DEMO-0001?': { status: 200, cuerpo: vista() },
    });
    montar(ejecutar);
    await screen.findByRole('heading', { name: 'Parque de demostración' });
    expect(pedidos.some((p) => p.includes('/cuadros'))).toBe(false);
    fireEvent.click(
      screen.getByRole('button', { name: /Ver el time-lapse de Entrada principal \(2 fotos\)/ }),
    );
    await waitFor(() =>
      expect(screen.getByRole('group', { name: 'Time-lapse de Entrada principal' })).toBeTruthy(),
    );
    expect(pedidos.filter((p) => p.includes('/cuadros'))).toEqual([
      '/api/v1/publica/obras/DEMO-0001/puntos/K7MPQ2RX/cuadros',
    ]);
  });

  it('un punto inactivo sin fotos lo marca y muestra «Todavía no hay fotos de este punto»', async () => {
    const { ejecutar } = api({ '/publica/obras/': { status: 200, cuerpo: vista() } });
    montar(ejecutar);
    expect(await screen.findByText('Punto inactivo')).toBeTruthy();
    expect(screen.getByText('Todavía no hay fotos de este punto')).toBeTruthy();
    expect(
      screen.getByRole('link', { name: 'Toma la primera foto de este punto' }).getAttribute('href'),
    ).toBe('/p/Z3VFB6JY');
  });

  it('si fallan los cuadros avisa y deja reintentar', async () => {
    const { ejecutar } = api({
      '/puntos/K7MPQ2RX/cuadros': { status: 500 },
      '/publica/obras/DEMO-0001?': { status: 200, cuerpo: vista() },
    });
    montar(ejecutar);
    await screen.findByRole('heading', { name: 'Parque de demostración' });
    fireEvent.click(screen.getByRole('button', { name: /Ver el time-lapse de Entrada principal/ }));
    expect(await screen.findByText('No pudimos cargar las fotos de este punto.')).toBeTruthy();
    expect(
      screen.getByRole('button', { name: /Ver el time-lapse de Entrada principal/ }),
    ).toBeTruthy();
  });
});

describe('ruta /obras/:cui en la app', () => {
  it('App monta la página pública con carga diferida', async () => {
    const vistaApi = vista();
    const original = globalThis.fetch;
    globalThis.fetch = (async () =>
      new Response(JSON.stringify(vistaApi), { status: 200 })) as typeof fetch;
    window.history.pushState(null, '', '/obras/DEMO-0001');
    try {
      const { App } = await import('../App.js');
      render(
        <I18nextProvider i18n={crearI18n('es')}>
          <App />
        </I18nextProvider>,
      );
      expect(
        await screen.findByRole('heading', { name: 'Parque de demostración' }, { timeout: 5000 }),
      ).toBeTruthy();
      // La página pública no lleva el menú de la captura (mapa, pendientes…).
      expect(screen.queryByRole('link', { name: /mapa/i })).toBeNull();
    } finally {
      globalThis.fetch = original;
      window.history.pushState(null, '', '/');
    }
  });
});

describe('T065 FR-006, FR-011: siempre con la fecha de los datos y la de la página', () => {
  it('muestra datosAl y generadaEn, sin umbral ni aviso de antigüedad', async () => {
    const { ejecutar } = api({
      '/publica/obras/DEMO-0001?lang=es': { status: 200, cuerpo: vista() },
    });
    montar(ejecutar);
    await screen.findByRole('heading', { name: 'Parque de demostración' });
    expect(screen.getByText(/Datos al 1 de diciembre de 2026/)).toBeTruthy();
    expect(screen.getByText(/Página actualizada el 19 de diciembre de 2026/)).toBeTruthy();
  });

  it('un dato muy viejo se ve con su fecha y sin ningún aviso de antigüedad', async () => {
    const { ejecutar } = api({
      '/publica/obras/': {
        status: 200,
        cuerpo: vista({ generadaEn: '2025-01-05T15:00:00.000Z' }),
      },
    });
    montar(ejecutar, 'en');
    await screen.findByRole('heading', { name: 'Parque de demostración' });
    expect(screen.getByText(/Page updated on January 5, 2025/)).toBeTruthy();
    expect(screen.queryByText(/outdated|old/i)).toBeNull();
  });

  it('sin ficha igual muestra cuándo se generó la página', async () => {
    const { ejecutar } = api({
      '/publica/obras/': { status: 200, cuerpo: vista({ ficha: null }) },
    });
    montar(ejecutar);
    await screen.findByRole('heading', { name: 'Parque de demostración' });
    expect(screen.queryByText(/Datos al/)).toBeNull();
    expect(screen.getByText(/Página actualizada el/)).toBeTruthy();
  });
});

describe('US2, US3: bloques en la página', () => {
  it('monta ánimo de la obra y de cada punto, metas, respuestas y preguntas', async () => {
    const cifras = {
      ventana: 'ultimas_4_semanas',
      base: 25,
      pocasOpiniones: false,
      promedio: 4.2,
      distribucion: [0, 1, 2, 10, 12],
      temasTop: [{ tema: 'Ruido', cantidad: 9 }],
    };
    const { ejecutar } = api({
      '/publica/obras/': {
        status: 200,
        cuerpo: vista({
          resultado: cifras,
          metas: [{ tipo: 'racha_semanas', valor: 3 }],
          respuestas: [
            {
              id: 'r1',
              publicadaEn: '2026-12-10T15:00:00.000Z',
              texto: { texto: 'Ya se riega la calle.', idioma: 'es', etiqueta: null },
            },
          ],
          preguntasFrecuentes: [
            {
              id: 'q1',
              pregunta: { texto: '¿Hasta cuándo?', idioma: 'es', etiqueta: null },
              respuesta: { texto: 'Hasta marzo.', idioma: 'es', etiqueta: null },
            },
          ],
        }),
      },
    });
    montar(ejecutar);
    expect(await screen.findByText('25 opiniones en las últimas 4 semanas')).toBeTruthy();
    // Los dos puntos de la prueba tienen pocas opiniones.
    expect(screen.getAllByText('Todavía hay pocas opiniones')).toHaveLength(2);
    expect(await screen.findByText('El barrio lleva 3 semanas seguidas con fotos')).toBeTruthy();
    expect(screen.getByText('Ya se riega la calle.')).toBeTruthy();
    expect(screen.getByText('Hasta marzo.')).toBeTruthy();
  });
});
