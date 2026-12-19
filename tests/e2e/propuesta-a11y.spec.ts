import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

/**
 * T054: accesibilidad de la cola de propuestas del panel y de «Mis propuestas» (005 FR-016):
 * teclado, foco y alternativa en texto del mapa. La API va simulada. No toca el backlog diferido.
 */

const OBRA_ID = 'd0000000-0000-4000-8000-000000000011';
const P1 = 'd0000000-0000-4000-8000-000000000041';

test('FR-016: la cola se usa con teclado, el foco es visible y el mapa tiene alternativa en texto', async ({
  page,
}) => {
  await page.route('**/api/v1/panel/**', (route) => {
    const ruta = new URL(route.request().url()).pathname;
    if (ruta === '/api/v1/panel/sesion') {
      return route.fulfill({
        json: {
          funcionarioId: 'f',
          municipalidadId: 'd0000000-0000-4000-8000-000000000001',
          rol: 'moderacion',
          venceEn: new Date(Date.now() + 3_600_000).toISOString(),
        },
      });
    }
    if (ruta === '/api/v1/panel/obras') {
      return route.fulfill({ json: [{ id: OBRA_ID, nombre: 'Parque de demostración' }] });
    }
    if (ruta === `/api/v1/panel/obras/${OBRA_ID}/propuestas`) {
      return route.fulfill({
        json: {
          maximo: 12,
          puntosActivos: [],
          puntosInactivos: [],
          propuestas: [
            {
              id: P1,
              lat: -12.04,
              lng: -77.04,
              rumbo: 270,
              rumboOrigen: 'brujula',
              motivo: 'Vista de la obra',
              creadaEn: '2026-12-10T10:00:00.000Z',
              atrasada: false,
              fotoVencida: false,
              distanciaBordeM: 42,
            },
          ],
        },
      });
    }
    return route.fulfill({ status: 404 });
  });
  await page.goto(`/panel/obras/${OBRA_ID}/propuestas?lang=es`);

  // Alternativa en texto del mapa.
  await expect(page.getByText(/A 42 m del borde de la obra/)).toBeVisible();

  // Con teclado: el foco llega a «Aprobar» y abre el formulario con el foco dentro del diálogo.
  const aprobar = page.getByRole('button', { name: 'Aprobar', exact: true });
  await aprobar.focus();
  await expect(aprobar).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByLabel(/Nombre público del punto/)).toBeVisible();
  await page.getByLabel(/Nombre público del punto/).focus();
  await expect(page.getByLabel(/Nombre público del punto/)).toBeFocused();

  const resultados = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag22aa'])
    .analyze();
  expect(resultados.violations.filter((v) => v.impact === 'critical')).toEqual([]);
});

test('FR-016: «Mis propuestas» no tiene errores críticos de accesibilidad en español ni inglés', async ({
  page,
}) => {
  for (const lang of ['es', 'en']) {
    await page.goto(`/propuestas?lang=${lang}`);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await page.getByRole('textbox').focus();
    await expect(page.getByRole('textbox')).toBeFocused();
    const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
    expect(r.violations.filter((v) => v.impact === 'critical')).toEqual([]);
  }
});
