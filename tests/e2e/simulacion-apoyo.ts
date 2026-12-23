import type { Page } from '@playwright/test';
import { prepararApi, SILUETA_URL } from './apoyo.js';
export async function prepararSimulacion(page: Page, demostracion: boolean) {
  await prepararApi(page, { cui: '1234567', siluetaUrl: SILUETA_URL });
  await page.route(
    (url) => url.pathname === '/api/v1/publica/obras/1234567',
    (r) => {
      const lang = new URL(r.request().url()).searchParams.get('lang');
      if (lang !== 'es' && lang !== 'en') return r.fulfill({ status: 400 });
      return r.fulfill({ json: { obra: { demostracion } } });
    },
  );
}
export async function bases(page: Page) {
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
export function vigilar(page: Page) {
  const fallos: string[] = [];
  page.on('request', (r) => {
    if (r.method() !== 'GET' || /\/api\/v1\/(capturas|opiniones)/.test(r.url()))
      fallos.push(r.method());
  });
  return fallos;
}
