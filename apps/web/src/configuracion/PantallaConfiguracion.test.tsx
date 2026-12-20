// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { crearI18n, type Idioma } from '../i18n/index.js';
import { PantallaConfiguracion, type AmbitoConfiguracionWeb } from './PantallaConfiguracion.js';
import type { ParametroResueltoWeb } from './tipos.js';

/**
 * T078 (FR-012, FR-021; SC-005; contracts/pantallas.md): la pantalla compartida de configuración.
 * Agrupa por prefijo, busca por nombre o clave, muestra origen, rango y sentido de privacidad, y
 * se vuelve de solo lectura sin permiso. Todos sus textos salen del catálogo.
 */

function parametro(extra: Partial<ParametroResueltoWeb> & { clave: string }): ParametroResueltoWeb {
  return {
    tipo: 'entero',
    unidad: 'semanas',
    vigente: 4,
    origen: 'codigo',
    valorPropio: null,
    rango: { min: 2, max: 12 },
    rangoAbajo: null,
    privacidad: null,
    cambiaDesde: 'municipalidad',
    puedeCambiar: true,
    ajustado: false,
    version: null,
    ...extra,
  };
}

const LISTA: ParametroResueltoWeb[] = [
  parametro({ clave: 'opinion.ventana_semanas' }),
  parametro({
    clave: 'opinion.minimo_publicar',
    unidad: 'cantidad',
    vigente: 10,
    rango: { min: 10, max: 50 },
    privacidad: 'solo_subir',
  }),
  parametro({
    clave: 'captura.espera_gps_s',
    unidad: 'segundos',
    vigente: 30,
    rango: { min: 10, max: 60 },
  }),
  parametro({
    clave: 'fotos.cuarentena_max_dias',
    unidad: 'dias',
    vigente: 10,
    origen: 'municipalidad',
    valorPropio: 10,
    rango: { min: 7, max: 14 },
    privacidad: 'solo_bajar',
    version: '7',
  }),
  parametro({
    clave: 'captura.fotos_por_telefono_punto_dia',
    unidad: 'cantidad',
    vigente: 1,
    rango: { min: 1, max: 1 },
    cambiaDesde: 'solo_codigo',
    puedeCambiar: false,
  }),
  parametro({
    clave: 'ia.modelo_bedrock',
    tipo: 'texto',
    unidad: 'modelo',
    vigente: 'us.amazon.nova-2-lite-v1:0',
    rango: { permitidos: ['us.amazon.nova-2-lite-v1:0', 'otro-modelo'] },
  }),
  parametro({
    clave: 'obra.puntos_max_activos',
    unidad: 'cantidad',
    vigente: 8,
    origen: 'municipalidad',
    valorPropio: 12,
    ajustado: true,
    rango: { min: 3, max: 8 },
  }),
];

const PANEL: AmbitoConfiguracionWeb = { api: 'panel', nivel: 'municipalidad' };

interface Llamada {
  url: string;
  metodo: string;
  cuerpo?: unknown;
  cabeceras: Record<string, string>;
}

function montar(
  ambito: AmbitoConfiguracionWeb = PANEL,
  respuestas: (llamada: Llamada) => Response | undefined = () => undefined,
  parametros: ParametroResueltoWeb[] = LISTA,
  idioma: Idioma = 'es',
) {
  const llamadas: Llamada[] = [];
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    const llamada: Llamada = {
      url,
      metodo: init?.method ?? 'GET',
      cabeceras: (init?.headers ?? {}) as Record<string, string>,
      ...(typeof init?.body === 'string' && { cuerpo: JSON.parse(init.body) as unknown }),
    };
    llamadas.push(llamada);
    return (
      respuestas(llamada) ??
      new Response(JSON.stringify({ nivel: 'municipalidad', parametros }), { status: 200 })
    );
  });
  render(
    <I18nextProvider i18n={crearI18n(idioma)}>
      <PantallaConfiguracion ambito={ambito} />
    </I18nextProvider>,
  );
  return llamadas;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** Los campos de un parámetro viven en un `fieldset`; el `details` del rango también es un grupo. */
