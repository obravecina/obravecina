import { expect, test, type Page } from '@playwright/test';

/**
 * 014 US2: con el service worker activo, las navegaciones salen de su caché con la política
 * completa (CSP con `frame-ancestors`, COOP, COEP, `Permissions-Policy`), y el marco insertable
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
  expect(h['cross-origin-embedder-policy']).toBe('credentialless');
  expect(h['permissions-policy']).toContain('camera=(self)');
  expect(h['permissions-policy']).toContain('microphone=()');
  expect(h['referrer-policy']).toBe('no-referrer');
  expect(h['x-content-type-options']).toBe('nosniff');
  // Aislamiento de origen: el difuminado puede usar hilos.
  expect(await page.evaluate(() => self.crossOriginIsolated)).toBe(true);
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
