import { expect, test } from '@playwright/test';
import {
  abrirCamara,
  CODIGO,
  enviarFotoProtegida,
  orientar,
  prepararApi,
  PUNTO,
  RUMBO_REF,
} from './apoyo.js';
import { ORIGEN_FOTOS, vigilar } from './csp-apoyo.js';

/**
 * 014 US1: el build de producción con su política (meta y cabeceras de `vite preview`). Sin service
 * worker: `page.route` no ve los pedidos que hace el service worker, y aquí se simula la API. Las
 * navegaciones servidas por el service worker están en csp-service-worker.spec.ts.
 */
test.use({ serviceWorkers: 'block' });

const ficha = {
  codigo: CODIGO,
  nombrePublico: 'Esquina del parque',
  ...PUNTO,
  radioM: 25,
  rumboRef: RUMBO_REF,
  inclinacionRef: 0,
  estado: 'activo',
  siluetaUrl: null,
  obra: { nombre: 'Obra de demostración', estado: 'activa' },
};

test('FR-004 FR-013: el index.html servido trae la meta CSP sin frame-ancestors ni scripts en línea', async ({
  page,
}) => {
  const r = await page.goto('/?lang=es');
  const html = (await r?.text()) ?? '';
  const meta = /<meta http-equiv="Content-Security-Policy" content="([^"]+)"/.exec(html)?.[1];
  expect(meta).toContain("script-src 'self' 'wasm-unsafe-eval'");
  expect(meta).toContain(`connect-src 'self' ${ORIGEN_FOTOS}`);
  expect(meta).not.toContain('frame-ancestors');
  expect(meta).not.toMatch(/'unsafe-inline'|'unsafe-eval'/);
  expect(html).not.toMatch(/<script(?![^>]*\bsrc=)[^>]*>/);
  // FR-012: vite preview manda la política de producción también como cabecera.
  expect(r?.headers()['content-security-policy']).toContain("frame-ancestors 'none'");
});

test('FR-010 SC-001 SC-002: /mapa con el mapa real y su copia sin conexión, sin violaciones ni terceros', async ({
  page,
  baseURL,
}) => {
  const v = await vigilar(page, new URL(baseURL ?? '').origin);
  await prepararApi(page);
  await page.route('**/api/v1/mapa/puntos*', (r) => r.fulfill({ json: [ficha] }));

  const teselas = page.waitForResponse((r) => r.url().includes('.pmtiles'));
  await page.goto('/mapa?lang=es');
  await expect(page.getByRole('heading', { name: 'Mapa de obras y puntos' })).toBeVisible();
  await teselas;

  // La copia sin conexión baja el mismo PMTiles con fetch (connect-src 'self').
  await page.getByRole('button', { name: 'Guardar mapa para usar sin conexión' }).click();
  await expect(page.getByText('Disponible sin conexión')).toBeVisible({ timeout: 30_000 });

  await page.waitForLoadState('networkidle');
  expect(v.errores).toEqual([]);
  expect(v.violaciones).toEqual([]);
  expect(v.terceros).toEqual([]);
});

