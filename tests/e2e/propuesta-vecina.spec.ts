import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { orientar, prepararApi } from './apoyo.js';

/**
 * T019: la vecina propone un punto desde afuera de la obra (005 US1; FR-001, FR-002, FR-005,
 * FR-016). La API es falsa; el filtro de datos personales del motivo es del servidor y lo prueban
 * las pruebas de la ruta. Solo datos de demostración (principio X).
 */

const CUI = '1234567';
const ID = '00000000-0000-4000-8000-000000000501';
const FOTO = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), 'recursos/silueta-punto-demo.png'),
);
// Un cuadrado al norte de la ubicación de las pruebas (-12.0464, -77.0428), a unos 45 m.
const AREA = {
  type: 'Polygon',
  coordinates: [
    [
      [-77.0432, -12.046],
      [-77.0424, -12.046],
      [-77.0424, -12.045],
      [-77.0432, -12.045],
      [-77.0432, -12.046],
    ],
  ],
};

async function prepararPropuestas(page: Page): Promise<{ reservas: Record<string, unknown>[] }> {
  const api = { reservas: [] as Record<string, unknown>[] };
  await prepararApi(page);
  await page.route(`**/api/v1/obras/${CUI}/propuestas/disponibilidad`, (r) =>
    r.fulfill({
      json: {
        aceptaPropuestas: true,
        enMaximo: false,
        area: AREA,
        parametros: { distanciaMaxM: 80, motivoMaxCaracteres: 140, esperaGpsS: 5 },
      },
    }),
  );
  await page.route('**/api/v1/propuestas', (r) => {
    api.reservas.push(r.request().postDataJSON() as Record<string, unknown>);
    return r.fulfill({
      status: 201,
      json: {
        id: ID,
        secretoSubida: 'S'.repeat(43),
        subida: { url: 'http://localhost:5173/subida-falsa', campos: { key: 'demo' } },
        expiraEn: new Date(Date.now() + 300_000).toISOString(),
      },
    });
  });
  await page.route(`**/api/v1/propuestas/${ID}/confirmar`, (r) =>
    r.fulfill({ status: 201, json: { codigo: 'ABCD-EFGH-JKMN' } }),
  );
  return api;
}

async function proponer(page: Page, idioma: 'es' | 'en') {
  const t =
    idioma === 'es'
      ? {
          aceptar: 'Acepto',
          seguir: 'Seguir',
          foto: 'Tomar la foto',
          motivo: 'Motivo (una línea)',
          enviar: 'Enviar propuesta',
        }
      : {
          aceptar: 'I accept',
          seguir: 'Continue',
          foto: 'Take the photo',
          motivo: 'Reason (one line)',
          enviar: 'Send proposal',
        };
  await page.goto(`/obras/${CUI}/proponer?lang=${idioma}`);
  await page
    .getByRole('button', { name: t.aceptar })
    .click({ timeout: 5_000 })
    .catch(() => undefined);
  const seguir = page.getByRole('button', { name: t.seguir });
  await expect(seguir).toBeEnabled({ timeout: 20_000 });
  await seguir.click();
  return t;
}

test('FR-001: aviso de no ingresar, sin campo de dirección, rumbo por brújula y código de 12 caracteres', async ({
  page,
}) => {
  const api = await prepararPropuestas(page);
  const t = await proponer(page, 'es');
  await expect(page.getByText('No ingreses a la obra', { exact: false })).toBeVisible();
  await expect(page.getByLabel(/direcci[oó]n/i)).toHaveCount(0);

  await orientar(page, 90);
  await expect(page.getByText('Rumbo elegido: 90°')).toBeVisible();
  await page.locator('input[type=file]').setInputFiles({
    name: 'foto.png',
    mimeType: 'image/png',
    buffer: FOTO,
  });
  await expect(page.getByRole('button', { name: 'Enviar' })).toBeVisible({ timeout: 45_000 });
  await page.getByRole('button', { name: 'Enviar' }).click();

  await page.getByLabel(t.motivo).fill('Desde aquí se ve toda la obra');
  await page.getByRole('button', { name: t.enviar }).click();
  await expect(page.getByText(/[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}/)).toBeVisible();
  expect(api.reservas[0]).toMatchObject({ cui: CUI, rumbo: 90, rumboOrigen: 'brujula' });
});

test('FR-002: sin brújula, tocar el mapa fija el rumbo y la propuesta lo declara así', async ({
  page,
}) => {
  const api = await prepararPropuestas(page);
  await page.addInitScript(() => {
    Object.defineProperty(DeviceOrientationEvent, 'requestPermission', {
      configurable: true,
      value: async () => 'denied',
    });
  });
  const t = await proponer(page, 'es');
  await page.getByTestId('mapa-propuesta').click({ position: { x: 150, y: 20 } });
  await expect(page.getByText(/Rumbo elegido: \d+°/)).toBeVisible();
  await page.locator('input[type=file]').setInputFiles({
    name: 'foto.png',
    mimeType: 'image/png',
    buffer: FOTO,
  });
  await expect(page.getByRole('button', { name: 'Enviar' })).toBeVisible({ timeout: 45_000 });
  await page.getByRole('button', { name: 'Enviar' }).click();
  await page.getByLabel(t.motivo).fill('Buena vista');
  await page.getByRole('button', { name: t.enviar }).click();
  await expect(page.getByText(/[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}/)).toBeVisible();
  expect(api.reservas[0]).toMatchObject({ rumboOrigen: 'mapa' });
});

test('FR-005: el código queda en «Mis propuestas» de este teléfono', async ({ page }) => {
  await prepararPropuestas(page);
  const t = await proponer(page, 'es');
  await orientar(page, 90);
  await page.locator('input[type=file]').setInputFiles({
    name: 'foto.png',
    mimeType: 'image/png',
    buffer: FOTO,
  });
  await expect(page.getByRole('button', { name: 'Enviar' })).toBeVisible({ timeout: 45_000 });
  await page.getByRole('button', { name: 'Enviar' }).click();
  await page.getByLabel(t.motivo).fill('Buena vista');
  await page.getByRole('button', { name: t.enviar }).click();
  await page.getByRole('link', { name: 'Mis propuestas' }).last().click();
  await expect(page.getByText('ABCD-EFGH-JKMN', { exact: false })).toBeVisible();
});

test('FR-016: la pantalla de proponer sale entera en inglés con ?lang=en', async ({ page }) => {
  await prepararPropuestas(page);
  await proponer(page, 'en');
  await expect(page.getByRole('heading', { name: 'Step 2: direction and photo' })).toBeVisible();
  await expect(page.getByText('Do not enter the project', { exact: false })).toBeVisible();
});
