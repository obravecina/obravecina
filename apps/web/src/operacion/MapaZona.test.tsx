// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { afterEach, expect, it, vi } from 'vitest';
import { crearI18n } from '../i18n/index.js';
import { MapaZona } from './MapaZona.js';

const ruta = '/mapas/ejemplo.pmtiles';
const bbox = [0, 1, 2, 3];
const mapa = { pmtilesUrl: ruta, bbox, bytes: 1500000 };
function mostrar(estado: unknown, head?: Response, idioma: 'es' | 'en' = 'es') {
  const pedir = vi.fn(async (_url: string, op?: RequestInit) => {
    if (op?.method === 'HEAD' && head) return head;
    if (op?.method === 'PUT') return Response.json({ ...mapa, version: 1 });
    if (op?.method === 'DELETE') return new Response(null, { status: 204 });
    return Response.json(estado);
  });
  vi.stubGlobal('fetch', pedir);
  render(
    <I18nextProvider i18n={crearI18n(idioma)}>
      <MapaZona municipalidadId="m-1" />
    </I18nextProvider>,
  );
  return pedir;
}
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
const vacio = { mapa: null, version: 0, bboxSugerido: bbox };
it('FR-008 FR-009 FR-020 muestra el mapa y la falta de sugerencia en inglés', async () => {
  mostrar({ mapa, version: 3, bboxSugerido: null }, undefined, 'en');
  expect(await screen.findByText(/Version 3/)).toBeTruthy();
  expect(screen.getByText(/No works with an area/)).toBeTruthy();
  expect(screen.getByText(ruta)).toBeTruthy();
});
it('FR-009 FR-010 FR-019 SC-002 edita el comando y vincula con los bytes del HEAD local', async () => {
  const pedir = mostrar(vacio, new Response(null, { headers: { 'Content-Length': '1500000' } }));
  expect(await screen.findByText(/Todavía no hay/)).toBeTruthy();
  fireEvent.change(screen.getByLabelText('Oeste'), { target: { value: '-1' } });
  fireEvent.change(screen.getByLabelText('Ruta del archivo'), { target: { value: ruta } });
  expect(screen.getByText(/generar-mapa-zona.sh --bbox -1,1,2,3 --nombre ejemplo/)).toBeTruthy();
  fireEvent.click(screen.getByText('Vincular mapa'));
  expect(await screen.findByText(/Versión 1/)).toBeTruthy();
  expect(pedir).toHaveBeenNthCalledWith(
    2,
    ruta,
    expect.objectContaining({
      method: 'HEAD',
      cache: 'no-store',
      mode: 'same-origin',
      redirect: 'error',
    }),
  );
  expect(JSON.parse(String(pedir.mock.calls[2]?.[1]?.body))).toEqual({
    ...mapa,
    bbox: [-1, 1, 2, 3],
  });
  fireEvent.click(screen.getByText('Quitar mapa'));
  await screen.findByText(/Todavía no hay/);
  expect(pedir.mock.calls.at(-1)?.[1]?.method).toBe('DELETE');
});
it('FR-007 FR-010 SC-003 rechaza rutas inválidas antes de consultar', async () => {
  const pedir = mostrar(vacio);
  const campo = await screen.findByLabelText('Ruta del archivo');
  for (const valor of [
    'https://h/x.pmtiles',
    '//h/x.pmtiles',
    '/mapas/../x.pmtiles',
    '/mapas/A.pmtiles',
    '/otra/x.pmtiles',
    '/mapas/x.pmtiles?v=1',
    '/mapas/x.pmtiles#x',
    '/mapas/x/y.pmtiles',
    '/mapas/-x.pmtiles',
    '/mapas/' + 'a'.repeat(64) + '.pmtiles',
  ]) {
    fireEvent.change(campo, { target: { value: valor } });
    fireEvent.click(screen.getByText('Vincular mapa'));
    expect(screen.getByRole('alert').textContent).toMatch(/Usa una ruta/);
  }
  expect(pedir).toHaveBeenCalledTimes(1);
});
it.each([404, 200])('FR-010 bloquea HEAD %i sin tamaño', async (status) => {
  const pedir = mostrar(vacio, new Response(null, { status }));
  fireEvent.change(await screen.findByLabelText('Ruta del archivo'), { target: { value: ruta } });
  fireEvent.click(screen.getByText('Vincular mapa'));
  await waitFor(() => expect(screen.getByRole('alert').textContent).toMatch(/No encontramos/));
  expect(pedir).toHaveBeenCalledTimes(2);
});
