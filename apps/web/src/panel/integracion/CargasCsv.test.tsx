// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { crearI18n } from '../../i18n/index.js';
import { en } from '../../i18n/en.js';
import { es } from '../../i18n/es.js';
import type { CargaCsvWeb } from '../tipos.js';
import { CargasCsv } from './CargasCsv.js';

/**
 * 008 T093 (FR-016, FR-017, FR-022): la pantalla de carga de obras por CSV, con Testing Library.
 * El servidor es un `fetch` falso que procesa 100 filas por pedido, como el real (D-125).
 */

const ID = '00000000-0000-4000-8000-000000000c01';
const TRAMO = 100;

const base: CargaCsvWeb = {
  id: ID,
  estado: 'procesando',
  nombre_archivo: 'obras.csv',
  filas_total: 250,
  filas_procesadas: 0,
  aceptadas: 0,
  sin_cambios: 0,
  rechazos: [],
};

let llamadas: { url: string; metodo: string; cuerpo?: string; idioma?: string }[] = [];
let respuestas: Array<Response | Error> = [];
const json = (c: Partial<CargaCsvWeb>, status = 200) =>
  new Response(JSON.stringify({ ...base, ...c }), { status });

/** Una carga de 250 filas en tres pedidos: 100, 200 y 250, con la fila 7 rechazada. */
const TRES_TRAMOS = () => [
  json({ filas_procesadas: TRAMO, aceptadas: 99, rechazos: [rechazoFila7()] }, 201),
  json({ filas_procesadas: 2 * TRAMO, aceptadas: 199, rechazos: [rechazoFila7()] }),
  json({
    estado: 'terminada',
    filas_procesadas: 250,
    aceptadas: 245,
    sin_cambios: 4,
    rechazos: [rechazoFila7()],
  }),
];

function rechazoFila7() {
  return {
    fila: 7,
    type: 'https://obravecina.org/problemas/datos_invalidos',
    title: 'Datos inválidos',
    status: 422,
    codigo: 'datos_invalidos',
    errors: [
      {
        puntero: '/area/coordinates/0',
        codigo: 'poligono_abierto',
        detalle: 'El primer y el último punto del anillo deben ser iguales.',
      },
    ],
  };
}

