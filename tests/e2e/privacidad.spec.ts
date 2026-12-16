import { expect, test } from '@playwright/test';
import { CODIGO, prepararApi } from './apoyo.js';

test('FR-019: sin aceptar el aviso no se abre la cámara; otra versión lo vuelve a mostrar', async ({
  page,
}) => {
  await prepararApi(page);
  await page.goto(`/p/${CODIGO}/captura?lang=es`);

  const aceptar = page.getByRole('button', { name: 'Acepto' });
  await expect(aceptar).toBeVisible();
  await expect(page.getByRole('link', { name: /política de privacidad/ })).toHaveAttribute(
    'href',
    '/privacidad',
  );
  await expect(page.locator('video')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Continuar' })).toHaveCount(0);

  // Aceptar guarda la versión: al volver, el aviso no se repite.
  await aceptar.click();
  await expect(page.getByRole('button', { name: 'Continuar' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Continuar' })).toBeVisible();
  await expect(aceptar).toHaveCount(0);

  // Si la versión guardada es otra (el texto cambió), el aviso vuelve.
  await page.evaluate(
    () =>
      new Promise<void>((listo) => {
        const pedido = indexedDB.open('obravecina');
        pedido.onsuccess = () => {
          const tx = pedido.result.transaction('dispositivo', 'readwrite');
          tx.objectStore('dispositivo').put('otra-version', 'privacidadAceptada');
          tx.oncomplete = () => listo();
        };
      }),
  );
  await page.reload();
  await expect(aceptar).toBeVisible();
});
