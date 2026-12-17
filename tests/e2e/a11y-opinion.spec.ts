import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { es } from '../../apps/web/src/i18n/es.js';
import { CODIGO, RUMBO_REF, orientar, prepararApi } from './apoyo.js';

/**
 * T008: accesibilidad de la escala de opinión (FR-014).
 * Cada valor tiene etiqueta de texto, se usa con teclado y lector de pantalla, no depende solo
 * del color, y axe no halla errores críticos.
 */

const TEMAS = [{ id: 'd0000000-0000-4000-8000-000000000041', textoEs: 'Polvo', textoEn: 'Dust' }];

async function abrirOpinion(page: Page): Promise<void> {
  await prepararApi(page);
  await page.route('**/api/v1/municipalidades/*/temas', (r) => r.fulfill({ json: TEMAS }));
  await page.route('**/api/v1/opiniones', (r) =>
    r.fulfill({ status: 201, json: { comentarioTuvoOcultamiento: false } }),
  );
  await page.goto(`/p/${CODIGO}/captura?lang=es`);
  await page.getByRole('button', { name: es.privacidad.aviso.aceptar }).click();
  await page.getByRole('button', { name: es.permisos.continuar }).click();
  await page.waitForFunction(() => (document.querySelector('video')?.readyState ?? 0) >= 2);
  await orientar(page, RUMBO_REF);
  await expect(page.getByRole('button', { name: 'Enviar' })).toBeVisible({ timeout: 45_000 });
  await page.getByRole('button', { name: 'Enviar' }).click();
  await expect(page.getByRole('heading', { name: es.opinion.pregunta })).toBeVisible();
}

test('FR-014: cada valor de la escala tiene etiqueta, se usa con teclado y no depende solo del color', async ({
  page,
}) => {
  await abrirOpinion(page);
  const grupo = page.getByRole('radiogroup', { name: es.opinion.pregunta });
  await expect(grupo).toBeVisible();
  for (const etiqueta of es.opinion.escala) {
    const radio = page.getByRole('radio', { name: etiqueta });
    await expect(radio).toBeVisible();
    await expect(radio).toHaveAccessibleName(etiqueta);
  }
  await page.getByRole('radio', { name: es.opinion.escala[0] }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('radio', { name: es.opinion.escala[1] })).toBeChecked();
  await page.keyboard.press('End');
  await expect(page.getByRole('radio', { name: es.opinion.escala[4] })).toBeChecked();

  const resultado = await new AxeBuilder({ page }).analyze();
  const criticos = resultado.violations.filter((v) => v.impact === 'critical');
  expect(criticos, JSON.stringify(criticos, null, 2)).toEqual([]);
});
