import { expect, test } from '@playwright/test';
import { es } from '../../apps/web/src/i18n/es.js';
import { CODIGO } from './apoyo.js';
import { bases, prepararSimulacion, vigilar } from './simulacion-apoyo.js';
const s = es.simulacion;
test('FR-001 FR-004 FR-005 FR-006 FR-007 FR-008 FR-009 FR-012 SC-001 foto local lejos del punto', async ({
  page,
  context,
}) => {
  test.setTimeout(90000);
  await context.setGeolocation({ latitude: 0, longitude: 0 });
  await prepararSimulacion(page, true);
  await page.goto('/p/' + CODIGO + '?lang=es');
  const boton = page.getByRole('link', { name: s.boton });
  await expect(boton).toBeVisible();
  expect((await boton.boundingBox())?.height).toBeGreaterThanOrEqual(44);
  const antes = await bases(page);
  const fallos = vigilar(page);
  await page.evaluate(() => {
    const marcar = () => (document.documentElement.dataset.accesoLocal = '1');
    for (const [objeto, metodo] of [
      [navigator.storage, 'getDirectory'],
      [navigator.geolocation, 'getCurrentPosition'],
      [navigator.geolocation, 'watchPosition'],
      ...['put', 'add', 'delete', 'clear'].map((m) => [IDBObjectStore.prototype, m] as const),
    ] as const) {
      const original = Reflect.get(objeto, metodo);
      Reflect.set(objeto, metodo, function (this: unknown, ...args: unknown[]) {
        marcar();
        return Reflect.apply(original, this, args);
      });
    }
  });
  await boton.click();
  await expect(page).toHaveTitle(s.tituloPagina);
  await expect(page.locator('.silueta-simulacion')).toHaveCSS('opacity', '0.6');
  await expect(page.getByText(s.etiqueta)).toBeVisible();
  await page.getByRole('button', { name: s.tomar }).click();
  await expect(page.getByRole('img', { name: es.difuminado.fotoProtegida })).toBeVisible({
    timeout: 60000,
  });
  await expect(page.getByText(s.etiqueta)).toBeVisible();
  await page.getByRole('button', { name: s.confirmar }).click();
  await expect(page.getByText(s.final)).toBeVisible();
  await expect(page.getByText(s.etiqueta)).toBeVisible();
  await expect(page.getByRole('textbox')).toHaveCount(0);
  await expect(page.locator('html')).not.toHaveAttribute('data-acceso-local', '1');
  expect(await bases(page)).toEqual(antes);
  expect(fallos).toEqual([]);
});
