import { expect, test } from '@playwright/test';
import { en } from '../../apps/web/src/i18n/en.js';
import { es } from '../../apps/web/src/i18n/es.js';
import {
  CODIGO,
  RUMBO_REF,
  abrirCamara,
  enviarFotoProtegida,
  orientar,
  prepararApi,
} from './apoyo.js';

/**
 * T007: pantalla de opinión de 10 segundos (FR-001, FR-003, FR-004, FR-013, SC-001).
 */

const MUNICIPALIDAD = 'd0000000-0000-4000-8000-000000000001';
const TEMAS = [
  { id: 'd0000000-0000-4000-8000-000000000041', textoEs: 'Polvo', textoEn: 'Dust' },
  { id: 'd0000000-0000-4000-8000-000000000042', textoEs: 'Ruido', textoEn: 'Noise' },
];

async function prepararOpinion(page: Parameters<typeof prepararApi>[0], lang: 'es' | 'en') {
  const api = await prepararApi(page);
  const opiniones: Record<string, unknown>[] = [];
  await page.route('**/api/v1/municipalidades/*/temas', (r) => r.fulfill({ json: TEMAS }));
  await page.route('**/api/v1/opiniones', (r) => {
    opiniones.push(r.request().postDataJSON() as Record<string, unknown>);
    return r.fulfill({ status: 201, json: { comentarioTuvoOcultamiento: false } });
  });
  await page.goto(`/p/${CODIGO}/captura?lang=${lang}`);
  return { api, opiniones };
}

async function enviarCaptura(page: Parameters<typeof prepararApi>[0], lang: 'es' | 'en') {
  const catalogo = lang === 'es' ? es : en;
  await page.getByRole('button', { name: catalogo.privacidad.aviso.aceptar }).click();
  await page.getByRole('button', { name: catalogo.permisos.continuar }).click();
  await page.waitForFunction(() => (document.querySelector('video')?.readyState ?? 0) >= 2);
  await orientar(page, RUMBO_REF);
  const enviar = lang === 'es' ? 'Enviar' : 'Send';
  await expect(page.getByRole('button', { name: enviar })).toBeVisible({ timeout: 45_000 });
  await page.getByRole('button', { name: enviar }).click();
}

test('FR-001: después de enviar la captura aparece la pantalla de opinión', async ({ page }) => {
  await prepararOpinion(page, 'es');
  await enviarCaptura(page, 'es');
  await expect(page.getByRole('heading', { name: es.opinion.pregunta })).toBeVisible();
  await expect(page.getByRole('radio', { name: es.opinion.escala[0] })).toBeVisible();
  await expect(page.getByRole('checkbox', { name: 'Polvo' })).toBeVisible();
  await expect(page.getByRole('button', { name: es.opinion.enviar })).toBeVisible();
  await expect(page.getByRole('button', { name: es.opinion.ahoraNo })).toBeVisible();
});

test('FR-003 SC-001: con solo la calificación se envía en menos de 10 segundos', async ({
  page,
}) => {
  const { opiniones } = await prepararOpinion(page, 'es');
  await enviarCaptura(page, 'es');
  await expect(page.getByRole('heading', { name: es.opinion.pregunta })).toBeVisible();
  const inicio = Date.now();
  await page.getByRole('radio', { name: es.opinion.escala[3] }).click();
  await page.getByRole('button', { name: es.opinion.enviar }).click();
  await expect(page.getByRole('heading', { name: es.app.nombre })).toBeVisible();
  expect(Date.now() - inicio).toBeLessThan(10_000);
  expect(opiniones).toHaveLength(1);
  expect(opiniones[0]).toMatchObject({ calificacion: 4 });
  expect(opiniones[0]?.['temas'] ?? []).toEqual([]);
  expect(opiniones[0]?.['comentario']).toBeUndefined();
});

test('FR-004: "Ahora no" vuelve al inicio y no cambia la foto ya enviada', async ({ page }) => {
  const { api, opiniones } = await prepararOpinion(page, 'es');
  await enviarCaptura(page, 'es');
  await expect(page.getByRole('heading', { name: es.opinion.pregunta })).toBeVisible();
  expect(api.capturas).toHaveLength(1);
  await page.getByRole('button', { name: es.opinion.ahoraNo }).click();
  await expect(page.getByRole('heading', { name: es.app.nombre })).toBeVisible();
  expect(opiniones).toHaveLength(0);
  expect(api.capturas).toHaveLength(1);
});

test('FR-013: en inglés la pregunta, la escala, los temas y los botones están en inglés', async ({
  page,
}) => {
  await prepararOpinion(page, 'en');
  await enviarCaptura(page, 'en');
  await expect(page.getByRole('heading', { name: en.opinion.pregunta })).toBeVisible();
  await expect(page.getByRole('radio', { name: en.opinion.escala[0] })).toBeVisible();
  await expect(page.getByRole('checkbox', { name: 'Dust' })).toBeVisible();
  await expect(page.getByRole('button', { name: en.opinion.enviar })).toBeVisible();
  await expect(page.getByRole('button', { name: en.opinion.ahoraNo })).toBeVisible();
  await expect(page.getByText(es.opinion.pregunta)).toHaveCount(0);
});

test('FR-001: el flujo de captura llega a la opinión desde la cámara', async ({ page }) => {
  await prepararApi(page);
  await abrirCamara(page);
  await orientar(page, RUMBO_REF);
  await enviarFotoProtegida(page);
  await expect(page.getByRole('heading', { name: es.opinion.pregunta })).toBeVisible();
});
