import { expect, test } from '@playwright/test';
import { prepararApi } from './apoyo.js';
import { area, cui, ficha } from './area-apoyo.js';

for (const estado of [200, 500]) {
  test(`FR-005 FR-008 FR-009 SC-001 SC-002 diez movimientos con área HTTP ${estado}`, async ({
    page,
    baseURL,
  }) => {
    const origen = new URL(baseURL ?? 'http://localhost:5173').origin;
    const externos: string[] = [];
    const pedidos: string[] = [];
    page.on('request', (r) => {
      const url = new URL(r.url());
      if (/^https?:$/.test(url.protocol) && url.origin !== origen) externos.push(url.origin);
      if (url.pathname.endsWith('/area')) pedidos.push(url.pathname + url.search);
    });
    await prepararApi(page);
    await page.route('**/api/v1/mapa/puntos*', (r) =>
      r.fulfill({
        json: [
          ficha,
          { ...ficha, codigo: 'K7MPQ234', nombrePublico: 'Entrada', lat: ficha.lat + 0.001 },
        ],
      }),
    );
    await page.route('**/api/v1/obras/*/area', (r) =>
      r.fulfill({ status: estado, json: { area, cui } }),
    );
    await page.goto('/mapa?lang=es');
    const marcador = page.getByRole('button', { name: 'Ver el punto Esquina del parque' });
    await expect(marcador).toBeVisible();
    const lienzo = page.locator('.mapa-lienzo canvas');
    for (let i = 0; i < 10; i++) {
      const movimiento = page.waitForResponse((r) => r.url().includes('/mapa/puntos?'));
      await lienzo.press(i % 2 ? 'ArrowLeft' : 'ArrowRight');
      await movimiento;
    }
    await marcador.click();
    await expect(page.getByRole('region', { name: ficha.nombrePublico })).toBeVisible();
    await expect(page.getByRole('link', { name: ficha.nombrePublico, exact: true })).toBeVisible();
    expect(pedidos).toEqual([`/api/v1/obras/${cui}/area`]);
    expect(externos).toEqual([]);
  });
}
