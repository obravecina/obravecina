import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { en } from '../../apps/web/src/i18n/en.js';
import { es } from '../../apps/web/src/i18n/es.js';
import { CODIGO, abrirCamara, orientar, prepararApi, RUMBO_REF } from './apoyo.js';

/**
 * T063: accesibilidad de las pantallas de contracts/pantallas.md (FR-014, FR-015).
 * Axe no debe hallar errores críticos en español ni en inglés. Los estados de la guía se
 * anuncian con `role="status"` y se ven en pantalla.
 */

const IDIOMAS = [
  { lang: 'es', catalogo: es },
  { lang: 'en', catalogo: en },
] as const;

const fichaMapa = {
  codigo: CODIGO,
  nombrePublico: 'Esquina del parque',
  lat: -12.0464,
  lng: -77.0428,
  radioM: 25,
  rumboRef: 90,
  inclinacionRef: 0,
  estado: 'activo',
  siluetaUrl: null,
  obra: { nombre: 'Obra de demostración', estado: 'activa' },
  parametros: {
    esperaGpsS: 30,
    disparoManualTrasS: 20,
    toleranciaRumboGrados: 15,
    toleranciaInclinacionGrados: 10,
    envioPendienteMaxHoras: 24,
  },
};

async function sinCriticos(page: Page): Promise<void> {
  const resultado = await new AxeBuilder({ page }).analyze();
  const criticos = resultado.violations.filter((v) => v.impact === 'critical');
  expect(criticos, JSON.stringify(criticos, null, 2)).toEqual([]);
}

async function prepararMapa(page: Page): Promise<void> {
  await prepararApi(page);
  await page.route('**/api/v1/mapa/puntos*', (r) => r.fulfill({ json: [fichaMapa] }));
}

for (const { lang, catalogo } of IDIOMAS) {
  test(`FR-014: axe sin errores críticos en ${lang} en las rutas de pantallas.md`, async ({
    page,
  }) => {
    await prepararMapa(page);

    await page.goto(`/p/${CODIGO}?lang=${lang}`);
    await expect(page.getByRole('heading', { name: 'Esquina del parque' })).toBeVisible();
    await sinCriticos(page);

    await page.goto(`/p/${CODIGO}/llegada?lang=${lang}`);
    await expect(page.getByRole('button', { name: catalogo.llegada.abrirCamara })).toBeVisible();
    await sinCriticos(page);

    await page.goto(`/p/${CODIGO}/captura?lang=${lang}`);
    await expect(
      page.getByRole('button', { name: catalogo.privacidad.aviso.aceptar }),
    ).toBeVisible();
    await sinCriticos(page);

    await page.getByRole('button', { name: catalogo.privacidad.aviso.aceptar }).click();
    await expect(page.getByRole('button', { name: catalogo.permisos.continuar })).toBeVisible();
    await sinCriticos(page);

    await page.getByRole('button', { name: catalogo.permisos.continuar }).click();
    await page.waitForFunction(() => (document.querySelector('video')?.readyState ?? 0) >= 2);
    await sinCriticos(page);

    await page.goto(`/mapa?lang=${lang}`);
    await expect(page.getByRole('heading', { name: catalogo.mapa.titulo })).toBeVisible();
    await sinCriticos(page);

    await page.goto(`/pendientes?lang=${lang}`);
    await expect(page.getByRole('heading', { name: catalogo.pendientes.titulo })).toBeVisible();
    await sinCriticos(page);

    await page.goto(`/privacidad?lang=${lang}`);
    await expect(
      page.getByRole('heading', { name: catalogo.privacidad.pagina.titulo }),
    ).toBeVisible();
    await sinCriticos(page);
  });
}

test('FR-015: los estados de la guía se anuncian y tienen un canal visual', async ({ page }) => {
  await prepararApi(page);
  await page.goto(`/p/${CODIGO}/llegada?lang=es`);
  const llegada = page.getByRole('status');
  await expect(llegada.first()).toBeVisible();

  await abrirCamara(page);
  await orientar(page, 0);
  const guia = page.locator('[role="status"], [aria-live]').filter({ hasText: /.+/ });
  await expect(guia.first()).toBeVisible();
  const texto = (await guia.first().innerText()).trim();
  expect(texto.length).toBeGreaterThan(0);
  await expect(page.getByText(texto, { exact: false }).first()).toBeVisible();

  await orientar(page, RUMBO_REF);
  await expect(page.getByRole('status').filter({ hasText: /.+/ }).first()).toBeVisible();
});
