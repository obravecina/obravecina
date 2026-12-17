import { expect, test } from '@playwright/test';
import { CODIGO, RUMBO_REF, enviarFotoProtegida, orientar, prepararApi } from './apoyo.js';

test('FR-001 FR-002: el QR abre la ficha del punto sin cuenta', async ({ page }) => {
  await prepararApi(page);
  await page.goto(`/p/${CODIGO}?lang=es`);
  await expect(page.getByRole('heading', { name: 'Esquina del parque' })).toBeVisible();
  await expect(page.getByText('Obra de demostración')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Ir al punto' })).toBeVisible();
});

test('FR-013: las explicaciones de permisos aparecen antes de pedirlos', async ({ page }) => {
  await prepararApi(page);
  await page.goto(`/p/${CODIGO}?lang=es`);
  await expect(page.getByText('La ubicación comprueba que estás en el punto.')).toBeVisible();

  await page.goto(`/p/${CODIGO}/captura?lang=es`);
  await page.getByRole('button', { name: 'Acepto' }).click();
  await expect(page.getByText('La cámara toma la foto del punto.')).toBeVisible();
  await expect(page.locator('video')).toHaveCount(0);
});

test('FR-005 FR-007 FR-011 FR-012: aviso fijo y disparo automático alineado, sin WebXR', async ({
  page,
}) => {
  const api = await prepararApi(page);
  await page.goto(`/p/${CODIGO}/captura?lang=es`);
  await page.getByRole('button', { name: 'Acepto' }).click();

  const aviso = page.getByText('No ingreses a la obra', { exact: false });
  await expect(aviso).toBeVisible();
  await expect(page.locator('video')).toHaveCount(0);

  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(page.locator('video')).toBeVisible();
  await expect(aviso).toBeVisible();
  expect(await page.evaluate(() => 'xr' in navigator && navigator.xr !== undefined)).toBe(false);

  await orientar(page, RUMBO_REF);
  await enviarFotoProtegida(page);
  await expect(page.getByText('Foto enviada')).toBeVisible();
  expect(api.capturas).toHaveLength(1);
  expect(api.capturas[0]).toMatchObject({ capturaManual: false, modoGuia: 'sin_silueta' });
  await expect(aviso).toBeVisible();
});
