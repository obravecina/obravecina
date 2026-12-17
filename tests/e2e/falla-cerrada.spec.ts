import { expect, test } from '@playwright/test';
import { abrirCamara, orientar, prepararApi, RUMBO_REF } from './apoyo.js';

/**
 * T024: con el modelo alterado o la red de modelos cortada, no sale ningún pedido de
 * subida; aparece el aviso de foto pendiente (FR-007, SC-005).
 */

test('FR-007 SC-005: con el modelo alterado no sale ningún pedido de subida y la foto queda pendiente', async ({
  page,
}) => {
  const api = await prepararApi(page);
  const subidas: string[] = [];
  page.on('request', (pedido) => {
    const url = pedido.url();
    if (
      pedido.method() === 'POST' &&
      (url.includes('/api/v1/capturas') || url.includes('subida'))
    ) {
      subidas.push(url);
    }
  });

  await page.route('**/modelos/*.onnx', async (ruta) => {
    await ruta.fulfill({
      status: 200,
      contentType: 'application/octet-stream',
      body: Buffer.from('modelo-alterado-sin-la-huella'),
    });
  });

  await abrirCamara(page);
  await orientar(page, RUMBO_REF);
  await page.getByRole('button', { name: 'Tomar la foto' }).click();

  await expect(
    page.getByText(/guardada en este teléfono|saved on this phone|queda pendiente|stays pending/i),
  ).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole('button', { name: /Enviar|Send/ })).toHaveCount(0);
  expect(api.capturas).toHaveLength(0);
  expect(subidas).toEqual([]);
});

test('FR-007 SC-005: con la red de modelos cortada no se sube nada y aparece el aviso', async ({
  page,
}) => {
  const api = await prepararApi(page);
  const subidas: string[] = [];
  page.on('request', (pedido) => {
    const url = pedido.url();
    if (url.includes('/api/v1/capturas') && pedido.method() !== 'GET') subidas.push(url);
    if (url.includes('/subida')) subidas.push(url);
  });

  await page.route('**/modelos/**', (ruta) => ruta.abort('failed'));

  await abrirCamara(page);
  await orientar(page, RUMBO_REF);
  await page.getByRole('button', { name: 'Tomar la foto' }).click();

  await expect(
    page.getByText(/guardada en este teléfono|saved on this phone|queda pendiente|stays pending/i),
  ).toBeVisible({ timeout: 30_000 });
  expect(api.capturas).toHaveLength(0);
  expect(subidas.filter((u) => !u.includes('/disponibilidad'))).toEqual([]);
});