const fieldsets = (raiz: HTMLElement = document.body) =>
  within(raiz)
    .queryAllByRole('group')
    .filter((g) => g.tagName === 'FIELDSET');

const fila = (nombre: string) => screen.getByRole('group', { name: new RegExp(nombre) });

describe('PantallaConfiguracion (FR-012, SC-005)', () => {
  it('agrupa por prefijo con un encabezado por grupo', async () => {
    montar();
    await screen.findByRole('heading', { name: 'Opiniones' });
    for (const grupo of ['Captura de fotos', 'Conservación de fotos', 'Obras'])
      expect(screen.getByRole('heading', { name: grupo })).toBeTruthy();
    const opiniones = screen.getByRole('heading', { name: 'Opiniones' }).closest('section');
    expect(fieldsets(opiniones as HTMLElement)).toHaveLength(2);
  });

  it('el buscador filtra por nombre o por clave', async () => {
    montar();
    const buscador = await screen.findByLabelText('Buscar un parámetro por nombre o clave');
    fireEvent.change(buscador, { target: { value: 'ventana' } });
    expect(fieldsets()).toHaveLength(1);
    expect(screen.getByText('opinion.ventana_semanas')).toBeTruthy();
    fireEvent.change(buscador, { target: { value: 'Espera de la ubicación' } });
    expect(fieldsets()).toHaveLength(1);
    expect(screen.getByText('captura.espera_gps_s')).toBeTruthy();
    fireEvent.change(buscador, { target: { value: 'zzz' } });
    expect(screen.getByText('Ningún parámetro coincide con la búsqueda.')).toBeTruthy();
  });

  it('muestra el valor con su unidad, el origen, el rango y el sentido de privacidad', async () => {
    montar();
    await screen.findByRole('heading', { name: 'Opiniones' });
    const f = fila('Mínimo de opiniones para publicar');
    expect(within(f).getByText('Código')).toBeTruthy();
    expect(within(f).getByText('Entre 10 y 50')).toBeTruthy();
    expect(within(f).getByText('Solo puede subir, para proteger más la privacidad.')).toBeTruthy();
    const dias = fila('Plazo de las fotos sin moderar');
    expect(within(dias).getByText('10 días')).toBeTruthy();
    expect(within(dias).getByText('Municipalidad')).toBeTruthy();
    expect(within(dias).getAllByText(/Solo puede bajar/).length).toBeGreaterThan(0);
    expect(within(f).getByText(/Opiniones mínimas para publicar/)).toBeTruthy();
  });

  it('el campo numérico respeta min, max y step; el de texto es una lista', async () => {
    montar();
    await screen.findByRole('heading', { name: 'Opiniones' });
    const campo = screen.getByLabelText('Valor de Semanas de la tendencia') as HTMLInputElement;
    expect(campo.type).toBe('number');
    expect([campo.min, campo.max, campo.step]).toEqual(['2', '12', '1']);
    const lista = screen.getByLabelText('Valor de Modelo de Bedrock') as HTMLSelectElement;
    expect(lista.tagName).toBe('SELECT');
    expect([...lista.options].map((o) => o.value)).toEqual([
      'us.amazon.nova-2-lite-v1:0',
      'otro-modelo',
    ]);
  });

  it('guarda con If-Match y el nivel, y avisa que se guardó', async () => {
    const llamadas = montar(PANEL, (l) =>
      l.metodo === 'PUT'
        ? new Response(
            JSON.stringify(
              parametro({
                clave: 'fotos.cuarentena_max_dias',
                unidad: 'dias',
                vigente: 9,
                origen: 'municipalidad',
                valorPropio: 9,
                rango: { min: 7, max: 14 },
                privacidad: 'solo_bajar',
                version: '8',
              }),
            ),
            { status: 200 },
          )
        : undefined,
    );
    await screen.findByRole('heading', { name: 'Opiniones' });
    const f = fila('Plazo de las fotos sin moderar');
    fireEvent.change(within(f).getByLabelText(/Valor de/), { target: { value: '9' } });
    fireEvent.click(within(f).getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(llamadas.some((l) => l.metodo === 'PUT')).toBe(true));
    const put = llamadas.find((l) => l.metodo === 'PUT');
    expect(put?.url).toBe('/api/v1/panel/configuracion/fotos.cuarentena_max_dias');
    expect(put?.cuerpo).toEqual({ nivel: 'municipalidad', valor: 9 });
    expect(put?.cabeceras['If-Match']).toBe('"7"');
    expect(await screen.findByText('Se guardó Plazo de las fotos sin moderar.')).toBeTruthy();
    expect(within(fila('Plazo de las fotos sin moderar')).getByText('9 días')).toBeTruthy();
  });

  it('un 422 muestra el rango permitido, asociado al campo', async () => {
    montar(PANEL, (l) =>
      l.metodo === 'PUT'
        ? new Response(
            JSON.stringify({ codigo: 'fuera_de_rango', status: 422, rango: { min: 2, max: 12 } }),
            { status: 422, headers: { 'content-type': 'application/problem+json' } },
          )
        : undefined,
    );
    await screen.findByRole('heading', { name: 'Opiniones' });
    const f = fila('Semanas de la tendencia');
    const campo = within(f).getByLabelText(/Valor de/) as HTMLInputElement;
    fireEvent.change(campo, { target: { value: '30' } });
    fireEvent.click(within(f).getByRole('button', { name: 'Guardar' }));
    const alerta = await within(f).findByRole('alert');
    expect(alerta.textContent).toBe('El valor debe estar entre 2 y 12.');
    expect(campo.getAttribute('aria-invalid')).toBe('true');
    expect(campo.getAttribute('aria-describedby')).toContain(alerta.id);
  });

  it('un 422 menos_privado dice que solo puede ir hacia más privacidad', async () => {
    montar(PANEL, (l) =>
      l.metodo === 'PUT'
        ? new Response(JSON.stringify({ codigo: 'menos_privado', status: 422 }), { status: 422 })
        : undefined,
    );
    await screen.findByRole('heading', { name: 'Opiniones' });
    const f = fila('Mínimo de opiniones para publicar');
    fireEvent.click(within(f).getByRole('button', { name: 'Guardar' }));
    expect((await within(f).findByRole('alert')).textContent).toBe(
      'Este valor solo puede ir hacia más privacidad.',
    );
  });

  it('"Volver al valor heredado" solo aparece con un valor propio y llama a DELETE con el nivel', async () => {
    const llamadas = montar(PANEL, (l) =>
      l.metodo === 'DELETE'
        ? new Response(
            JSON.stringify(
              parametro({
                clave: 'fotos.cuarentena_max_dias',
                unidad: 'dias',
                vigente: 14,
                rango: { min: 7, max: 14 },
              }),
            ),
            { status: 200 },
          )
        : undefined,
    );
    await screen.findByRole('heading', { name: 'Opiniones' });
    expect(screen.getAllByRole('button', { name: 'Volver al valor heredado' })).toHaveLength(2);
    expect(
      within(fila('Semanas de la tendencia')).queryByRole('button', {
        name: 'Volver al valor heredado',
      }),
    ).toBeNull();
    fireEvent.click(
      within(fila('Plazo de las fotos sin moderar')).getByRole('button', {
        name: 'Volver al valor heredado',
      }),
    );
    await waitFor(() => expect(llamadas.some((l) => l.metodo === 'DELETE')).toBe(true));
    expect(llamadas.find((l) => l.metodo === 'DELETE')?.url).toBe(
      '/api/v1/panel/configuracion/fotos.cuarentena_max_dias?nivel=municipalidad',
    );
    expect(
      await screen.findByText('Se volvió al valor heredado de Plazo de las fotos sin moderar.'),
    ).toBeTruthy();
  });

  it('avisa cuando un nivel de arriba ajustó el valor propio', async () => {
    montar();
    await screen.findByRole('heading', { name: 'Obras' });
    const f = fila('Puntos activos como máximo');
    expect(
      within(f).getByText('Tu valor (12) quedó fuera de lo que deja un nivel de arriba. Rige 8.'),
    ).toBeTruthy();
    expect(within(fila('Semanas de la tendencia')).queryByText(/quedó fuera/)).toBeNull();
  });

  it('un parámetro de solo código se muestra sin controles y con su texto', async () => {
    montar();
    await screen.findByRole('heading', { name: 'Opiniones' });
    const f = fila('Fotos por teléfono, punto y día');
    expect(within(f).getByText('Se cambia en el código.')).toBeTruthy();
    expect(within(f).queryByRole('spinbutton')).toBeNull();
    expect(within(f).queryByRole('button')).toBeNull();
  });

  it('sin permiso todo queda de solo lectura, con su texto', async () => {
    const lectura = LISTA.map((p) => ({ ...p, puedeCambiar: false }));
    montar(PANEL, () => undefined, lectura);
    await screen.findByRole('heading', { name: 'Opiniones' });
    expect(screen.getByText('Solo la administración puede cambiar estos valores.')).toBeTruthy();
    expect(screen.queryByRole('spinbutton')).toBeNull();
    expect(screen.queryByRole('combobox')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Guardar' })).toBeNull();
    // El valor y el origen siguen a la vista.
    expect(within(fila('Semanas de la tendencia')).getByText('4 semanas')).toBeTruthy();
  });

  it('en la operación con una municipalidad muestra los valores en solo lectura y su texto', async () => {
    const lectura = LISTA.map((p) => ({ ...p, puedeCambiar: false }));
    const llamadas = montar(
      { api: 'operacion', municipalidadId: '00000000-0000-4000-8000-000000000001' },
      () => undefined,
      lectura,
    );
    await screen.findByRole('heading', { name: 'Opiniones' });
    expect(llamadas[0]?.url).toBe(
      '/api/v1/operacion/configuracion?municipalidadId=00000000-0000-4000-8000-000000000001',
    );
    expect(
      screen.getByText(
        'Estos son los valores que rigen en la municipalidad. Se cambian desde su panel.',
      ),
    ).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Guardar' })).toBeNull();
  });

  it('en la instalación guarda sin nivel y con el rango para los niveles de abajo', async () => {
    const llamadas = montar({ api: 'operacion' }, (l) =>
      l.metodo === 'PUT'
        ? new Response(
            JSON.stringify({
              ...LISTA[0],
              vigente: 6,
              origen: 'instalacion',
              valorPropio: 6,
              afectadas: [],
            }),
            { status: 200 },
          )
        : undefined,
    );
    await screen.findByRole('heading', { name: 'Opiniones' });
    expect(llamadas[0]?.url).toBe('/api/v1/operacion/configuracion');
    const f = fila('Semanas de la tendencia');
    fireEvent.change(within(f).getByLabelText(/Valor de/), { target: { value: '6' } });
    fireEvent.change(within(f).getByLabelText('Mínimo para los niveles de abajo'), {
      target: { value: '3' },
    });
    fireEvent.change(within(f).getByLabelText('Máximo para los niveles de abajo'), {
      target: { value: '8' },
    });
    fireEvent.click(within(f).getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(llamadas.some((l) => l.metodo === 'PUT')).toBe(true));
    const put = llamadas.find((l) => l.metodo === 'PUT');
    expect(put?.url).toBe('/api/v1/operacion/configuracion/opinion.ventana_semanas');
    expect(put?.cuerpo).toEqual({ valor: 6, rangoAbajo: { min: 3, max: 8 } });
  });

  it('sin textos fijos: en inglés no queda ningún texto en español', async () => {
    montar(PANEL, () => undefined, LISTA, 'en');
    await screen.findByRole('heading', { name: 'Opinions' });
    expect(screen.getAllByRole('button', { name: 'Save' }).length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: 'Guardar' })).toBeNull();
    expect(screen.getByLabelText('Search a parameter by name or key')).toBeTruthy();
    expect(screen.getByText('It is changed in the code.')).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/Volver al valor|Entre \d|Solo puede/);
  });
});
