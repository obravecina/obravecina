import { copyFileSync, constants, statSync, unlinkSync } from 'node:fs';
import { AxeBuilder } from '@axe-core/playwright';
import { test, expect } from '@playwright/test';

test('FR-008 FR-010 FR-019 SC-001 SC-002 vincula y quita el archivo del mismo origen sin barreras graves', async ({
  page,
  baseURL,
}) => {
  const origen = new URL(baseURL ?? '').origin;
  const externos: string[] = [];
  const ruta = '/mapas/prueba-' + crypto.randomUUID() + '.pmtiles';
  const archivo = 'apps/web/public' + ruta;
  const id = crypto.randomUUID();
  const bboxSugerido = [-2, -1, 2, 1];
  const escrituras: string[] = [];
  const lecturas: string[] = [];
  let mapa: unknown = null;
  let version = 0;
  page.on('request', (r) => {
    const u = new URL(r.url());
    if (/^https?:$/.test(u.protocol) && u.origin !== origen) externos.push(u.origin);
    if (u.pathname === ruta) lecturas.push(r.method());
  });
  await page.route('**/api/v1/operacion/**', async (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    if (path.endsWith('/sesion'))
      return route.fulfill({
        json: {
          operadorId: 'op',
          nombre: 'Operador',
          venceEn: new Date(Date.now() + 3600000).toISOString(),
          avisos: [],
        },
      });
    if (path.endsWith('/' + id))
      return route.fulfill({
        json: {
          id,
          nombre: 'Zona de prueba',
          pais: 'pe',
          demostracion: false,
          administradoras: [],
        },
      });
    if (path.endsWith('/configuracion'))
      return route.fulfill({ json: { nivel: 'municipalidad', parametros: [] } });
    if (path.endsWith('/auditoria'))
      return route.fulfill({ json: { entradas: [], siguiente: null } });
    if (!path.endsWith('/' + id + '/mapa')) return route.abort();
    if (req.method() === 'GET') return route.fulfill({ json: { mapa, version, bboxSugerido } });
    escrituras.push(req.method());
    version++;
    if (req.method() === 'DELETE') {
      mapa = null;
      return route.fulfill({ status: 204 });
    }
    mapa = req.postDataJSON();
    return route.fulfill({ json: { ...req.postDataJSON(), version } });
  });
  copyFileSync('apps/web/public/mapas/demostracion.pmtiles', archivo, constants.COPYFILE_EXCL);
  try {
    const inicio = Date.now();
    await page.goto('/operacion/municipalidades/' + id + '?lang=es');
    await page.getByLabel('Ruta del archivo').fill(ruta);
    await page.getByRole('button', { name: 'Vincular mapa', exact: true }).click();
    await expect(page.getByText(/Versión 1 ·/)).toBeVisible();
    expect(Date.now() - inicio).toBeLessThan(180000);
    expect(lecturas).toEqual(['HEAD']);
    expect(mapa).toEqual({ pmtilesUrl: ruta, bytes: statSync(archivo).size, bbox: bboxSugerido });
    const resultado = await new AxeBuilder({ page }).analyze();
    expect(
      resultado.violations
        .filter((v) => ['serious', 'critical'].includes(v.impact ?? ''))
        .map((v) => v.id),
    ).toEqual([]);
    await page.getByRole('button', { name: 'Quitar mapa' }).click();
    await expect(page.getByText(/Todavía no hay un mapa/)).toBeVisible();
    expect(escrituras).toEqual(['PUT', 'DELETE']);
    expect(externos).toEqual([]);
  } finally {
    unlinkSync(archivo);
  }
});
