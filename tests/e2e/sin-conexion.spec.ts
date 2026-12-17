import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import {
  abrirCamara,
  enviarFotoProtegida,
  esperarModelos,
  prepararApi,
  type Api,
} from './apoyo.js';

/** Toma una foto manual sin red: la API falla y el navegador se declara fuera de línea. */
async function capturarSinRed(page: Page, context: BrowserContext, api: Api) {
  await abrirCamara(page);
  await esperarModelos(page);
  api.sinRed = true;
  await context.setOffline(true);
  await page.clock.fastForward('00:21');
  await page.getByRole('button', { name: 'Tomar la foto' }).click();
  await enviarFotoProtegida(page);
  await expect(page.getByText(/quedó en Pendientes/)).toBeVisible();
}

test('FR-018: sin red la foto queda pendiente y se envía al volver la conexión', async ({
  page,
  context,
}) => {
  await page.clock.install();
  const api = await prepararApi(page);
  await capturarSinRed(page, context, api);
  expect(api.capturas).toHaveLength(0);

  api.sinRed = false;
  await context.setOffline(false);
  await expect.poll(() => api.capturas.length).toBe(1);
  expect(api.capturas[0]).toMatchObject({ desdeCola: true });
});

test('FR-018: a las 24 h la foto pendiente se borra con aviso', async ({ page, context }) => {
  await page.clock.install();
  const api = await prepararApi(page);
  await capturarSinRed(page, context, api);

  await page.clock.fastForward('24:01:00');
  api.sinRed = false;
  await context.setOffline(false);

  await expect(page.getByText(/no se enviaron a tiempo/)).toBeVisible();
  expect(api.capturas).toHaveLength(0);
});

test('FR-018: la foto sin enviar aparece en Pendientes y el vecino puede borrarla', async ({
  page,
  context,
}) => {
  await page.clock.install();
  const api = await prepararApi(page);
  await capturarSinRed(page, context, api);

  await page.getByRole('link', { name: 'Pendientes' }).click();
  const borrar = page.getByRole('button', { name: /Borrar la foto del punto/ });
  await expect(borrar).toHaveCount(1);
  await borrar.click();
  await expect(page.getByText(/No tienes fotos pendientes/)).toBeVisible();

  api.sinRed = false;
  await context.setOffline(false);
  await page.clock.fastForward('00:05');
  expect(api.capturas).toHaveLength(0);
});
