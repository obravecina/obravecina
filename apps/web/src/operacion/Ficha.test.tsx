// @vitest-environment happy-dom
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { crearI18n } from '../i18n/index.js';
import { Ficha } from './Ficha.js';

/** FR-005, FR-021; US3-2: la ficha solo muestra datos de alta y administradoras. */

interface Adm {
  id: string;
  nombre: string;
  correo: string;
  estado: 'invitado' | 'activo' | 'de_baja';
}
let administradoras: Adm[] = [];
let urls: string[] = [];

beforeEach(() => {
  administradoras = [];
  urls = [];
  vi.stubGlobal('fetch', async (entrada: RequestInfo | URL) => {
    const url = String(entrada);
    urls.push(url);
    if (url.endsWith('/mapa')) return Response.json({ mapa: null, version: 0, bboxSugerido: null });
    if (url.endsWith('/auditoria')) return new Response('{"entradas":[],"siguiente":null}');
    if (url.includes('/configuracion?')) {
      return new Response(
        JSON.stringify({
          nivel: 'municipalidad',
          parametros: [
            {
              clave: 'opinion.ventana_semanas',
              tipo: 'entero',
              unidad: 'semanas',
              vigente: 6,
              origen: 'municipalidad',
              valorPropio: 6,
              rango: { min: 2, max: 12 },
              rangoAbajo: null,
              privacidad: null,
              cambiaDesde: 'municipalidad',
              puedeCambiar: false,
              ajustado: false,
              version: '3',
            },
          ],
        }),
      );
    }
    return new Response(
      JSON.stringify({
        id: 'm-1',
        nombre: 'Municipalidad Demo Norte',
        pais: 'pe',
        demostracion: false,
        administradoras,
      }),
    );
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const envolver = (idioma: 'es' | 'en' = 'es') =>
  render(
    <I18nextProvider i18n={crearI18n(idioma)}>
      <Ficha id="m-1" />
    </I18nextProvider>,
  );

describe('Ficha de la municipalidad', () => {
  it('muestra los datos de alta y las administradoras con nombre, correo y estado', async () => {
    administradoras = [{ id: 'a-1', nombre: 'Ana', correo: 'ana@demo.example', estado: 'activo' }];
    envolver();
    expect(await screen.findByRole('heading', { name: 'Municipalidad Demo Norte' })).toBeTruthy();
    const fila = screen.getByText('Ana').closest('tr');
    expect(fila?.textContent).toContain('ana@demo.example');
    expect(fila?.textContent).toContain('Activa');
    expect(urls[0]).toBe('/api/v1/operacion/municipalidades/m-1');
  });

  it('no tiene pestañas ni enlaces de opiniones, comentarios, preguntas, casos ni fotos', async () => {
    administradoras = [{ id: 'a-1', nombre: 'Ana', correo: 'ana@demo.example', estado: 'activo' }];
    envolver();
    await screen.findByText('Ana');
    expect(screen.queryAllByRole('tab')).toHaveLength(0);
    expect(screen.queryAllByRole('tablist')).toHaveLength(0);
    for (const enlace of screen.queryAllByRole('link')) {
      expect(`${enlace.textContent} ${enlace.getAttribute('href')}`).not.toMatch(
        /opinion|comentario|pregunta|caso|foto/i,
      );
    }
    // FR-008 solo añade la consulta del mapa a las lecturas de la ficha.
    await screen.findByText('Todavía no hay un mapa vinculado.');
    expect(urls).toContain('/api/v1/operacion/municipalidades/m-1/mapa');
    expect(
      urls.every((u) =>
        /municipalidades\/m-1(\/(auditoria|mapa))?$|configuracion\?municipalidadId=m-1$/.test(u),
      ),
    ).toBe(true);
  });

  it('muestra los valores que rigen en la municipalidad, solo en lectura (US3-2)', async () => {
    administradoras = [{ id: 'a-1', nombre: 'Ana', correo: 'ana@demo.example', estado: 'activo' }];
    envolver();
    expect(await screen.findByRole('heading', { name: 'Valores que rigen' })).toBeTruthy();
    expect(await screen.findByText('6 semanas')).toBeTruthy();
    expect(
      screen.getByText(
        'Estos son los valores que rigen en la municipalidad. Se cambian desde su panel.',
      ),
    ).toBeTruthy();
    expect(urls).toContain('/api/v1/operacion/configuracion?municipalidadId=m-1');
    const seccion = screen.getByRole('heading', { name: 'Valores que rigen' }).closest('section');
    if (!seccion) throw new Error('Falta la sección de configuración');
    expect(within(seccion).queryByRole('spinbutton')).toBeNull();
    await screen.findByText('Todavía no hay un mapa vinculado.');
    expect(screen.getAllByRole('spinbutton')).toHaveLength(4);
    expect(screen.queryByRole('button', { name: 'Guardar' })).toBeNull();
  });

  it('sin administradora activa ofrece invitar a la primera; con una activa, no', async () => {
    envolver();
    expect(
      await screen.findByRole('form', { name: 'Invitar a la primera administradora' }),
    ).toBeTruthy();
    cleanup();
    administradoras = [{ id: 'a-1', nombre: 'Ana', correo: 'ana@demo.example', estado: 'activo' }];
    envolver();
    await screen.findByText('Ana');
    expect(screen.queryByRole('form', { name: 'Invitar a la primera administradora' })).toBeNull();
  });

  it('sin administradoras lo dice', async () => {
    envolver();
    expect(await screen.findByText('Todavía no tiene administradoras.')).toBeTruthy();
  });

  it('404: lo explica', async () => {
    vi.stubGlobal('fetch', async () => new Response('{"codigo":"no_encontrado"}', { status: 404 }));
    envolver();
    await waitFor(() =>
      expect(screen.getByRole('alert').textContent).toBe('No encontramos el registro solicitado.'),
    );
  });

  it('los textos salen del catálogo en inglés', async () => {
    administradoras = [{ id: 'a-1', nombre: 'Ana', correo: 'ana@demo.example', estado: 'activo' }];
    envolver('en');
    expect(await screen.findByRole('heading', { name: 'Administrators' })).toBeTruthy();
  });
});
