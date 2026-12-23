import { expect, test } from '@playwright/test';
import { es } from '../../apps/web/src/i18n/es.js';
import { CODIGO } from './apoyo.js';
import { bases, prepararSimulacion, vigilar } from './simulacion-apoyo.js';
const s = es.simulacion;
test.use({
  permissions: [],
  isMobile: false,
  hasTouch: false,
  viewport: { width: 1280, height: 800 },
  launchOptions: { args: ['--use-fake-device-for-media-stream'] },
});
for (const motivo of ['sinCamara', 'denegada'] as const) {
  test('FR-014 FR-007 FR-008 SC-001 escritorio ' + motivo, async ({ page }) => {
    await prepararSimulacion(page, true);
    if (motivo === 'sinCamara')
      await page.addInitScript(() => {
        navigator.mediaDevices.getUserMedia = async () => {
          throw new DOMException('', 'NotFoundError');
        };
      });
    const fallos = vigilar(page);
    await page.goto('/p/' + CODIGO + '/simulacion?lang=es');
    await expect(page.getByRole('alert')).toHaveText(s[motivo]);
    await expect(page.getByRole('link', { name: s.volver })).toBeVisible();
    await expect(page.locator('main video,main img,[role=progressbar]')).toHaveCount(0);
    expect(await bases(page)).toEqual([]);
    expect(fallos).toEqual([]);
  });
}
