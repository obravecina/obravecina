import { expect, test } from '@playwright/test';
import { CODIGO, abrirCamara, enviarFotoProtegida, prepararApi } from './apoyo.js';

test('FR-009: el disparo manual aparece a los 20 s y marca la captura', async ({ page }) => {
  await page.clock.install();
  const api = await prepararApi(page);
  await abrirCamara(page);

  const manual = page.getByRole('button', { name: 'Tomar la foto' });
  await expect(manual).toHaveCount(0);
  await page.clock.fastForward('00:21');
  await manual.click();
  await enviarFotoProtegida(page);
  await expect(page.getByText('Foto enviada')).toBeVisible();
  expect(api.capturas[0]).toMatchObject({ capturaManual: true });
});

test('FR-017: un segundo intento el mismo día se avisa antes de abrir la cámara', async ({
  page,
}) => {
  await prepararApi(page, { disponible: false });
  await page.goto(`/p/${CODIGO}/captura?lang=es`);
  await page.getByRole('button', { name: 'Acepto' }).click();

  await expect(page.getByText(/Ya tomaste una foto de este punto hoy/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Continuar' })).toHaveCount(0);
  await expect(page.locator('video')).toHaveCount(0);
});
