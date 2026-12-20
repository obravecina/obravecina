import { expect, test, type Page } from '@playwright/test';
import { es } from '../../apps/web/src/i18n/es.js';
import { CODIGO, RUMBO_REF, orientar, prepararApi } from './apoyo.js';

/**
 * T016: una opinión por teléfono, punto y semana (FR-025, SC-003).
 * Una segunda captura otro día de la misma semana se acepta, se salta la opinión y se muestra
 * el agradecimiento. La semana siguiente se puede opinar de nuevo.
 */

const MENSAJE = 'Ya opinaste sobre este punto esta semana. ¡Gracias por la foto!';

async function flujoHastaEnvio(page: Page): Promise<void> {
  await page.goto(`/p/${CODIGO}/captura?lang=es`);
  await page
    .getByRole('button', { name: es.privacidad.aviso.aceptar })
    .click({ timeout: 3_000 })
    .catch(() => undefined);
  await page.getByRole('button', { name: es.permisos.continuar }).click();
  await page.waitForFunction(() => (document.querySelector('video')?.readyState ?? 0) >= 2);
  await orientar(page, RUMBO_REF);
  await expect(page.getByRole('button', { name: 'Enviar' })).toBeVisible({ timeout: 45_000 });
  await page.getByRole('button', { name: 'Enviar' }).click();
}

test('FR-025 SC-003: la segunda captura de la semana salta la opinión y agradece la foto', async ({
  page,
}) => {
  await page.clock.install({ time: new Date('2026-12-16T15:00:00-05:00') });
  const api = await prepararApi(page);
  let yaOpino = false;
  const opiniones: unknown[] = [];
  await page.route('**/api/v1/capturas/disponibilidad', (r) =>
    r.fulfill({ json: { disponible: true, yaOpino } }),
  );
  await page.route('**/api/v1/municipalidades/*/temas', (r) =>
    r.fulfill({
      json: [{ id: 'd0000000-0000-4000-8000-000000000041', textoEs: 'Polvo', textoEn: 'Dust' }],
    }),
  );
  await page.route('**/api/v1/opiniones', (r) => {
    opiniones.push(r.request().postDataJSON());
    yaOpino = true;
    return r.fulfill({ status: 201, json: { comentarioTuvoOcultamiento: false } });
  });

  await flujoHastaEnvio(page);
  await expect(page.getByRole('heading', { name: es.opinion.pregunta })).toBeVisible();
  await page.getByRole('radio', { name: es.opinion.escala[2] }).click();
  await page.getByRole('button', { name: es.opinion.enviar }).click();
  await expect(page.getByRole('heading', { name: es.inicio.titulo })).toBeVisible();
  expect(opiniones).toHaveLength(1);
  expect(api.capturas).toHaveLength(1);

  await page.clock.fastForward('24:00:00');
  await flujoHastaEnvio(page);
  await expect(page.getByText(MENSAJE)).toBeVisible();
  await expect(page.getByRole('heading', { name: es.opinion.pregunta })).toHaveCount(0);
  expect(api.capturas).toHaveLength(2);
  expect(opiniones).toHaveLength(1);

  await page.clock.fastForward(7 * 24 * 60 * 60 * 1000);
  yaOpino = false;
  await flujoHastaEnvio(page);
  await expect(page.getByRole('heading', { name: es.opinion.pregunta })).toBeVisible();
});
