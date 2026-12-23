import { expect, test, type Page } from '@playwright/test';
import { es } from '../../apps/web/src/i18n/es.js';
import { CODIGO } from './apoyo.js';
import { prepararSimulacion } from './simulacion-apoyo.js';
const s = es.simulacion;
async function bases(page: Page) {
  return page.evaluate(async () =>
    Promise.all(
      (await indexedDB.databases()).map(async ({ name }) => {
        if (!name) throw Error();
        const db = await new Promise<IDBDatabase>((resolve, reject) => {
          const r = indexedDB.open(name);
          r.onsuccess = () => resolve(r.result);
          r.onerror = () => reject(r.error);
        });
        const cuentas = await Promise.all(
          Array.from(
            db.objectStoreNames,
            (almacen) =>
              new Promise((resolve, reject) => {
                const r = db.transaction(almacen).objectStore(almacen).count();
                r.onsuccess = () => resolve([almacen, r.result]);
                r.onerror = () => reject(r.error);
              }),
          ),
        );
        db.close();
        return [name, cuentas];
      }),
    ),
  );
}
function vigilar(page: Page) {
  const fallos: string[] = [];
  page.on('request', (r) => {
    if (r.method() !== 'GET' || /\/api\/v1\/(capturas|opiniones)/.test(r.url()))
      fallos.push(r.method());
  });
  return fallos;
}
test('FR-001 FR-004 FR-005 FR-006 FR-007 FR-008 FR-009 FR-012 SC-001 foto local lejos del punto', async ({
  page,
  context,
}) => {
  test.setTimeout(90000);
  await context.setGeolocation({ latitude: 0, longitude: 0 });
  await prepararSimulacion(page, true);
  await page.goto('/p/' + CODIGO + '?lang=es');
  const boton = page.getByRole('link', { name: s.boton });
  await expect(boton).toBeVisible();
  const antes = await bases(page);
  const fallos = vigilar(page);
  await boton.click();
  await expect(page).toHaveTitle(s.tituloPagina);
  await expect(page.locator('.silueta-simulacion')).toHaveCSS('opacity', '0.6');
  await expect(page.getByText(s.etiqueta)).toBeVisible();
  await page.getByRole('button', { name: s.tomar }).click();
  await expect(page.getByRole('img', { name: es.difuminado.fotoProtegida })).toBeVisible({
    timeout: 60000,
  });
  await expect(page.getByText(s.etiqueta)).toBeVisible();
  await page.getByRole('button', { name: s.confirmar }).click();
  await expect(page.getByText(s.final)).toBeVisible();
  await expect(page.getByText(s.etiqueta)).toBeVisible();
  await expect(page.getByRole('textbox')).toHaveCount(0);
  expect(await bases(page)).toEqual(antes);
  expect(fallos).toEqual([]);
});
