import AxeBuilder from '@axe-core/playwright';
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

for (const width of [360, 1280]) {
  test(`FR-006 FR-007 FR-008 controles flotantes y encuadre a ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.route('**/api/v1/mapa/zonas', (r) => r.fulfill({ json: [zona] }));
    await page.route('**/mapas/a.pmtiles', (r) => r.fulfill({ body: archivo }));
    const puntos = [-1, 1].map((d) => ({
      ...fichaMapa,
      codigo: 'demo' + d,
      lat: fichaMapa.lat + d * 0.01,
      lng: fichaMapa.lng + d * 0.01,
    }));
    await page.route('**/api/v1/mapa/puntos*', (r) => r.fulfill({ json: puntos }));
    await page.goto(origen + '/mapa?lang=es');
    await expect(page.locator('.mapa-zonas')).toHaveCount(0);
    const pins = page.locator('.mapa-marcador');
    await expect(pins).toHaveCount(2);
    const guardar = page.getByRole('button', { name: 'Guardar mapa para usar sin conexión' });
    await expect(guardar).toContainText('↓');
    await expect(page.locator('.mapa-pie')).toContainText('Datos públicos');
    await expect
      .poll(() =>
        page.locator('.mapa-marco').evaluate((m) => {
          const rect = m.getBoundingClientRect();
          const cajas = (selector: string) =>
            Array.from(document.querySelectorAll(selector), (e) => e.getBoundingClientRect());
          const [guardar] = cajas('.mapa-descarga');
          const [zoom] = cajas('.mapa-zoom');
          const [pie] = cajas('.mapa-pie');
          if (!guardar || !zoom || !pie) return false;
          return (
            guardar.right <= rect.right &&
            guardar.top < rect.top + 16 &&
            zoom.bottom > rect.bottom - 16 &&
            pie.right < zoom.left &&
            cajas('.mapa-marcador').every(
              (p) =>
                p.top > guardar.bottom &&
                p.bottom < pie.top &&
                p.left > rect.left &&
                p.right < zoom.left,
            )
          );
        }),
      )
      .toBe(true);
    const antes = await pins.first().boundingBox();
    await page.getByRole('button', { name: 'Acercar mapa' }).click();
    await expect.poll(() => pins.first().boundingBox()).not.toEqual(antes);
    await page.getByRole('button', { name: 'Alejar mapa' }).click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    );
  });
}
test('FR-003 FR-004 FR-009 FR-014 búsqueda local, ubicación y cambio de municipalidad', async ({
  page,
}) => {
  const b = { ...zona, nombre: 'Zona B', municipalidadId: 'b', pmtilesUrl: '/mapas/b.pmtiles' };
  const puntos = [
    { ...fichaMapa, municipalidadId: 'a', nombrePublico: 'Árbol', siluetaUrl: '/silueta.svg' },
    {
      ...fichaMapa,
      municipalidadId: 'b',
      codigo: 'demoB',
      nombrePublico: 'Portal',
      lng: fichaMapa.lng + 0.001,
    },
  ];
  await page.route('**/api/v1/mapa/zonas', (r) =>
    r.fulfill({ json: [{ ...zona, nombre: 'Río A' }, b] }),
  );
  await page.route('**/mapas/*.pmtiles', (r) => r.fulfill({ body: archivo }));
  await page.route('**/api/v1/mapa/puntos*', (r) => r.fulfill({ json: puntos }));
  await page.goto(origen + '/mapa?lang=es');
  const zonas = page.getByRole('combobox', { name: /Elige tu municipalidad/ });
  await expect(zonas.locator('option[value=a]')).toContainText('Río A (1');
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')).toEqual([]);
  const buscar = page.getByRole('searchbox');
  for (const texto of ['RIO', 'arbol', 'demostracion arBOL', fichaMapa.obra.cui + ' rio']) {
    await buscar.fill(texto);
    await expect(page.locator('.mapa-lista a')).toHaveText(['Árbol']);
    await expect(page.locator('.mapa-marcador')).toHaveCount(1);
    await expect(page.locator('.mapa-marcador')).toHaveClass(/mapa-referencia/);
  }
  await page.getByRole('button', { name: 'Por obra' }).click();
  await page.getByRole('button', { name: 'Usar mi ubicación' }).click();
  await expect(page.locator('.mapa-marcador-activo[aria-pressed=true]')).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'Cercanos', pressed: true })).toBeVisible();
  const pedido = page.waitForRequest('**/mapas/b.pmtiles');
  await zonas.selectOption('b');
  await pedido;
  await expect(buscar).toHaveValue('');
  await expect(page.locator('.mapa-lista a')).toHaveText(['Portal']);
  await expect(page.locator('.mapa-marcador')).toHaveCount(1);
});
