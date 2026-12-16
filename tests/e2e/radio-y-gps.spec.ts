import { expect, test } from '@playwright/test';
import { CODIGO, PUNTO, prepararApi } from './apoyo.js';

// 1 grado de latitud mide unos 111 320 m.
const alNorte = (metros: number) => ({
  latitude: PUNTO.lat + metros / 111_320,
  longitude: PUNTO.lng,
});

test('FR-003: a 40 m no se habilita la cámara', async ({ page, context }) => {
  await prepararApi(page);
  await context.setGeolocation({ ...alNorte(40), accuracy: 5 });
  await page.goto(`/p/${CODIGO}/llegada?lang=es`);
  await expect(page.getByText(/40 m/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Abrir la cámara' })).toBeDisabled();
});

test('FR-003: con 60 m de precisión espera 30 s y habilita con "ubicación imprecisa"', async ({
  page,
  context,
}) => {
  await page.clock.install();
  await prepararApi(page);
  await context.setGeolocation({ ...alNorte(10), accuracy: 60 });
  await page.goto(`/p/${CODIGO}/llegada?lang=es`);

  const abrir = page.getByRole('button', { name: 'Abrir la cámara' });
  await expect(page.getByText(/Esperando una ubicación más precisa/)).toBeVisible();
  await expect(abrir).toBeDisabled();

  await page.clock.fastForward('00:31');
  await expect(abrir).toBeEnabled();
  await expect(page.getByText('Ubicación imprecisa')).toBeVisible();
});
