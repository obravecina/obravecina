import { expect, test } from '@playwright/test';
import {
  SILUETA_URL,
  abrirCamara,
  denegarOrientacion,
  enviarFotoProtegida,
  pedidosOrientacion,
  prepararApi,
} from './apoyo.js';

test('FR-008: con la orientación denegada, la app lo explica, no vuelve a pedir el permiso y dispara sola por la silueta', async ({
  page,
}) => {
  const api = await prepararApi(page, { siluetaUrl: SILUETA_URL });
  await denegarOrientacion(page);
  await abrirCamara(page);

  await expect(
    page.getByText('No diste permiso para la orientación. La guía usará solo la silueta.'),
  ).toBeVisible();
  await expect(page.getByText('No ingreses a la obra', { exact: false })).toBeVisible();
  expect(await pedidosOrientacion(page)).toBe(1);

  await enviarFotoProtegida(page);
  await expect(page.getByText('Foto enviada')).toBeVisible();
  expect(await pedidosOrientacion(page)).toBe(1);
  expect(api.capturas).toHaveLength(1);
  expect(api.capturas[0]).toMatchObject({ capturaManual: false, modoGuia: 'solo_silueta' });
});
