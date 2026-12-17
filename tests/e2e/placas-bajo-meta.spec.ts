import { expect, test, type Page } from '@playwright/test';
import { CODIGO, abrirCamara, orientar, prepararApi, RUMBO_REF } from './apoyo.js';

const AVISO_ES =
  'Esta versión puede no detectar todas las placas. Toca las que veas para cubrirlas.';
const AVISO_EN = 'This version may not detect every plate. Tap the ones you see to cover them.';

async function detectores(page: Page, bajoMeta: boolean) {
  await page.route('**/api/v1/detectores', (r) =>
    r.fulfill({
      json: [
        { nombre: 'caras', version: '2023mar', bajoMeta: false },
        { nombre: 'placas', version: '2023mar', bajoMeta },
      ],
    }),
  );
}

test('FR-018: con placas bajo la meta, el aviso aparece en la captura y en la revisión, en es y en', async ({
  page,
}) => {
  await prepararApi(page);
  await detectores(page, true);
  await page.goto(`/p/${CODIGO}/captura?lang=es`);
  await page.getByRole('button', { name: 'Acepto' }).click();
  await expect(page.getByText(AVISO_ES)).toBeVisible();
  await page.getByRole('button', { name: 'English' }).click();
  await expect(page.getByText(AVISO_EN)).toBeVisible();
  await page.getByRole('button', { name: 'Español' }).click();

  await abrirCamara(page);
  await expect(page.getByText(AVISO_ES)).toBeVisible();
  await orientar(page, RUMBO_REF);
  await expect(page.getByRole('img', { name: /foto protegida|protected photo/i })).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByText(AVISO_ES)).toBeVisible();
  await page.getByRole('button', { name: 'English' }).click();
  await expect(page.getByText(AVISO_EN)).toBeVisible();
});

test('FR-018: con un detector que cumple la meta, el aviso no aparece', async ({ page }) => {
  await prepararApi(page);
  await detectores(page, false);
  await page.goto(`/p/${CODIGO}/captura?lang=es`);
  await page.getByRole('button', { name: 'Acepto' }).click();
  await expect(page.getByText(AVISO_ES)).toHaveCount(0);
  await abrirCamara(page);
  await expect(page.getByText(AVISO_ES)).toHaveCount(0);
  await orientar(page, RUMBO_REF);
  await expect(page.getByRole('button', { name: 'Enviar' })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(AVISO_ES)).toHaveCount(0);
});
