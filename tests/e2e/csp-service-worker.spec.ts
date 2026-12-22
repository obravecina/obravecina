import { expect, test, type Page } from '@playwright/test';
import { ORIGEN_FOTOS } from './csp-apoyo.js';

/**
 * 014 US2: con el service worker activo, las navegaciones salen de su caché con la política
 * completa (CSP con `frame-ancestors`, COOP, `Permissions-Policy`; sin COEP, D-199), y el marco insertable
 * sigue con sus propias cabeceras.
 */
const CSP_MARCO =
  "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; " +
  "base-uri 'none'; form-action 'none'; frame-ancestors *";

async function conServiceWorker(page: Page): Promise<void> {
  await page.goto('/?lang=es');
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  // clientsClaim: espera a que el service worker controle la página.
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
}

test('FR-005 FR-018: la navegación servida por el service worker trae la política completa', async ({
  page,
}) => {
  await conServiceWorker(page);
  const r = await page.goto('/mapa?lang=es');
  expect(r?.fromServiceWorker()).toBe(true);
  const h = r?.headers() ?? {};
  expect(h['content-security-policy']).toContain("frame-ancestors 'none'");
  expect(h['content-security-policy']).toContain("script-src 'self' 'wasm-unsafe-eval'");
  expect(h['content-security-policy']).not.toMatch(/'unsafe-inline'|'unsafe-eval'/);
  expect(h['cross-origin-opener-policy']).toBe('same-origin');
  expect(h['cross-origin-embedder-policy']).toBeUndefined();
  expect(h['permissions-policy']).toContain('camera=(self)');
  expect(h['permissions-policy']).toContain('microphone=()');
  expect(h['referrer-policy']).toBe('no-referrer');
  expect(h['x-content-type-options']).toBe('nosniff');
  // D-199: sin COEP no hay aislamiento; el difuminado usa un hilo (002 D-35).
  expect(await page.evaluate(() => self.crossOriginIsolated)).toBe(false);
});

test('FR-007: con el service worker activo, la página no puede usar el micrófono', async ({
  page,
}) => {
  await conServiceWorker(page);
  const r = await page.goto('/mapa?lang=es');
  expect(r?.fromServiceWorker()).toBe(true);
  // La cámara falsa de Chromium acepta sola el permiso: solo la Permissions-Policy lo niega.
  const error = await page.evaluate(() =>
    navigator.mediaDevices.getUserMedia({ audio: true }).then(
      (s) => {
        s.getTracks().forEach((t) => t.stop());
        return 'concedido';
      },
      (e: unknown) => (e instanceof DOMException ? e.name : String(e)),
    ),
  );
  expect(error).toBe('NotAllowedError');
});

test('FR-009: con el service worker activo, /insertar/obras/{cui} conserva cabecerasMarco', async ({
  page,
}) => {
  await conServiceWorker(page);
  const r = await page.goto('/insertar/obras/DEMO-0001');
  expect(r?.fromServiceWorker()).toBe(false);
  const h = r?.headers() ?? {};
  expect(h['content-security-policy']).toBe(CSP_MARCO);
  expect(h['cross-origin-resource-policy']).toBe('cross-origin');
  expect(h['referrer-policy']).toBe('no-referrer');
  expect(h['cross-origin-opener-policy']).toBeUndefined();
  expect(h['cross-origin-embedder-policy']).toBeUndefined();
  expect(h['permissions-policy']).toBeUndefined();
});

/** Un PNG de 1×1 para las respuestas del bucket simulado. */
const PIXEL = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

async function cargarImagen(page: Page, src: string): Promise<string> {
  return page.evaluate(
    (url) =>
      new Promise<string>((listo) => {
        const img = new Image();
        img.onload = () => listo('cargo');
        img.onerror = () => listo('fallo');
        img.src = url;
      }),
    src,
  );
}

test('D-199: con el service worker activo, las imágenes firmadas del bucket cargan y las reducidas no pasan por él', async ({
  page,
  context,
}) => {
  // El bucket simulado responde sin Cross-Origin-Resource-Policy, como S3.
  await context.route(`${ORIGEN_FOTOS}/**`, (r) =>
    r.fulfill({ status: 200, contentType: 'image/png', body: PIXEL }),
  );
  await conServiceWorker(page);
  const respuestas: { url: string; desdeSw: boolean }[] = [];
  page.on('response', (r) => {
    if (r.url().startsWith(ORIGEN_FOTOS))
      respuestas.push({ url: r.url(), desdeSw: r.fromServiceWorker() });
  });
  const errores: string[] = [];
  page.on('console', (m) => {
    if (/Cross-Origin-Resource-Policy|ERR_FAILED/i.test(m.text())) errores.push(m.text());
  });

  const reducida = `${ORIGEN_FOTOS}/reducidas/v-demo-1280.webp?X-Amz-Signature=demo`;
  const silueta = `${ORIGEN_FOTOS}/reducidas/00000000-0000-4000-8000-000000000001-silueta.webp?X-Amz-Signature=demo`;
  expect(await cargarImagen(page, reducida)).toBe('cargo');
  expect(await cargarImagen(page, silueta)).toBe('cargo');
  // La versión reducida va directo a la red; la silueta la sirve el service worker (sin conexión).
  expect(respuestas.find((r) => r.url === reducida)?.desdeSw).toBe(false);
  expect(errores).toEqual([]);
});
