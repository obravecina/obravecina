import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { en } from '../../apps/web/src/i18n/en.js';
import { es } from '../../apps/web/src/i18n/es.js';
import { CODIGO, orientar, prepararApi, RUMBO_REF } from './apoyo.js';

/**
 * T039: accesibilidad de la pantalla de revisión del difuminado (FR-013).
 * Axe no debe hallar errores críticos, en español ni en inglés.
 */

const IDIOMAS = [
  { lang: 'es', catalogo: es },
  { lang: 'en', catalogo: en },
] as const;

async function sinCriticos(page: Page): Promise<void> {
  const resultado = await new AxeBuilder({ page }).analyze();
  const criticos = resultado.violations.filter((v) => v.impact === 'critical');
  expect(criticos, JSON.stringify(criticos, null, 2)).toEqual([]);
}

async function llegarARevision(
  page: Page,
  lang: 'es' | 'en',
  catalogo: typeof es | typeof en,
): Promise<void> {
  await prepararApi(page);
  await page.goto(`/p/${CODIGO}/captura?lang=${lang}`);
  await page.getByRole('button', { name: catalogo.privacidad.aviso.aceptar }).click();
  await page.getByRole('button', { name: catalogo.permisos.continuar }).click();
  await expect(page.locator('video')).toBeVisible({ timeout: 15_000 });
  await page.waitForFunction(() => (document.querySelector('video')?.readyState ?? 0) >= 2);
  await orientar(page, RUMBO_REF);
  await expect(page.getByRole('img', { name: catalogo.difuminado.fotoProtegida })).toBeVisible({
    timeout: 60_000,
  });
  await expect(page.getByRole('button', { name: catalogo.difuminado.enviar })).toBeVisible();
}

for (const { lang, catalogo } of IDIOMAS) {
  test(`FR-013: axe sin errores críticos en la pantalla de revisión, en ${lang}`, async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await llegarARevision(page, lang, catalogo);
    await expect(page.getByText(catalogo.difuminado.revision)).toBeVisible();
    await sinCriticos(page);
  });
}
