import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { es } from '../../apps/web/src/i18n/es.js';
import { en } from '../../apps/web/src/i18n/en.js';
import { CODIGO } from './apoyo.js';
import { prepararSimulacion } from './simulacion-apoyo.js';
test('FR-004 FR-015 SC-004 foco y axe en cámara, revisión y final', async ({ page }) => {
  test.setTimeout(120000);
  await prepararSimulacion(page, true);
  await page.goto('/p/' + CODIGO + '/simulacion?lang=es');
  async function revisar(nombre: string) {
    await expect(page.getByRole('heading', { name: nombre })).toBeFocused();
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')).toEqual([]);
  }
  await revisar(es.simulacion.camara);
  await page.getByRole('button', { name: es.simulacion.tomar }).click();
  await expect(page.getByRole('button', { name: es.simulacion.confirmar })).toBeVisible({
    timeout: 60000,
  });
  await revisar(es.simulacion.revision);
  await page.getByRole('button', { name: /English/ }).click();
  await expect(page.getByText(en.simulacion.etiqueta)).toBeVisible();
  await expect(page).toHaveTitle(en.simulacion.tituloPagina);
  await page.getByRole('button', { name: en.simulacion.confirmar }).click();
  await revisar(en.simulacion.final);
});
