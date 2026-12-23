import type { Page } from '@playwright/test';
import { prepararApi, SILUETA_URL } from './apoyo.js';
export async function prepararSimulacion(page: Page, demostracion: boolean) {
  await prepararApi(page, { cui: '1234567', siluetaUrl: SILUETA_URL });
  await page.route('**/api/v1/publica/obras/1234567', (r) =>
    r.fulfill({ json: { obra: { demostracion } } }),
  );
}
