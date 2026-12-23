import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { abrirCamara, orientar, prepararApi, PUNTO } from './apoyo.js';
import { es } from '../../apps/web/src/i18n/es.js';

test('FR-006 FR-010 FR-014: distancia, encuadre y mapa accesible fuera del radio', async ({
  page,
  context,
}) => {
  await prepararApi(page, { cui: 'demo' });
  await page.route('**/api/v1/mapa/zonas', (r) => r.fulfill({ json: [] }));
  await page.route('**/api/v1/publica/obras/demo*', (r) =>
    r.fulfill({ json: { obra: { demostracion: true } } }),
  );
  await page.route('**/api/v1/obras/demo/area', (r) => r.fulfill({ json: { area: null } }));
  await context.setGeolocation({ latitude: PUNTO.lat + 0.001, longitude: PUNTO.lng, accuracy: 4 });
  await abrirCamara(page);
  await expect(page.getByText(/111\s*m/)).toBeInViewport();
  await expect(page.getByText(es.captura.guia.llegada)).toBeInViewport();
  await expect(page.getByTestId('mapa-captura')).toBeVisible();
  await expect(page.getByText(es.simulacion.boton)).toBeInViewport();
  await orientar(page, 65, 18);
  await expect(page.locator('.guia-hud')).toContainText('→ 25°');
  await expect(page.locator('.guia-hud')).toContainText('↓ 18°');
  await expect(page.locator('.minimapa-cono')).toBeAttached();
  await page.getByRole('button', { name: es.captura.guia.centrar }).click();
  const { violations } = await new AxeBuilder({ page })
    .include('.guia-captura')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(violations.map((v) => v.id)).toEqual([]);
  await context.setGeolocation({ latitude: PUNTO.lat, longitude: PUNTO.lng, accuracy: 4 });
  await expect(page.getByText(es.llegada.estado.listo)).toBeInViewport();
  await expect(page.getByTestId('mapa-captura')).toHaveCount(0);
});
test('FR-008 FR-011: portátil sin orientación y cámara preferida', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await prepararApi(page);
  await page.addInitScript(() => {
    const media = navigator.mediaDevices;
    const abrir = media.getUserMedia.bind(media);
    media.getUserMedia = (c) => {
      document.body.dataset.video = JSON.stringify(c?.video);
      return abrir(c);
    };
    media.enumerateDevices = async () => [];
  });
  await abrirCamara(page);
  await expect(page.locator('body')).toHaveAttribute(
    'data-video',
    JSON.stringify({ facingMode: { ideal: 'environment' } }),
  );
  await expect(page.getByText(es.captura.guia.sinSensores)).toBeVisible();
  await expect(page.getByText(/este \(90°\)/)).toBeVisible();
  await expect(page.getByRole('button', { name: es.captura.guia.cambiar })).toHaveCount(0);
});

test('FR-009 FR-011: lejos del punto, cambia entre dos cámaras sin mostrar distancias', async ({
  page,
  context,
}) => {
  await prepararApi(page);
  await context.setGeolocation({ latitude: PUNTO.lat + 1, longitude: PUNTO.lng, accuracy: 4 });
  await page.addInitScript(() => {
    const media = navigator.mediaDevices;
    const abrir = media.getUserMedia.bind(media);
    media.getUserMedia = async (c) => {
      if (typeof c?.video === 'object' && c.video.deviceId)
        document.body.dataset.cambio = JSON.stringify(c.video.deviceId);
      return abrir({ video: true, audio: false });
    };
    media.enumerateDevices = async () =>
      ['a', 'b'].map((deviceId) => ({ kind: 'videoinput', deviceId }) as MediaDeviceInfo);
  });
  await abrirCamara(page);
  await expect(page.getByText(es.llegada.avisoLejos)).toBeVisible();
  await page.getByRole('button', { name: es.captura.guia.cambiar }).click();
  await expect(page.locator('body')).toHaveAttribute('data-cambio', JSON.stringify({ exact: 'b' }));
  await expect(page.locator('.minimapa-marcador-ubicacion')).toHaveCount(0);
});
