import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import {
  abrirCamara,
  CODIGO,
  enviarFotoProtegida,
  esperarModelos,
  prepararApi,
  PUNTO,
  type Api,
} from './apoyo.js';

/** Toma una foto manual sin red: la API falla y el navegador se declara fuera de línea. */
async function capturarSinRed(page: Page, context: BrowserContext, api: Api) {
  await abrirCamara(page);
  await esperarModelos(page);
  api.sinRed = true;
  await context.setOffline(true);
  await page.clock.fastForward('00:21');
  await page.getByRole('button', { name: 'Tomar la foto' }).click();
  await enviarFotoProtegida(page);
  await expect(page.getByText(/quedó en Pendientes/)).toBeVisible();
}

test('FR-018: sin red la foto queda pendiente y se envía al volver la conexión', async ({
  page,
  context,
}) => {
  await page.clock.install();
  const api = await prepararApi(page);
  await capturarSinRed(page, context, api);
  expect(api.capturas).toHaveLength(0);

  api.sinRed = false;
  await context.setOffline(false);
  await expect.poll(() => api.capturas.length).toBe(1);
  expect(api.capturas[0]).toMatchObject({ desdeCola: true });
});

test('FR-018: a las 24 h la foto pendiente se borra con aviso', async ({ page, context }) => {
  await page.clock.install();
  const api = await prepararApi(page);
  await capturarSinRed(page, context, api);

  await page.clock.fastForward('24:01:00');
  api.sinRed = false;
  await context.setOffline(false);

  await expect(page.getByText(/no se enviaron a tiempo/)).toBeVisible();
  expect(api.capturas).toHaveLength(0);
});

test('FR-018: la foto sin enviar aparece en Pendientes y el vecino puede borrarla', async ({
  page,
  context,
}) => {
  await page.clock.install();
  const api = await prepararApi(page);
  await capturarSinRed(page, context, api);

  await page.getByRole('link', { name: 'Pendientes' }).click();
  const borrar = page.getByRole('button', { name: /Borrar la foto del punto/ });
  await expect(borrar).toHaveCount(1);
  await borrar.click();
  await expect(page.getByText(/No tienes fotos pendientes/)).toBeVisible();

  api.sinRed = false;
  await context.setOffline(false);
  await page.clock.fastForward('00:05');
  expect(api.capturas).toHaveLength(0);
});

test('FR-003 SC-005: con la copia sin conexión guardada y la red cortada, la llegada dibuja el minimapa', async ({
  browser,
}) => {
  const origenMapaReal = process.env.OBRAVECINA_E2E_URL ?? 'http://localhost:4174';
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

  const ctx = await browser.newContext({
    permissions: ['geolocation'],
    geolocation: { latitude: PUNTO.lat, longitude: PUNTO.lng, accuracy: 8 },
  });
  try {
    await ctx.route('**/api/v1/puntos/*', (r) => r.fulfill({ json: ficha }));
    await ctx.route('**/api/v1/mapa/puntos*', (r) => r.fulfill({ json: [ficha] }));

    const p = await ctx.newPage();
    await p.goto(`${origenMapaReal}/mapa?lang=es`);
    await p.getByRole('button', { name: 'Guardar mapa para usar sin conexión' }).click();
    await expect(p.getByText('Disponible sin conexión')).toBeVisible({ timeout: 30_000 });

    // Precalienta la ficha en la caché del service worker antes de cortar la red.
    await p.goto(`${origenMapaReal}/p/${CODIGO}?lang=es`);
    await expect(p.getByRole('heading', { name: 'Esquina del parque' })).toBeVisible();

    let pedidosPmtiles = 0;
    await ctx.route('**/*.pmtiles*', (r) => {
      pedidosPmtiles += 1;
      return r.abort('internetdisconnected');
    });
    await ctx.setOffline(true);

    await p.getByRole('link', { name: 'Ir al punto' }).click();
    await expect(p).toHaveURL(new RegExp(`/p/${CODIGO}/llegada`));
    const canvas = p.locator('.minimapa .maplibregl-canvas');
    await expect(canvas).toBeVisible();
    const caja = await canvas.boundingBox();
    expect(caja?.width ?? 0).toBeGreaterThan(100);
    expect(caja?.height ?? 0).toBeGreaterThanOrEqual(220);
    expect(pedidosPmtiles).toBe(0);
  } finally {
    await ctx.close();
  }
});

test('FR-017 FR-018 SC-005 guarda la zona, recarga sin red y actualiza la copia', async ({
  page,
  context,
}) => {
  const { archivo, origen, zona } = await import('./zonas-apoyo.js');
  let version = 1;
  let consultas = 0;
  await context.route('**/api/v1/mapa/zonas', (r) => r.fulfill({ json: [{ ...zona, version }] }));
  await context.route('**/api/v1/mapa/puntos*', (r) => r.fulfill({ json: [] }));
  await context.route('**/mapas/a.pmtiles', (r) => {
    consultas++;
    return r.fulfill({ body: archivo });
  });
  await page.goto(origen + '/mapa?lang=es');
  await page.getByRole('button', { name: 'Guardar mapa para usar sin conexión' }).click();
  const borrar = page.getByRole('button', { name: 'Borrar el mapa guardado' });
  await expect(borrar).toBeVisible();
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await context.setOffline(true);
  consultas = 0;
  await page.reload();
  await expect(borrar).toBeVisible();
  await expect(page.locator('.maplibregl-canvas')).toBeVisible();
  expect(consultas).toBe(0);
  version = 2;
  await context.setOffline(false);
  await page.reload();
  const aviso = page.getByText(/versión nueva del mapa de tu zona/);
  await expect(aviso).toBeVisible();
  await page.getByRole('button', { name: 'Actualizar el mapa guardado' }).click();
  await expect(borrar).toBeVisible();
  await expect(aviso).toHaveCount(0);
  await page.reload();
  await expect(borrar).toBeVisible();
  await expect(aviso).toHaveCount(0);
});