beforeEach(() => {
  llamadas = [];
  respuestas = [];
  vi.stubGlobal('fetch', async (entrada: RequestInfo | URL, init?: RequestInit) => {
    llamadas.push({
      url: String(entrada),
      metodo: init?.method ?? 'GET',
      ...(typeof init?.body === 'string' && { cuerpo: init.body }),
      ...(init?.headers && {
        idioma: (init.headers as Record<string, string>)['accept-language'] as string,
      }),
    });
    const siguiente = respuestas.shift();
    if (!siguiente) throw new Error('Sin respuesta preparada');
    if (siguiente instanceof Error) throw siguiente;
    return siguiente;
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const montar = (idioma: 'es' | 'en' = 'es') =>
  render(
    <I18nextProvider i18n={crearI18n(idioma)}>
      <CargasCsv />
    </I18nextProvider>,
  );

function elegirArchivo(texto = 'cui,nombre\nDEMO-1000,x\n', nombre = 'obras.csv') {
  const entrada = screen.getByLabelText(/Archivo CSV|CSV file/) as HTMLInputElement;
  const archivo = new File([texto], nombre, { type: 'text/csv' });
  fireEvent.change(entrada, { target: { files: [archivo] } });
}

describe('Carga de obras por CSV (T093)', () => {
  it('FR-017: ofrece la plantilla para descargar', () => {
    montar();
    const enlace = screen.getByRole('link', { name: 'Descargar la plantilla del CSV' });
    expect(enlace.getAttribute('href')).toBe('/api/v1/panel/integracion/cargas-csv/plantilla');
    expect(enlace.hasAttribute('download')).toBe(true);
  });

  it('sin archivo no llama al servidor y avisa', async () => {
    montar();
    fireEvent.click(screen.getByRole('button', { name: 'Subir y cargar' }));
    expect((await screen.findByRole('alert')).textContent).toBe('Elige un archivo CSV.');
    expect(llamadas).toEqual([]);
  });

  it('FR-016: sube el archivo como text/csv y llama a continuar hasta terminar', async () => {
    respuestas = TRES_TRAMOS();
    montar();
    elegirArchivo('cui,nombre\nDEMO-1000,x\n', 'mis obras.csv');
    fireEvent.click(screen.getByRole('button', { name: 'Subir y cargar' }));

    await screen.findByText(/Carga terminada/);
    expect(llamadas.map((l) => [l.metodo, l.url])).toEqual([
      ['POST', '/api/v1/panel/integracion/cargas-csv?nombre=mis%20obras.csv'],
      ['POST', `/api/v1/panel/integracion/cargas-csv/${ID}/continuar`],
      ['POST', `/api/v1/panel/integracion/cargas-csv/${ID}/continuar`],
    ]);
    expect(llamadas[0]?.cuerpo).toBe('cui,nombre\nDEMO-1000,x\n');
    expect(respuestas).toHaveLength(0);
  });

  it('FR-016: muestra la barra de avance mientras procesa', async () => {
    let soltar: (r: Response) => void = () => {};
    respuestas = [json({ filas_procesadas: TRAMO, aceptadas: 100 }, 201)];
    montar();
    elegirArchivo();
    // El segundo pedido queda pendiente para mirar la barra a medio camino.
    const original = globalThis.fetch;
    vi.stubGlobal('fetch', (...args: Parameters<typeof fetch>) => {
      if (llamadas.length === 1) {
        llamadas.push({ url: String(args[0]), metodo: 'POST' });
        return new Promise<Response>((r) => (soltar = r));
      }
      return original(...args);
    });
    fireEvent.click(screen.getByRole('button', { name: 'Subir y cargar' }));

    const barra = await screen.findByRole('progressbar', { name: 'Avance de la carga' });
    expect(barra.getAttribute('value')).toBe('100');
    expect(barra.getAttribute('max')).toBe('250');
    expect(screen.getByText('100 de 250 filas procesadas')).toBeTruthy();
    expect(
      (screen.getByRole('button', { name: 'Subir y cargar' }) as HTMLButtonElement).disabled,
    ).toBe(true);

    soltar(json({ estado: 'terminada', filas_procesadas: 250, aceptadas: 250 }));
    await screen.findByText(/Carga terminada/);
    expect(screen.queryByRole('progressbar')).toBeNull();
  });

  it('FR-016, FR-022: avisa al terminar y el informe lista cada fila rechazada con su motivo', async () => {
    respuestas = TRES_TRAMOS();
    montar();
    elegirArchivo();
    fireEvent.click(screen.getByRole('button', { name: 'Subir y cargar' }));

    expect((await screen.findByRole('status')).textContent).toBe(
      'Carga terminada: 245 aceptadas, 4 sin cambios y 1 rechazadas.',
    );
    const informe = screen.getByRole('region', { name: 'Informe de la carga' });
    const fila = within(informe).getByRole('heading', { name: 'Fila 7' }).closest('li');
    expect(fila).not.toBeNull();
    expect(within(fila as HTMLElement).getByText('/area/coordinates/0')).toBeTruthy();
    expect(
      within(fila as HTMLElement).getByText(/El primer y el último punto del anillo/),
    ).toBeTruthy();
    expect(
      (screen.getByRole('button', { name: 'Subir y cargar' }) as HTMLButtonElement).disabled,
    ).toBe(false);
  });

  it('un rechazo sin errores por campo (otra municipalidad) muestra el título del problema', async () => {
    respuestas = [
      json(
        {
          estado: 'terminada',
          filas_total: 1,
          filas_procesadas: 1,
          rechazos: [
            {
              fila: 1,
              title: 'No encontrado',
              status: 404,
              codigo: 'no_encontrado',
            },
          ],
        },
        201,
      ),
    ];
    montar();
    elegirArchivo();
    fireEvent.click(screen.getByRole('button', { name: 'Subir y cargar' }));
    const fila = (await screen.findByRole('heading', { name: 'Fila 1' })).closest('li');
    expect(within(fila as HTMLElement).getByText('No encontrado')).toBeTruthy();
  });

  it('sin rechazos, el informe lo dice', async () => {
    respuestas = [
      json({ estado: 'terminada', filas_total: 3, filas_procesadas: 3, aceptadas: 3 }, 201),
    ];
    montar();
    elegirArchivo();
    fireEvent.click(screen.getByRole('button', { name: 'Subir y cargar' }));
    expect(await screen.findByText('No hubo filas rechazadas.')).toBeTruthy();
  });

  it('FR-022: una cabecera inválida se explica y no queda nada a medias', async () => {
    respuestas = [new Response(JSON.stringify({ codigo: 'cabecera_invalida' }), { status: 400 })];
    montar();
    elegirArchivo();
    fireEvent.click(screen.getByRole('button', { name: 'Subir y cargar' }));
    expect((await screen.findByRole('alert')).textContent).toBe(
      'La primera fila no tiene las columnas de la plantilla, en su orden.',
    );
    expect(screen.queryByRole('progressbar')).toBeNull();
  });

  it('si se corta la conexión a medio camino, se puede continuar la misma carga', async () => {
    respuestas = [json({ filas_procesadas: TRAMO, aceptadas: 100 }, 201), new Error('red')];
    montar();
    elegirArchivo();
    fireEvent.click(screen.getByRole('button', { name: 'Subir y cargar' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Puedes continuar la carga');

    respuestas = [
      json({ filas_procesadas: 200, aceptadas: 200 }),
      json({ estado: 'terminada', filas_procesadas: 250, aceptadas: 250 }),
    ];
    fireEvent.click(screen.getByRole('button', { name: 'Continuar la carga' }));
    await screen.findByText(/Carga terminada: 250 aceptadas/);
    expect(
      llamadas
        .slice(2)
        .every((l) => l.url === `/api/v1/panel/integracion/cargas-csv/${ID}/continuar`),
    ).toBe(true);
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
  });

  it('un rol sin permiso ve que no está disponible', async () => {
    respuestas = [new Response(null, { status: 403 })];
    montar();
    elegirArchivo();
    fireEvent.click(screen.getByRole('button', { name: 'Subir y cargar' }));
    expect(await screen.findByText(es.panel.noDisponible)).toBeTruthy();
  });

  it('FR-022: todos los textos salen del catálogo, en español y en inglés', async () => {
    respuestas = TRES_TRAMOS();
    montar('en');
    expect(screen.getByRole('heading', { name: 'Upload works by CSV' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Download the CSV template' })).toBeTruthy();
    elegirArchivo();
    fireEvent.click(screen.getByRole('button', { name: 'Upload and load' }));
    expect(await screen.findByText(/Upload finished: 245 accepted/)).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Row 7' })).toBeTruthy();
    // Los pedidos llevan el idioma de la pantalla para que el servidor traduzca los motivos.
    expect(llamadas.every((l) => l.idioma === 'en')).toBe(true);
    expect(es.panel.integracion.csv.titulo).toBe('Cargar obras por CSV');
    expect(Object.keys(en.panel.integracion.csv).sort()).toEqual(
      Object.keys(es.panel.integracion.csv).sort(),
    );
    expect(Object.keys(en.panel.integracion.csv.errores).sort()).toEqual(
      Object.keys(es.panel.integracion.csv.errores).sort(),
    );
  });
});
