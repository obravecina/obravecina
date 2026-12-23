import AxeBuilder from '@axe-core/playwright';
import { area, cui, ficha as fichaConArea } from './area-apoyo.js';
import { expect, test } from '@playwright/test';
import { CODIGO, PUNTO, prepararApi } from './apoyo.js';

/** T060: desde el mapa se llega al punto y, dentro del radio, se ofrece la cámara (FR-001); 011: en dos pasos. */

const ficha = {
  codigo: CODIGO,
  nombrePublico: 'Esquina del parque',
  ...PUNTO,
  radioM: 25,
  rumboRef: 90,
  inclinacionRef: 0,
  estado: 'activo',
  siluetaUrl: null,
  obra: { nombre: 'Obra de demostración', estado: 'activa' },
  parametros: {
    esperaGpsS: 30,
    disparoManualTrasS: 20,
    toleranciaRumboGrados: 15,
    toleranciaInclinacionGrados: 10,
    envioPendienteMaxHoras: 24,
  },
};

test('FR-001: desde el mapa se abre la llegada con la distancia y dentro del radio se ofrece la cámara', async ({
  page,
}) => {
  await prepararApi(page);
  await page.route('**/api/v1/mapa/puntos*', (r) => r.fulfill({ json: [ficha] }));

  await page.goto('/mapa?lang=es');
  await expect(page.getByRole('heading', { name: 'Mapa de obras y puntos' })).toBeVisible();

  // El marcador del lienzo también nombra el punto: la lista se elige por su enlace exacto.
  await expect(page.getByRole('button', { name: 'Ver el punto Esquina del parque' })).toBeVisible();
  const punto = page.getByRole('link', { name: 'Esquina del parque', exact: true });
  await expect(punto).toBeVisible();
  await page.getByRole('button', { name: 'Por obra' }).click();
  await expect(page.getByRole('heading', { name: 'Obra de demostración' })).toBeVisible();
  await punto.click();

  await expect(page).toHaveURL(new RegExp(`/p/${CODIGO}/llegada`));
  await expect(page.getByText(/\d+ m/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Abrir la cámara' })).toBeEnabled();
});

test('FR-001: en dos pasos, el marcador abre la tarjeta y «Ir al punto» lleva a la llegada', async ({
  page,
}) => {
  await prepararApi(page);
  await page.route('**/api/v1/mapa/puntos*', (r) => r.fulfill({ json: [ficha] }));

  await page.goto('/mapa?lang=es');
  const marcador = page.getByRole('button', { name: 'Ver el punto Esquina del parque' });
  await marcador.click();

  // Paso 1: elegir. La tarjeta aparece y la página sigue en el mapa.
  const tarjeta = page.getByRole('region', { name: 'Esquina del parque' });
  await expect(tarjeta).toBeVisible();
  await expect(marcador).toHaveAttribute('aria-pressed', 'true');
  await expect(page).toHaveURL(/\/mapa/);

  // Paso 2: ir.
  await tarjeta.getByRole('link', { name: 'Ir al punto' }).click();
  await expect(page).toHaveURL(new RegExp(`/p/${CODIGO}/llegada`));
});

test('FR-006 FR-009 SC-004 mapa con área sin infracciones graves o críticas de axe', async ({
  page,
}) => {
  await prepararApi(page);
  await page.route('**/api/v1/mapa/puntos*', (r) => r.fulfill({ json: [fichaConArea] }));
  await page.route('**/api/v1/obras/*/area', (r) => r.fulfill({ json: { area, cui } }));
  const respuesta = page.waitForResponse((r) => r.url().endsWith(`/api/v1/obras/${cui}/area`));
  await page.goto('/mapa?lang=es');
  expect((await respuesta).ok()).toBe(true);
  await expect(page.locator('.mapa-marcador')).toBeVisible();
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')).toEqual([]);
});
