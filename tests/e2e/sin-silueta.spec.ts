import { expect, test } from '@playwright/test';
import {
  RUMBO_REF,
  abrirCamara,
  denegarOrientacion,
  enviarFotoProtegida,
  orientar,
  prepararApi,
} from './apoyo.js';

test('FR-010: sin foto aprobada, la guía usa el rumbo y la inclinación de referencia', async ({
  page,
}) => {
  const api = await prepararApi(page);
  await abrirCamara(page);

  await expect(
    page.getByText(
      'Este punto todavía no tiene foto de referencia. La guía usa la brújula y la inclinación.',
    ),
  ).toBeVisible();

  await orientar(page, 0, 0);
  await expect(page.getByText('Foto enviada')).toHaveCount(0);
  await page.waitForTimeout(1500);
  await expect(page.getByText('Foto enviada')).toHaveCount(0);
  expect(api.capturas).toHaveLength(0);

  await orientar(page, RUMBO_REF, 40);
  await page.waitForTimeout(1500);
  await expect(page.getByText('Foto enviada')).toHaveCount(0);
  expect(api.capturas).toHaveLength(0);

  await orientar(page, RUMBO_REF, 0);
  await enviarFotoProtegida(page);
  await expect(page.getByText('Foto enviada')).toBeVisible();
  expect(api.capturas).toHaveLength(1);
  expect(api.capturas[0]).toMatchObject({ capturaManual: false, modoGuia: 'sin_silueta' });
});

test('FR-010: sin brújula y sin silueta, ofrece el disparo manual y mantiene el aviso', async ({
  page,
}) => {
  const api = await prepararApi(page);
  await denegarOrientacion(page);
  await abrirCamara(page);

  const aviso = page.getByText('No ingreses a la obra', { exact: false });
  await expect(aviso).toBeVisible();
  await expect(
    page.getByText('No hay brújula ni silueta para alinear. Puedes tomar la foto con el botón.'),
  ).toBeVisible();

  const manual = page.getByRole('button', { name: 'Tomar la foto' });
  await expect(manual).toBeVisible();
  await expect(aviso).toBeVisible();
  await manual.click();
  await enviarFotoProtegida(page);
  await expect(page.getByText('Foto enviada')).toBeVisible();
  await expect(aviso).toBeVisible();
  expect(api.capturas).toHaveLength(1);
  expect(api.capturas[0]).toMatchObject({ capturaManual: true, modoGuia: 'manual' });
});
