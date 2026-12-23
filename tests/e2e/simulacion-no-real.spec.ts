import { test, expect } from '@playwright/test';
import { es } from '../../apps/web/src/i18n/es.js';
import { CODIGO } from './apoyo.js';
import { prepararSimulacion } from './simulacion-apoyo.js';
test('FR-002 FR-003 SC-002 sin marca en ficha, llegada y ruta directa', async ({ page }) => {
  await prepararSimulacion(page, false);
  let camaras = 0;
  await page.exposeFunction('abrirCamaraPrueba', () => {
    camaras++;
  });
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      await Reflect.get(window, 'abrirCamaraPrueba')();
      throw Error();
    };
  });
  for (const ruta of ['', '/llegada', '/simulacion']) {
    const respuesta = page.waitForResponse((r) => r.url().includes('/publica/obras/'));
    await page.goto('/p/' + CODIGO + ruta + '?lang=es');
    await (await respuesta).finished();
    await page.evaluate(
      () =>
        new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        ),
    );
    await expect(page.getByText(es.simulacion.boton)).toHaveCount(0);
  }
  await expect(page.getByText(es.simulacion.noDisponible)).toBeVisible();
  await expect(page.getByRole('link', { name: es.simulacion.volver })).toHaveAttribute(
    'href',
    '/p/' + CODIGO,
  );
  expect(camaras).toBe(0);
});
