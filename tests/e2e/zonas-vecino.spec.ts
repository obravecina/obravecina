import { expect, test } from '@playwright/test';
import { abrirCamara, orientar, prepararApi, RUMBO_REF } from './apoyo.js';

/**
 * T028: tocar agrega una zona, "deshacer" la quita y las automáticas no se pueden quitar;
 * se puede hacer con teclado (FR-005).
 */

async function fotoLista(page: import('@playwright/test').Page) {
  await abrirCamara(page);
  await orientar(page, RUMBO_REF);
  await expect(page.getByRole('img', { name: /foto protegida|protected photo/i })).toBeVisible({
    timeout: 30_000,
  });
}

test('FR-005: tocar agrega una zona y deshacer la quita; las automáticas no se quitan', async ({
  page,
}) => {
  await prepararApi(page);
  await fotoLista(page);

  const foto = page.getByRole('img', { name: /foto protegida|protected photo/i });
  await expect(page.getByTestId('zonas-vecino')).toHaveAttribute('data-cantidad', '0');
  await expect(
    page.getByRole('button', { name: /quitar zona automática|remove automatic/i }),
  ).toHaveCount(0);

  const caja = await foto.boundingBox();
  expect(caja).toBeTruthy();
  if (!caja) return;
  await page.mouse.click(caja.x + caja.width * 0.4, caja.y + caja.height * 0.4);
  await expect(page.getByTestId('zonas-vecino')).toHaveAttribute('data-cantidad', '1');

  await page.getByRole('button', { name: /Deshacer|Undo/ }).click();
  await expect(page.getByTestId('zonas-vecino')).toHaveAttribute('data-cantidad', '0');
  await expect(page.getByRole('img', { name: /foto protegida|protected photo/i })).toBeVisible();
  await expect(
    page.getByRole('button', { name: /quitar zona automática|remove automatic/i }),
  ).toHaveCount(0);
});

test('FR-005: las zonas del vecino se pueden agregar y deshacer con el teclado', async ({
  page,
}) => {
  await prepararApi(page);
  await fotoLista(page);

  const zona = page.getByRole('application', { name: /zonas|zones|foto protegida|protected/i });
  await zona.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('zonas-vecino')).toHaveAttribute('data-cantidad', '1');
  await page.keyboard.press('Backspace');
  await expect(page.getByTestId('zonas-vecino')).toHaveAttribute('data-cantidad', '0');
});