test('D-199 FR-010: /mapa carga el worker de MapLibre del CDN (sin COEP) y dibuja teselas y marcadores', async ({
  page,
  baseURL,
}) => {
  const v = await vigilar(page, new URL(baseURL ?? '').origin);
  await prepararApi(page);
  await page.route('**/api/v1/mapa/puntos*', (r) => r.fulfill({ json: [ficha] }));

  const worker = page.waitForResponse((r) => /maplibre-gl-worker.*\.mjs$/.test(r.url()));
  const teselas = page.waitForResponse((resp) => resp.url().includes('.pmtiles') && resp.ok());
  const r = await page.goto('/mapa?lang=es');
  const respuestaWorker = await worker;
  await expect(page.locator('.maplibregl-canvas')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Ver el punto Esquina del parque' })).toBeVisible();
  await teselas;
  await page.waitForLoadState('networkidle');
  // Lo que se vio en preview: «Worker failed to load» sin ninguna violación de CSP.
  expect(v.errores).toEqual([]);
  expect(v.violaciones).toEqual([]);

  // Como en Amplify: el HTML lleva la política sin COEP y el script del worker sale sin cabeceras.
  expect(r?.headers()['content-security-policy']).toContain("frame-ancestors 'none'");
  expect(r?.headers()['cross-origin-embedder-policy']).toBeUndefined();
  expect(respuestaWorker.status()).toBe(200);
  expect(respuestaWorker.headers()['cross-origin-embedder-policy']).toBeUndefined();
  expect(respuestaWorker.headers()['content-security-policy']).toBeUndefined();
  expect(await page.evaluate(() => self.crossOriginIsolated)).toBe(false);
});

test('FR-010 SC-001: la llegada al punto carga el worker de MapLibre y el minimapa sin errores ni violaciones', async ({
  page,
  baseURL,
}) => {
  const v = await vigilar(page, new URL(baseURL ?? '').origin);
  await prepararApi(page);
  const worker = page.waitForResponse((r) => /maplibre-gl-worker.*\.mjs$/.test(r.url()));
  const teselas = page.waitForResponse((resp) => resp.url().includes('.pmtiles') && resp.ok());
  await page.goto(`/p/${CODIGO}/llegada?lang=es`);
  const respuestaWorker = await worker;
  await expect(page.locator('.minimapa .maplibregl-canvas')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Abrir la cámara' })).toBeVisible();
  await teselas;
  await page.waitForLoadState('networkidle');
  expect(respuestaWorker.status()).toBe(200);
  expect(v.errores).toEqual([]);
  expect(v.violaciones).toEqual([]);
  expect(v.terceros).toEqual([]);
});

test('FR-010 SC-001 SC-002: la captura con difuminado (ONNX y WASM) y la subida firmada al bucket', async ({
  page,
  baseURL,
}) => {
  test.setTimeout(120_000);
  const v = await vigilar(page, new URL(baseURL ?? '').origin);
  const api = await prepararApi(page);
  // La subida va al origen del bucket, como el POST firmado real (la ruta se registra después y gana).
  await page.route('**/api/v1/capturas', (r) => {
    api.capturas.push(r.request().postDataJSON() as Record<string, unknown>);
    return r.fulfill({
      status: 201,
      json: {
        capturaId: '00000000-0000-4000-8000-000000000001',
        ubicacionImprecisa: false,
        expiraEn: new Date(Date.now() + 300_000).toISOString(),
        subida: { url: `${ORIGEN_FOTOS}/subida-falsa`, campos: { key: 'demo' } },
      },
    });
  });
  await page.route(`${ORIGEN_FOTOS}/subida-falsa`, (r) =>
    r.fulfill({ status: 204, headers: { 'Access-Control-Allow-Origin': '*' } }),
  );

  await abrirCamara(page);
  await orientar(page, RUMBO_REF);
  await enviarFotoProtegida(page);
  await expect(page.getByText('Foto enviada')).toBeVisible({ timeout: 30_000 });
  expect(api.capturas).toHaveLength(1);
  expect(v.violaciones).toEqual([]);
  expect(v.terceros).toEqual([]);
});

test('FR-010 SC-001: el alta del doble factor dibuja el QR (uqr) sin violaciones', async ({
  page,
  baseURL,
}) => {
  const v = await vigilar(page, new URL(baseURL ?? '').origin);
  await page.route('**/api/v1/panel/sesion', (r) =>
    r.request().method() === 'POST'
      ? r.fulfill({
          status: 202,
          json: { paso: 'configurar', secreto: 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP' },
        })
      : r.fulfill({ status: 401 }),
  );
  await page.goto('/panel/entrar?lang=es');
  await page.getByLabel('Correo electrónico').fill('prueba@example.test');
  await page.getByLabel('Contraseña').fill(crypto.randomUUID());
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(
    page.getByRole('img', { name: 'Código QR para tu app autenticadora' }),
  ).toBeVisible();
  expect(v.violaciones).toEqual([]);
  expect(v.terceros).toEqual([]);
});

test('FR-002 FR-003: la política bloquea un script en línea inyectado y un origen que no es el del bucket', async ({
  page,
  baseURL,
}) => {
  const v = await vigilar(page, new URL(baseURL ?? '').origin);
  await page.goto('/?lang=es');
  const resultado = await page.evaluate(async (origenFotos) => {
    const w = window as unknown as { inyectado?: boolean };
    const s = document.createElement('script');
    s.textContent = 'window.inyectado = true';
    document.head.append(s);
    const intentar = (url: string) =>
      fetch(url, { mode: 'no-cors' }).then(
        () => 'paso',
        () => 'bloqueado',
      );
    return {
      inyectado: w.inyectado === true,
      tercero: await intentar('https://tercero.example/x'),
      bucket: await intentar(`${origenFotos}/sonda`),
    };
  }, ORIGEN_FOTOS);
  expect(resultado.inyectado).toBe(false);
  expect(resultado.tercero).toBe('bloqueado');
  // Solo los eventos `securitypolicyviolation` (directiva y URL bloqueada): el aviso del navegador
  // repite la directiva entera, que incluye el origen permitido del bucket.
  const eventos = () => v.violaciones.filter((m) => m.startsWith('Content Security Policy: '));
  await expect.poll(() => eventos().join('\n')).toMatch(/script-src/);
  expect(eventos().join('\n')).toMatch(/connect-src https:\/\/tercero\.example/);
  // El bucket está permitido: si el pedido no llega a nada, es la red, no la CSP.
  expect(eventos().some((m) => m.includes(ORIGEN_FOTOS))).toBe(false);
});
