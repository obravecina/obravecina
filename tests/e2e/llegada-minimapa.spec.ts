import { expect, test, type Page } from '@playwright/test';
import { area, cui } from './area-apoyo.js';
import { desplazar } from '../../packages/domain/src/geo.js';
import { CODIGO, PUNTO, prepararApi } from './apoyo.js';

const fichaMapa = {
  codigo: CODIGO,
  nombrePublico: 'Esquina del parque',
  ...PUNTO,
  radioM: 25,
  rumboRef: 90,
  inclinacionRef: 0,
  estado: 'activo',
  siluetaUrl: null,
  obra: { nombre: 'Obra de demostración', estado: 'activa', cui: '1234567' },
  parametros: {
    esperaGpsS: 30,
    disparoManualTrasS: 20,
    toleranciaRumboGrados: 15,
    toleranciaInclinacionGrados: 10,
    envioPendienteMaxHoras: 24,
  },
};

function vigilarRed(
  page: Page,
  origenPropio: string,
  coordenadasSecretas: { lat: number; lng: number }[],
) {
  const otrosOrigenes: string[] = [];
  const fugasUbicacion: string[] = [];
  page.on('request', (req) => {
    const url = req.url();
    if (!url.startsWith('http://') && !url.startsWith('https://')) return;
    if (new URL(url).origin !== origenPropio) {
      otrosOrigenes.push(url);
    }
    const cuerpo = req.postData() ?? '';
    for (const c of coordenadasSecretas) {
      const latTxt = c.lat.toFixed(4);
      const lngTxt = c.lng.toFixed(4);
      if (
        url.includes(latTxt) ||
        url.includes(lngTxt) ||
        cuerpo.includes(latTxt) ||
        cuerpo.includes(lngTxt)
      ) {
        fugasUbicacion.push(url);
      }
    }
  });
  return { otrosOrigenes, fugasUbicacion };
}

test('FR-002 FR-004 FR-005 FR-008 FR-009 FR-010 SC-001 SC-002: a 140 m, acercándose y dentro del radio con minimapa, rumbo cardinal y enlace al mapa, sin otros orígenes', async ({
  page,
  context,
  baseURL,
}) => {
  const pos140 = desplazar(PUNTO, 225, 140);
  const pos80 = desplazar(PUNTO, 225, 80);
  const pos10 = desplazar(PUNTO, 225, 10);
  const red = vigilarRed(page, new URL(baseURL ?? 'http://localhost:5173').origin, [
    pos140,
    pos80,
    pos10,
  ]);

  await prepararApi(page, { cui });
  await page.route('**/api/v1/publica/obras/*', (r) =>
    r.fulfill({ json: { obra: { demostracion: false } } }),
  );
  await page.route('**/api/v1/obras/*/area', (r) => r.fulfill({ json: { area, cui } }));
  const respuesta = page.waitForResponse((r) => r.url().endsWith(`/api/v1/obras/${cui}/area`));
  await page.route('**/api/v1/mapa/puntos*', (r) => r.fulfill({ json: [fichaMapa] }));
  await context.setGeolocation({ latitude: pos140.lat, longitude: pos140.lng, accuracy: 5 });

  await page.goto(`/p/${CODIGO}/llegada?lang=es`);

  const minimapa = page.getByRole('img', { name: /Mapa del punto Esquina del parque/ });
  expect((await respuesta).ok()).toBe(true);
  await expect(minimapa).toBeVisible();
  await expect(page.getByText(/Estás a 140 m\. Camina hacia el noreste\./)).toBeVisible();
  await expect(page.locator('main')).not.toContainText('°');
  await expect(page.getByRole('status')).toContainText('Lejos del punto');
  const botonCamara = page.getByRole('button', { name: 'Abrir la cámara' });
  await expect(botonCamara).toBeDisabled();

  // Se acerca a 80 m (≤ 4 × 25 m): pasa a «Acercándote».
  await context.setGeolocation({ latitude: pos80.lat, longitude: pos80.lng, accuracy: 5 });
  await expect(page.getByRole('status')).toContainText('Acercándote');
  await expect(botonCamara).toBeDisabled();

  // Entra al radio (10 m): pasa a «Listo para capturar» y habilita la cámara.
  await context.setGeolocation({ latitude: pos10.lat, longitude: pos10.lng, accuracy: 5 });
  await expect(page.getByRole('status')).toContainText('Listo para capturar');
  await expect(botonCamara).toBeEnabled();

  // «Ver en el mapa» abre /mapa?punto=<codigo> con el punto elegido y su tarjeta abierta.
  await page.getByRole('link', { name: 'Ver en el mapa' }).click();
  await expect(page).toHaveURL(new RegExp(`/mapa\\?punto=${CODIGO}`));
  await expect(page.getByRole('region', { name: 'Esquina del parque' })).toBeVisible();

  expect(red.otrosOrigenes).toEqual([]);
  expect(red.fugasUbicacion).toEqual([]);
});

test('FR-002 FR-009 SC-001 SC-002: a 1000 km no muestra ninguna cifra de distancia, avisa con discreción y centra el minimapa en el punto', async ({
  page,
  context,
  baseURL,
}) => {
  const posLejana = desplazar(PUNTO, 0, 1_000_000);
  const red = vigilarRed(page, new URL(baseURL ?? 'http://localhost:5173').origin, [posLejana]);

  await prepararApi(page);
  await context.setGeolocation({ latitude: posLejana.lat, longitude: posLejana.lng, accuracy: 10 });
  await page.goto(`/p/${CODIGO}/llegada?lang=es`);

  await expect(page.getByRole('img', { name: 'Mapa del punto Esquina del parque' })).toBeVisible();
  await expect(page.getByText(/Estás lejos de este punto/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Abrir la cámara' })).toBeDisabled();

  const texto = await page.locator('main').innerText();
  expect(texto).not.toMatch(/\d[\d\s.,]*\s*(?:m|km)\b/);
  expect(texto).not.toContain('°');
  expect(red.otrosOrigenes).toEqual([]);
  expect(red.fugasUbicacion).toEqual([]);
});

test('FR-002 FR-009 SC-001 SC-002: con permiso de ubicación denegado muestra el aviso sin cifras y el minimapa centrado', async ({
  page,
  context,
  baseURL,
}) => {
  const red = vigilarRed(page, new URL(baseURL ?? 'http://localhost:5173').origin, []);
  await context.clearPermissions();
  await prepararApi(page);
  // Fuerza permiso denegado de geolocalización de forma determinista.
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
  await expect(page.getByRole('img', { name: 'Mapa del punto Esquina del parque' })).toBeVisible();
  await expect(page.getByText(/No tenemos tu ubicación/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Abrir la cámara' })).toBeDisabled();

  const texto = await page.locator('main').innerText();
  expect(texto).not.toMatch(/\d[\d\s.,]*\s*(?:m|km)\b/);
  expect(red.otrosOrigenes).toEqual([]);
});
