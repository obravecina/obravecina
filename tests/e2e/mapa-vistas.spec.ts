import { test, expect, type Page } from '@playwright/test';
import { prepararApi, PUNTO } from './apoyo.js';
async function abrir(page: Page) {
  await prepararApi(page);
  const puntos = ['A', 'B'].map((codigo, i) => ({
    ...PUNTO,
    codigo,
    nombrePublico: codigo,
    lat: PUNTO.lat + (1 - i) * 0.001,
    obra: { nombre: 'Obra demo', cui: '1234567' },
  }));
  await page.route('**/api/v1/mapa/puntos*', (r) => r.fulfill({ json: puntos }));
  await page.goto('/mapa?lang=es');
  await expect(page.locator('.mapa-lista li')).toHaveCount(2);
}
test('FR-001 FR-002 FR-003 FR-004 FR-005 SC-001 vistas y selección', async ({ page }) => {
  await abrir(page);
  await expect(page.getByRole('button', { name: 'Cercanos', pressed: true })).toBeVisible();
  await expect(page.locator('.mapa-lista a').first()).toHaveText('B');
  await page.getByRole('button', { name: 'Por obra' }).click();
  await expect(page.getByRole('link', { name: 'Proponer un punto' })).toHaveCount(1);
  await page.locator('.mapa-lista button').first().click();
  await expect(page.locator('.mapa-lista [aria-current=true]')).toHaveCount(1);
  await expect(page.getByRole('region', { name: 'A', exact: true })).toHaveCount(1);
});

for (const width of [360, 1280]) {
  test(`FR-007 SC-002 disposición a ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await abrir(page);
    const mapa = await page.locator('.mapa-lienzo').boundingBox();
    const lista = await page.locator('.mapa-listado').boundingBox();
    if (!mapa || !lista) throw new Error('Falta el mapa o la lista');
    if (width === 360) expect(lista.y).toBeGreaterThanOrEqual(mapa.y + mapa.height);
    else {
      expect(lista.x).toBeGreaterThanOrEqual(mapa.x + mapa.width);
      expect(mapa.width / lista.width).toBeCloseTo(1.5, 1);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    );
  });
}
