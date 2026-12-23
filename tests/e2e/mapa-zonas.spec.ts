import { expect, test } from '@playwright/test';
import { archivo, fichaMapa, origen, zona } from './zonas-apoyo.js';
test.use({ serviceWorkers: 'block' });
for (const caso of ['a', 'b', '500', '404']) {
  test(
    'FR-014 FR-015 FR-016 FR-019 SC-002 SC-004 mapa y llegada por municipio ' + caso,
    async ({ page }) => {
      const externos: string[] = [];
      const pedidos: string[] = [];
      page.on('request', (r) => {
        const url = new URL(r.url());
        if (url.protocol.startsWith('http') && url.origin !== new URL(origen).origin)
          externos.push(url.origin);
        if (url.pathname.endsWith('.pmtiles')) pedidos.push(url.pathname);
      });
      const ficha = { ...fichaMapa, municipalidadId: caso === 'b' ? 'b' : 'a' };
      await page.route('**/api/v1/puntos/*', (r) => r.fulfill({ json: ficha }));
      await page.route('**/api/v1/mapa/puntos*', (r) => r.fulfill({ json: [ficha] }));
      await page.route('**/api/v1/mapa/zonas', (r) =>
        r.fulfill({ status: caso === '500' ? 500 : 200, json: [zona] }),
      );
      await page.route('**/mapas/a.pmtiles', (r) =>
        r.fulfill({ status: caso === '404' ? 404 : 200, body: archivo }),
      );
      const respaldo = '/mapas/demostracion.pmtiles';
      for (const ruta of ['/mapa?punto=' + ficha.codigo, '/p/' + ficha.codigo + '/llegada']) {
        pedidos.length = 0;
        await page.goto(origen + ruta);
        await expect(page.locator('.maplibregl-canvas')).toBeVisible();
        expect([...new Set(pedidos)]).toEqual(
          caso === 'a'
            ? [zona.pmtilesUrl]
            : caso === '404'
              ? [zona.pmtilesUrl, respaldo]
              : [respaldo],
        );
        expect(externos).toEqual([]);
      }
    },
  );
}
