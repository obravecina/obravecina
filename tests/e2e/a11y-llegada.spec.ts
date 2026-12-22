import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { desplazar } from '../../packages/domain/src/geo.js';
import { CODIGO, PUNTO, prepararApi } from './apoyo.js';

async function sinViolacionesSeriasNiCriticas(page: Page): Promise<void> {
  const resultado = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag22aa'])
    .analyze();
  const graves = resultado.violations.filter(
    (v) => v.impact === 'serious' || v.impact === 'critical',
  );
  expect(graves, JSON.stringify(graves, null, 2)).toEqual([]);
}

test('FR-006 FR-012 SC-004: axe sin violaciones serias ni críticas en la llegada (cerca, lejos y sin GPS) y el minimapa no atrapa foco', async ({
  page,
  context,
}) => {
  await prepararApi(page);

  // 1. Cerca (80 m → «Acercándote»).
  const cerca = desplazar(PUNTO, 225, 80);
  await context.setGeolocation({ latitude: cerca.lat, longitude: cerca.lng, accuracy: 5 });
  await page.goto(`/p/${CODIGO}/llegada?lang=es`);
  const minimapa = page.getByRole('img', { name: /Mapa del punto Esquina del parque/ });
  await expect(minimapa).toBeVisible();
  await expect(page.getByRole('status')).toContainText('Acercándote');
  await sinViolacionesSeriasNiCriticas(page);

  // FR-012: ningún recorrido con Tab pone el foco dentro del minimapa no interactivo.
  for (let i = 0; i < 8; i++) {
    await page.keyboard.press('Tab');
    const focoEnMinimapa = await page.evaluate(() =>
      Boolean(document.activeElement?.closest('.minimapa')),
    );
    expect(focoEnMinimapa).toBe(false);
  }

  // También en inglés.
  await page.goto(`/p/${CODIGO}/llegada?lang=en`);
  await expect(page.getByRole('status')).toContainText('Getting closer');
  await sinViolacionesSeriasNiCriticas(page);

  // 2. Lejos (1000 km).
  const lejos = desplazar(PUNTO, 0, 1_000_000);
  await context.setGeolocation({ latitude: lejos.lat, longitude: lejos.lng, accuracy: 10 });
  await page.goto(`/p/${CODIGO}/llegada?lang=es`);
  await expect(page.getByText(/Estás lejos de este punto/)).toBeVisible();
  await sinViolacionesSeriasNiCriticas(page);

  // 3. Sin GPS (permiso denegado).
  await page.addInitScript(() => {
    navigator.geolocation.watchPosition = (_ok, err) => {
      err?.({
        code: 1,
        message: 'User denied Geolocation',
        PERMISSION_DENIED: 1,
        POSITION_UNAVAILABLE: 2,
        TIMEOUT: 3,
      } as GeolocationPositionError);
      return 1;
    };
  });
  await page.goto(`/p/${CODIGO}/llegada?lang=es`);
  await expect(page.getByText(/No tenemos tu ubicación/)).toBeVisible();
  await sinViolacionesSeriasNiCriticas(page);
});
